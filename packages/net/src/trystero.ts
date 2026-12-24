/**
 * WebRTC transport through Trystero (PLAN.md §6).
 *
 * - The room password is the room secret, so signaling is encrypted and
 *   outsiders can't join.
 * - Signaling strategies (Nostr relays, MQTT brokers, …) are passed in, first
 *   choice first. The **host** joins the room on every strategy at once; a
 *   **client** tries one at a time and falls back to the next when no peer has
 *   appeared within `connectTimeoutMs`. Peer IDs carry the strategy name
 *   ("nostr:3f9…"), so they never clash.
 * - ICE (STUN/TURN) servers come from the app's environment (`turnConfig`).
 * - Identity is "none": two tabs of one browser are two peers (our own
 *   player token identifies a player, not Trystero's user ID).
 *
 * Only the small part of Trystero's room API used here is typed (`RoomLike`),
 * so tests can pass a fake `joinRoom`.
 */
import { realTimers, type Timers } from "./timers";
import { Emitter, type PeerId, type Transport, type Unsubscribe, wireCopy } from "./transport";

export interface RoomLike {
  makeAction(namespace: string): {
    send(data: unknown, options?: { target?: string | string[] | null }): Promise<void>;
    onMessage(handler: (data: unknown, context: { peerId: string }) => unknown): Unsubscribe;
  };
  onPeerJoin(handler: (context: { peerId: string }) => unknown): Unsubscribe;
  onPeerLeave(handler: (context: { peerId: string }) => unknown): Unsubscribe;
  getPeers(): Record<string, unknown>;
  onError(handler: (error: { code: string; message: string }) => unknown): Unsubscribe;
  leave(): Promise<void>;
}

export interface TurnServer {
  readonly urls: string | string[];
  readonly username?: string;
  readonly credential?: string;
}

export interface RoomConfigLike {
  appId: string;
  password: string;
  identity: "none";
  turnConfig?: TurnServer[];
}

export type JoinRoomFn = (config: RoomConfigLike, roomId: string) => RoomLike;

export interface SignalingStrategy {
  readonly name: string;
  readonly joinRoom: JoinRoomFn;
}

export interface TrysteroOptions {
  /** Globally unique app ID (the site's URL works). */
  readonly appId: string;
  readonly roomId: string;
  readonly secret: string;
  /** In order of preference; at least one. */
  readonly strategies: readonly SignalingStrategy[];
  /** "host" joins every strategy; "client" falls back from one to the next. */
  readonly mode: "host" | "client";
  /** Client: how long to wait for any peer before trying the next strategy. Default 8 s. */
  readonly connectTimeoutMs?: number;
  readonly turnConfig?: readonly TurnServer[];
  readonly timers?: Timers;
  /** Errors reported by Trystero (relay failures, decrypt failures from a wrong secret…). */
  readonly onError?: (strategy: string, error: { code: string; message: string }) => void;
}

/** What the connection-diagnostics panel shows. */
export interface TrysteroDiagnostics {
  /** Strategies currently joined. */
  readonly strategies: readonly string[];
  readonly peers: readonly PeerId[];
  /** Client: how many times it fell back to another strategy. */
  readonly fallbacks: number;
}

/** Message namespace on Trystero (short: it travels with every message). */
export const ACTION_NAMESPACE = "cards";

export const DEFAULT_CONNECT_TIMEOUT_MS = 8000;

interface Joined {
  readonly name: string;
  readonly room: RoomLike;
  readonly send: (data: unknown, target: string | null) => void;
  readonly unsubs: Unsubscribe[];
}

export type TrysteroTransport = Transport & {
  diagnostics(): TrysteroDiagnostics;
  /**
   * The WebRTC connection behind each connected peer (browser `RTCPeerConnection`s,
   * typed loosely here), for the diagnostics panel to ask `getStats()` whether the
   * route is direct or relayed through TURN.
   */
  peerConnections(): Map<PeerId, unknown>;
};

export function createTrysteroTransport(options: TrysteroOptions): TrysteroTransport {
  if (options.strategies.length === 0) throw new Error("Trystero needs at least one strategy");
  const timers = options.timers ?? realTimers;
  const message = new Emitter<[PeerId, unknown]>();
  const join = new Emitter<[PeerId]>();
  const leave = new Emitter<[PeerId]>();
  const peers = new Set<PeerId>();
  const joined = new Map<string, Joined>();
  let fallbacks = 0;
  let closed = false;
  let timer: unknown = null;

  const config: RoomConfigLike = {
    appId: options.appId,
    password: options.secret,
    identity: "none",
    ...(options.turnConfig ? { turnConfig: [...options.turnConfig] } : {}),
  };

  const joinStrategy = (s: SignalingStrategy) => {
    const room = s.joinRoom(config, options.roomId);
    const action = room.makeAction(ACTION_NAMESPACE);
    const id = (peerId: string) => `${s.name}:${peerId}`;
    const unsubs = [
      action.onMessage((data, { peerId }) => {
        if (!closed && peers.has(id(peerId))) message.emit(id(peerId), data);
      }),
      room.onPeerJoin(({ peerId }) => {
        if (closed || peers.has(id(peerId))) return;
        peers.add(id(peerId));
        if (timer !== null) {
          timers.clearTimeout(timer);
          timer = null;
        }
        join.emit(id(peerId));
      }),
      room.onPeerLeave(({ peerId }) => {
        if (peers.delete(id(peerId))) leave.emit(id(peerId));
      }),
      room.onError((error) => options.onError?.(s.name, error)),
    ];
    joined.set(s.name, {
      name: s.name,
      room,
      unsubs,
      send: (data, target) => {
        void action.send(wireCopy(data), { target }).catch(() => {
          // A peer that just left: the leave event follows.
        });
      },
    });
  };

  const leaveStrategy = (name: string) => {
    const j = joined.get(name);
    if (!j) return;
    for (const u of j.unsubs) u();
    void j.room.leave();
    joined.delete(name);
    for (const p of [...peers]) {
      if (p.startsWith(`${name}:`)) {
        peers.delete(p);
        leave.emit(p);
      }
    }
  };

  /** Client: try strategy `i`, and move on if nobody shows up in time. */
  const tryClient = (i: number) => {
    const s = options.strategies[i % options.strategies.length] as SignalingStrategy;
    joinStrategy(s);
    timer = timers.setTimeout(() => {
      timer = null;
      if (closed || peers.size > 0 || options.strategies.length < 2) return;
      leaveStrategy(s.name);
      fallbacks += 1;
      tryClient(i + 1);
    }, options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS);
  };

  if (options.mode === "host") for (const s of options.strategies) joinStrategy(s);
  else tryClient(0);

  const split = (peer: PeerId): [Joined | undefined, string] => {
    const at = peer.indexOf(":");
    return [joined.get(peer.slice(0, at)), peer.slice(at + 1)];
  };

  return {
    self: "self",
    send: (peer, data) => {
      if (!peers.has(peer)) return;
      const [j, inner] = split(peer);
      j?.send(data, inner);
    },
    broadcast: (data) => {
      for (const j of joined.values()) j.send(data, null);
    },
    onMessage: (h) => message.on(h),
    onPeerJoin: (h) => join.on(h),
    onPeerLeave: (h) => leave.on(h),
    peers: () => [...peers],
    diagnostics: () => ({ strategies: [...joined.keys()], peers: [...peers], fallbacks }),
    peerConnections: () => {
      const out = new Map<PeerId, unknown>();
      for (const j of joined.values()) {
        for (const [peerId, pc] of Object.entries(j.room.getPeers())) {
          const id = `${j.name}:${peerId}`;
          if (peers.has(id)) out.set(id, pc);
        }
      }
      return out;
    },
    close: () => {
      if (closed) return;
      if (timer !== null) timers.clearTimeout(timer);
      for (const name of [...joined.keys()]) leaveStrategy(name);
      closed = true;
      message.clear();
      join.clear();
      leave.clear();
    },
  };
}
