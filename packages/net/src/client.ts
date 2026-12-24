/**
 * ClientRuntime (PLAN.md §6, ported from brew): one per player device,
 * including the host's own UI (over the loopback). It finds the host, keeps
 * the latest lobby and game view, sends the player's moves and reconnects on
 * its own.
 *
 * - **Handshake:** "hello" to every peer that appears (only the host answers),
 *   repeated with backoff until a "welcome" (or a "reject") arrives.
 * - **Intents** get increasing sequence numbers and stay pending until acked;
 *   after a reconnect the pending ones are sent again (the host answers a
 *   retry with its original ack, so nothing is applied twice).
 * - **Deadlines:** an open reaction's time left arrives with each state; the
 *   snapshot holds it as a time on this device's own clock (`deadline.at`).
 * - **Liveness:** a ping every few seconds; no word from the host for
 *   `hostTimeoutMs` (or the host's peer leaving) means "reconnecting".
 */
import type {
  Action,
  ActionDescriptor,
  EngineError,
  GameEvent,
  PlayerId,
  PlayerView,
} from "@cards/engine";
import {
  type HostMessage,
  type LobbyChange,
  type LobbyView,
  PROTOCOL_VERSION,
  parseHostMessage,
  type RejectReason,
} from "@cards/protocol";
import { realTimers, type Timers } from "./timers";
import { Emitter, type PeerId, type Transport, type Unsubscribe } from "./transport";

export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "rejected" | "closed";

export interface ClientOptions {
  readonly transport: Transport;
  /** The device's secret token (kept in localStorage by the app). */
  readonly playerToken: string;
  readonly name: string;
  readonly build: string;
  readonly timers?: Timers;
  /** Default 3 s. */
  readonly pingIntervalMs?: number;
  /** Default 12 s. */
  readonly hostTimeoutMs?: number;
  /**
   * Send an unanswered move again after this long (default 4 s), in case the
   * message was lost while the connection stayed up. The host answers a repeat
   * with its original ack, so nothing is applied twice.
   */
  readonly resendMs?: number;
  /**
   * "spectator": a TV / table screen. It sends "watch" instead of
   * "hello", takes no seat and gets the spectator view; it can't act.
   */
  readonly role?: "player" | "spectator";
  /** Hello retry backoff: first delay and cap (default 500 ms → 8 s). */
  readonly retryMs?: { readonly first: number; readonly max: number };
  /**
   * Host migration: if this device is the successor and the host
   * has been gone this long during a game (default 20 s), `onTakeover` gets
   * the host's latest backup, once. The app then hosts the room from it.
   */
  readonly takeoverAfterMs?: number;
  readonly onTakeover?: (backup: unknown) => void;
}

export interface IntentResult {
  readonly ok: boolean;
  readonly error?: EngineError;
}

/** Everything a UI shows; replaced (not mutated) on every change. */
export interface ClientSnapshot {
  readonly status: ConnectionStatus;
  readonly rejectReason: RejectReason | null;
  readonly seat: PlayerId | null;
  readonly lobby: LobbyView | null;
  readonly view: PlayerView | null;
  readonly version: number;
  /** What this player may do now. */
  readonly actions: readonly ActionDescriptor[];
  /** The events of the last state change (for animations). */
  readonly events: readonly GameEvent[];
  /** Intents sent but not yet acknowledged. */
  readonly pending: number;
  /** The open reaction's time limit on this device's clock (`timers.now()`), or null. */
  readonly deadline: { readonly reaction: string; readonly at: number } | null;
}

interface Pending {
  readonly seq: number;
  readonly action: Action;
  readonly resolve: (r: IntentResult) => void;
  sentAt: number;
}

export class ClientRuntime {
  private snap: ClientSnapshot = {
    status: "connecting",
    rejectReason: null,
    seat: null,
    lobby: null,
    view: null,
    version: 0,
    actions: [],
    events: [],
    pending: 0,
    deadline: null,
  };
  private host: PeerId | null = null;
  private seq = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly changed = new Emitter<[ClientSnapshot]>();
  private readonly unsubs: Unsubscribe[];
  private readonly timers: Timers;
  private retryTimer: unknown = null;
  private retryDelay: number;
  private readonly pingTimer: unknown;
  private lastHeard = 0;
  /** Host migration: the latest backup (successor only), when the host went quiet, the highest host epoch seen. */
  private backup: unknown = null;
  private lostAt: number | null = null;
  private tookOver = false;
  private epoch = 0;

  constructor(private readonly options: ClientOptions) {
    this.timers = options.timers ?? realTimers;
    this.retryDelay = options.retryMs?.first ?? 500;
    const t = options.transport;
    this.unsubs = [
      t.onMessage((peer, data) => this.onMessage(peer, data)),
      t.onPeerJoin((peer) => {
        if (!this.host && this.active()) this.hello(peer);
      }),
      t.onPeerLeave((peer) => {
        if (peer === this.host) this.lostHost();
      }),
    ];
    this.pingTimer = this.timers.setInterval(() => this.tick(), options.pingIntervalMs ?? 3000);
    this.helloAll();
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  get snapshot(): ClientSnapshot {
    return this.snap;
  }

  subscribe(listener: (s: ClientSnapshot) => void): Unsubscribe {
    return this.changed.on(listener);
  }

  /** Send a move. The player is filled in with this seat. Resolves with the host's answer. */
  act(action: Action): Promise<IntentResult> {
    const seat = this.snap.seat;
    if (!seat) return Promise.resolve(notAllowed("not seated yet"));
    const mine = { ...action, player: seat } as Action;
    const seq = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(seq, { seq, action: mine, resolve, sentAt: this.timers.now() });
      this.update({ pending: this.pending.size });
      this.sendToHost({ t: "intent", seq, action: mine });
    });
  }

  lobbyChange(change: LobbyChange): void {
    this.sendToHost({ t: "lobby", change });
  }

  close(): void {
    if (this.snap.status === "closed") return;
    this.stopRetry();
    this.timers.clearInterval(this.pingTimer);
    for (const u of this.unsubs) u();
    for (const p of this.pending.values()) p.resolve(notAllowed("closed"));
    this.pending.clear();
    this.update({ status: "closed", pending: 0 });
    this.changed.clear();
  }

  // ── Internals ───────────────────────────────────────────────────────────────

  private active(): boolean {
    return this.snap.status !== "rejected" && this.snap.status !== "closed";
  }

  private hello(peer: PeerId): void {
    const o = this.options;
    if (o.role === "spectator") {
      o.transport.send(peer, { t: "watch", protocol: PROTOCOL_VERSION, build: o.build });
      return;
    }
    this.options.transport.send(peer, {
      t: "hello",
      protocol: PROTOCOL_VERSION,
      build: o.build,
      playerToken: o.playerToken,
      name: o.name,
    });
  }

  /** Say hello to everyone, and again later with backoff until someone answers. */
  private helloAll(): void {
    if (!this.active() || this.host) return;
    for (const peer of this.options.transport.peers()) this.hello(peer);
    this.retryTimer = this.timers.setTimeout(() => {
      this.retryTimer = null;
      this.retryDelay = Math.min(this.retryDelay * 2, this.options.retryMs?.max ?? 8000);
      this.helloAll();
    }, this.retryDelay);
  }

  private stopRetry(): void {
    if (this.retryTimer !== null) this.timers.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private lostHost(): void {
    this.host = null;
    this.lostAt ??= this.timers.now();
    if (!this.active()) return;
    this.update({ status: "reconnecting" });
    this.retryDelay = this.options.retryMs?.first ?? 500;
    this.stopRetry();
    this.helloAll();
  }

  private tick(): void {
    this.maybeTakeOver();
    if (!this.host) return;
    if (this.timers.now() - this.lastHeard > (this.options.hostTimeoutMs ?? 12_000)) {
      this.lostHost();
      return;
    }
    this.sendToHost({ t: "ping", ts: this.timers.now() });
    this.resendUnanswered();
  }

  /** The successor's device takes over a game whose host has been gone too long. */
  private maybeTakeOver(): void {
    const lobby = this.snap.lobby;
    if (
      this.host ||
      this.tookOver ||
      this.lostAt === null ||
      this.backup === null ||
      !this.options.onTakeover ||
      !lobby?.started ||
      lobby.successor === null ||
      lobby.successor !== this.snap.seat ||
      this.timers.now() - this.lostAt < (this.options.takeoverAfterMs ?? 20_000)
    )
      return;
    this.tookOver = true;
    this.options.onTakeover(this.backup);
  }

  /** Moves still unanswered after `resendMs` go out again. */
  private resendUnanswered(): void {
    const now = this.timers.now();
    const after = this.options.resendMs ?? 4000;
    for (const p of [...this.pending.values()].sort((a, b) => a.seq - b.seq)) {
      if (now - p.sentAt < after) continue;
      p.sentAt = now;
      this.sendToHost({ t: "intent", seq: p.seq, action: p.action });
    }
  }

  private sendToHost(message: unknown): void {
    if (this.host) this.options.transport.send(this.host, message);
  }

  private onMessage(peer: PeerId, data: unknown): void {
    if (!this.active()) return;
    const msg = parseHostMessage(data);
    if (!msg) return;
    if (msg.t === "welcome") {
      this.onWelcome(peer, msg);
      return;
    }
    if (msg.t === "reject") {
      if (this.host && peer !== this.host) return;
      this.stopRetry();
      this.update({ status: "rejected", rejectReason: msg.reason });
      return;
    }
    if (peer !== this.host) return; // Only the host's word counts.
    this.lastHeard = this.timers.now();
    switch (msg.t) {
      case "lobby":
        this.epoch = Math.max(this.epoch, msg.lobby.epoch);
        // Back in the lobby ("play again"): the old game's view is gone.
        this.update(
          msg.lobby.started
            ? { lobby: msg.lobby }
            : { lobby: msg.lobby, view: null, actions: [], events: [], version: 0, deadline: null },
        );
        return;
      case "state":
        this.onState(msg);
        return;
      case "ack": {
        const p = this.pending.get(msg.seq);
        if (!p) return;
        this.pending.delete(msg.seq);
        this.update({ pending: this.pending.size });
        p.resolve(
          msg.ok ? { ok: true } : { ok: false, ...(msg.error ? { error: msg.error } : {}) },
        );
        return;
      }
      case "pong":
        return;
      case "backup":
        this.backup = msg.backup;
        return;
    }
  }

  private onWelcome(peer: PeerId, msg: HostMessage & { t: "welcome" }): void {
    // An old host back after a takeover may still answer: only the newest host counts.
    if (msg.lobby.epoch < this.epoch) return;
    this.epoch = msg.lobby.epoch;
    this.host = peer;
    this.lostAt = null;
    this.lastHeard = this.timers.now();
    this.stopRetry();
    this.retryDelay = this.options.retryMs?.first ?? 500;
    // Carry on numbering after the host's last seen intent (this device may have reloaded).
    this.seq = Math.max(this.seq, msg.lastSeq);
    this.update({ status: "connected", rejectReason: null, seat: msg.seat, lobby: msg.lobby });
    // Re-send what wasn't acknowledged; the host answers retries with the original ack.
    for (const p of [...this.pending.values()].sort((a, b) => a.seq - b.seq))
      this.sendToHost({ t: "intent", seq: p.seq, action: p.action });
  }

  private onState(msg: HostMessage & { t: "state" }): void {
    if (msg.version <= this.snap.version && this.snap.view !== null) return; // Stale.
    const d = msg.deadline;
    const deadline = d ? { reaction: d.reaction, at: this.timers.now() + d.msLeft } : null;
    this.update({
      view: msg.view,
      version: msg.version,
      actions: msg.actions,
      events: msg.events,
      deadline,
    });
  }

  private update(patch: Partial<ClientSnapshot>): void {
    this.snap = { ...this.snap, ...patch };
    this.changed.emit(this.snap);
  }
}

function notAllowed(message: string): IntentResult {
  return { ok: false, error: { code: "ACTION_NOT_ALLOWED", message } };
}
