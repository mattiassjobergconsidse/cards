/**
 * BroadcastChannel transport: several tabs of the same browser form a room
 * (development and end-to-end tests, PLAN.md §6). The channel name
 * includes the room secret, so only tabs holding the join link share it.
 *
 * Wire envelope: { from, to (null = everyone), kind, data }. A new tab says
 * "hello"; everyone answers "here"; "bye" on close. A tab that crashes
 * sends no "bye": the runtimes' ping timeouts cover that.
 */
import { Emitter, type PeerId, type Transport, wireCopy } from "./transport";

interface Envelope {
  readonly from: PeerId;
  readonly to: PeerId | null;
  readonly kind: "hello" | "here" | "bye" | "msg";
  readonly data?: unknown;
}

/** The subset of BroadcastChannel this transport needs (so tests can pass a fake). */
export interface ChannelLike {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  close(): void;
}

export interface BroadcastChannelOptions {
  readonly roomId: string;
  readonly secret: string;
  /** This tab's peer ID (random per tab). */
  readonly self: PeerId;
  /** Channel factory; defaults to the global BroadcastChannel. */
  readonly open?: (name: string) => ChannelLike;
}

export function channelName(roomId: string, secret: string): string {
  return `cards:${roomId}:${secret}`;
}

function isEnvelope(v: unknown): v is Envelope {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e["from"] === "string" &&
    (e["to"] === null || typeof e["to"] === "string") &&
    ["hello", "here", "bye", "msg"].includes(e["kind"] as string)
  );
}

export function createBroadcastChannelTransport(options: BroadcastChannelOptions): Transport {
  const open =
    options.open ?? ((name: string) => new BroadcastChannel(name) as unknown as ChannelLike);
  const channel = open(channelName(options.roomId, options.secret));
  const self = options.self;
  const peers = new Set<PeerId>();
  const message = new Emitter<[PeerId, unknown]>();
  const join = new Emitter<[PeerId]>();
  const leave = new Emitter<[PeerId]>();
  let closed = false;

  const post = (to: PeerId | null, kind: Envelope["kind"], data?: unknown) => {
    if (closed) return;
    const env: Envelope =
      data === undefined
        ? { from: self, to, kind }
        : { from: self, to, kind, data: wireCopy(data) };
    channel.postMessage(env);
  };
  const add = (peer: PeerId) => {
    if (peers.has(peer)) return;
    peers.add(peer);
    join.emit(peer);
  };

  channel.onmessage = (event) => {
    const env = event.data;
    if (closed || !isEnvelope(env) || env.from === self) return;
    if (env.to !== null && env.to !== self) return;
    switch (env.kind) {
      case "hello":
        add(env.from);
        post(env.from, "here");
        return;
      case "here":
        add(env.from);
        return;
      case "bye":
        if (peers.delete(env.from)) leave.emit(env.from);
        return;
      case "msg":
        if (peers.has(env.from)) message.emit(env.from, env.data);
        return;
    }
  };
  post(null, "hello");

  return {
    self,
    send: (peer, data) => {
      if (peers.has(peer)) post(peer, "msg", data);
    },
    broadcast: (data) => post(null, "msg", data),
    onMessage: (h) => message.on(h),
    onPeerJoin: (h) => join.on(h),
    onPeerLeave: (h) => leave.on(h),
    peers: () => [...peers],
    close: () => {
      if (closed) return;
      post(null, "bye");
      closed = true;
      channel.onmessage = null;
      channel.close();
      peers.clear();
      message.clear();
      join.clear();
      leave.clear();
    },
  };
}
