/**
 * The app's one network session (host or player), kept outside React so it
 * survives page changes. Pages read it with `useSession()` and render the
 * `ClientRuntime` snapshot; the host's own UI is a normal client on a
 * loopback, so host and players see the same lobby.
 */
import { type Bot, createBot } from "@cards/bots";
import { GAME_IDS } from "@cards/games";
import {
  adoptBackup,
  ClientRuntime,
  combineTransports,
  createBroadcastChannelTransport,
  createTrysteroTransport,
  type HostOptions,
  HostRuntime,
  type HostStore,
  IndexedDbHostStore,
  LoopbackNetwork,
  loadDefaultStrategies,
  peekLobby,
  type Transport,
  type TrysteroTransport,
} from "@cards/net";
import { defaultLobbySettings, type LobbyView, newRoom, type RoomRef } from "@cards/protocol";
import { useSyncExternalStore } from "react";
import { BUILD_ID } from "../build";
import { REGISTRY } from "../games";
import { href } from "../router";
import { appId, type NetMode, turnServers } from "./config";
import { loadProfile, newToken, type Profile, playerToken, rememberJoined } from "./identity";
import { loadSettings } from "./prefs";
import { type Route, routeOf } from "./route";

export { REGISTRY } from "../games";

/**
 * The build a joining client reports. Only in the test transport (`net=tabs`,
 * never over the internet) can `&build=…` in the link pretend to be another
 * version, so the browser tests can check the version-mismatch screen.
 */
export function clientBuild(net: NetMode, hash: string = globalThis.location?.hash ?? ""): string {
  if (net !== "tabs") return BUILD_ID;
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  return new URLSearchParams(query).get("build") || BUILD_ID;
}

/**
 * The stand-in limit (Phase 12): 2 minutes away, as in the host runtime. Only
 * the test transport (`net=tabs`) lets `&standIn=<ms>` in the host page's link
 * shorten it, so the browser tests needn't wait.
 */
export function standInAfterMs(
  net: NetMode,
  hash: string = globalThis.location?.hash ?? "",
): number | undefined {
  if (net !== "tabs") return undefined;
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const ms = Number(new URLSearchParams(query).get("standIn"));
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

export interface Diagnostics {
  readonly net: NetMode;
  /** Signaling strategies in use ("tabs" for BroadcastChannel). */
  readonly strategies: readonly string[];
  readonly peers: readonly string[];
  readonly fallbacks: number;
  readonly routes: readonly { readonly peer: string; readonly route: Route }[];
}

/**
 * Host migration, for a one-time notice: this device took over as
 * host, or it was the host and another device took over while it was away.
 */
export type HandoverNote = "tookOver" | "replaced";

interface BaseSession {
  readonly room: RoomRef;
  readonly net: NetMode;
  readonly client: ClientRuntime;
  readonly note?: HandoverNote;
  diagnostics(): Promise<Diagnostics>;
  close(): void;
}

export interface HostSession extends BaseSession {
  readonly kind: "host";
  readonly host: HostRuntime;
}

export interface PlayerSession extends BaseSession {
  readonly kind: "player";
}

/** A TV / table screen : no seat, spectator views only. */
export interface TvSession extends BaseSession {
  readonly kind: "tv";
}

export type Session = HostSession | PlayerSession | TvSession;

let current: Session | null = null;
const listeners = new Set<() => void>();

function setSession(s: Session | null): void {
  current?.close();
  current = s;
  for (const l of listeners) l();
}

export function getSession(): Session | null {
  return current;
}

export function endSession(): void {
  setSession(null);
}

export function useSession(): Session | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSession,
    () => null,
  );
}

async function networkTransport(net: NetMode, room: RoomRef, mode: "host" | "client") {
  if (net === "tabs")
    return createBroadcastChannelTransport({ ...room, self: newToken().slice(0, 12) });
  return createTrysteroTransport({
    appId: appId(window.location),
    ...room,
    mode,
    strategies: await loadDefaultStrategies(),
    turnConfig: turnServers(import.meta.env),
  });
}

function diagnose(net: NetMode, transport: Transport): () => Promise<Diagnostics> {
  return async () => {
    if (net === "tabs")
      return { net, strategies: ["tabs"], peers: transport.peers(), fallbacks: 0, routes: [] };
    const t = transport as TrysteroTransport;
    const d = t.diagnostics();
    const routes = await Promise.all(
      [...t.peerConnections()].map(async ([peer, pc]) => ({ peer, route: await routeOf(pc) })),
    );
    return { net, strategies: d.strategies, peers: d.peers, fallbacks: d.fallbacks, routes };
  };
}

export interface HostStart {
  readonly net: NetMode;
  readonly profile: Profile;
  /** Resume this room from the device's store (after a reload) instead of making a new one. */
  readonly resume?: RoomRef;
  readonly store?: HostStore;
  /** The game for a new room (default: the first game); ignored when resuming. */
  readonly game?: string;
  /** This device just took over the room from a vanished host. */
  readonly tookOver?: boolean;
}

/** Make (or resume) a room on this device and join it as its first player. */
export async function startHosting(opts: HostStart): Promise<HostSession> {
  const store = opts.store ?? new IndexedDbHostStore();
  const snapshot = opts.resume ? await store.load(opts.resume.roomId) : null;
  if (opts.resume && !snapshot) throw new Error("no saved room");
  const room = snapshot
    ? { roomId: snapshot.roomId, secret: snapshot.secret }
    : newRoom((n) => crypto.getRandomValues(new Uint8Array(n)));
  const hostToken = snapshot?.hostToken ?? playerToken(opts.net);
  const network = await networkTransport(opts.net, room, "host");
  const loop = new LoopbackNetwork();
  const shortStandIn = standInAfterMs(opts.net);
  const hostOptions = {
    transport: combineTransports([network, loop.connect("host")]),
    registry: REGISTRY,
    ...room,
    build: BUILD_ID,
    hostToken,
    store,
    initialSettings: await initialSettings(opts.game ?? GAME_IDS[0] ?? ""),
    botMove: computerPlayers(room.roomId),
    ...(shortStandIn !== undefined ? { standInAfterMs: shortStandIn } : {}),
    // Another device took over while this one was away: play on as a player.
    onSuperseded: () => void yieldHosting(room, opts.net, store),
  };
  const host = snapshot ? new HostRuntime(hostOptions, snapshot) : new HostRuntime(hostOptions);
  const me = snapshot?.players.find((p) => p.token === hostToken);
  const client = new ClientRuntime({
    transport: loop.connect("me"),
    playerToken: hostToken,
    name: me?.name ?? opts.profile.name,
    build: BUILD_ID,
  });
  const session: HostSession = {
    kind: "host",
    room,
    net: opts.net,
    host,
    client,
    ...(opts.tookOver ? { note: "tookOver" as const } : {}),
    diagnostics: diagnose(opts.net, network),
    close: () => {
      client.close();
      host.close();
      network.close();
    },
  };
  setSession(session);
  return session;
}

/** A new room's settings: what this device last used for the game, or the game's own. */
async function initialSettings(game: string) {
  return (await loadSettings(game, REGISTRY)) ?? defaultLobbySettings(game);
}

/** A look at a room's lobby before joining (taken names). */
export interface RoomPeek {
  /** The connection, handed to `joinRoom` so the room isn't joined twice. */
  readonly transport: Transport;
  /** Stop peeking (the connection stays open). */
  stop(): void;
}

export async function peekRoom(
  room: RoomRef,
  net: NetMode,
  onLobby: (lobby: LobbyView) => void,
): Promise<RoomPeek> {
  const transport = await networkTransport(net, room, "client");
  const stop = peekLobby({ transport, build: clientBuild(net), onLobby });
  return { transport, stop };
}

/** Join someone else's room as a player (over the peek's connection, if there was one). */
export async function joinRoom(
  room: RoomRef,
  net: NetMode,
  profile: Profile,
  existing?: Transport,
  note?: HandoverNote,
): Promise<PlayerSession> {
  const network = existing ?? (await networkTransport(net, room, "client"));
  const client = new ClientRuntime({
    transport: network,
    playerToken: playerToken(net),
    name: profile.name,
    build: clientBuild(net),
    // If this device is the successor and the host vanishes mid-game, host from its backup.
    onTakeover: (backup) => void takeOverHosting(room, net, backup),
  });
  const session: PlayerSession = {
    kind: "player",
    room,
    net,
    client,
    ...(note ? { note } : {}),
    diagnostics: diagnose(net, network),
    close: () => {
      client.close();
      network.close();
    },
  };
  setSession(session);
  return session;
}

/** Watch a room from a TV / big screen: no seat, nothing secret, nothing to do. */
export async function watchRoom(room: RoomRef, net: NetMode): Promise<TvSession> {
  const network = await networkTransport(net, room, "client");
  const client = new ClientRuntime({
    transport: network,
    playerToken: newToken(),
    name: "TV",
    build: clientBuild(net),
    role: "spectator",
  });
  const session: TvSession = {
    kind: "tv",
    room,
    net,
    client,
    diagnostics: diagnose(net, network),
    close: () => {
      client.close();
      network.close();
    },
  };
  setSession(session);
  return session;
}

/**
 * Computer players, run on the host's device by `@cards/bots`: one brain per
 * seat and level, seeded by the room and seat, so a restored game keeps the
 * same personalities. A bot decides from its own view only.
 */
export function computerPlayers(roomId: string): NonNullable<HostOptions["botMove"]> {
  const brains = new Map<string, Bot>();
  return (input) => {
    const key = `${input.game}:${input.player}:${input.level}`;
    let brain = brains.get(key);
    if (!brain) {
      brain = createBot(input.game, input.level, `${roomId}:${input.player}`);
      brains.set(key, brain);
    }
    return brain.decide(input);
  };
}

/** The latest saved room on this device, to offer "resume" on the start screen. */
export async function savedRoom(
  store: HostStore = new IndexedDbHostStore(),
): Promise<RoomRef | null> {
  try {
    const s = await store.latest();
    return s ? { roomId: s.roomId, secret: s.secret } : null;
  } catch {
    return null;
  }
}

// ── Host migration ──────────────────────────────────────────────────

/**
 * The host vanished mid-game and this device is the successor: host the room
 * from the latest backup (saved like a host's own snapshot, so a reload of
 * this page resumes it too), then show the game as its host.
 */
export async function takeOverHosting(
  room: RoomRef,
  net: NetMode,
  backup: unknown,
  store: HostStore = new IndexedDbHostStore(),
): Promise<void> {
  try {
    const snapshot = await adoptBackup(backup, playerToken(net), REGISTRY);
    await store.save(snapshot);
    await startHosting({ net, profile: loadProfile(), resume: room, store, tookOver: true });
    window.location.replace(
      href("host", { r: room.roomId, k: room.secret, net: net === "tabs" ? "tabs" : undefined }),
    );
  } catch {
    // A broken backup: stay a player and keep waiting for the host.
  }
}

/**
 * This device was the host, and another device took over while it was away:
 * forget the room here (so it isn't offered for resuming) and rejoin it as
 * the player it was.
 */
export async function yieldHosting(
  room: RoomRef,
  net: NetMode,
  store: HostStore = new IndexedDbHostStore(),
): Promise<void> {
  await store.remove(room.roomId).catch(() => undefined);
  rememberJoined(room.roomId);
  await joinRoom(room, net, loadProfile(), undefined, "replaced");
  window.location.replace(
    href("join", { r: room.roomId, k: room.secret, net: net === "tabs" ? "tabs" : undefined }),
  );
}
