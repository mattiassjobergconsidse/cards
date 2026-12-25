/**
 * HostRuntime (PLAN.md §6, ported from brew): runs on the host player's
 * device and owns the game. Every client, including the host's own UI over
 * the loopback, talks to it through a `Transport` with the protocol messages.
 *
 * - **Lobby:** players join with a hello (protocol + build must match, else
 *   "version"); a known player token reclaims its seat. Name and ready come
 *   from each player; seat order, settings (the game, its house rules, the
 *   dealer, the time to answer), kicking, computer players and start from the
 *   host's own player only. The seat range comes from the chosen game.
 * - **Host loop:** one FIFO queue. Each message → validate → `applyAction` →
 *   persist (snapshot + action log) → broadcast a redacted view to every seated
 *   peer → ack.
 * - **Intents** carry a sequence number per player; a retried intent (after a
 *   reconnect) gets its original ack instead of being applied twice.
 * - **Reactions** (e.g. Hollywood's buy question): when one opens, the host
 *   starts a timer (`claimSeconds`); when it runs out, the host closes the
 *   reaction with a `closeReaction` system action (logged like any other, so
 *   replays match). Each `state` message carries the time left (`deadline`);
 *   the game state itself has no clock. Computer players answer at once.
 * - **Restore:** `HostRuntime.restore` rebuilds the game from a saved snapshot
 *   (replaying the action log) after the host tab reloads. An open reaction's
 *   timer starts again from the full time.
 * - **Host migration:** backups to the successor's device; see `migration.ts`.
 */
import {
  type Action,
  type ActionDescriptor,
  type ActionResult,
  applyAction,
  createGameWithEvents,
  type EngineError,
  eventsFor,
  type GameEvent,
  type GameSetup,
  type GameState,
  HOST,
  legalActions,
  type PlayerId,
  type PlayerView,
  type Registry,
  replay,
  viewFor,
} from "@cards/engine";
import {
  type BotLevel,
  base64url,
  type ClientMessage,
  type Deadline,
  defaultLobbySettings,
  type HostMessage,
  type LobbyChange,
  type LobbySettings,
  type LobbyView,
  PROTOCOL_VERSION,
  parseClientMessage,
  type RejectReason,
  sameName,
  seatRange,
  settingsProblem,
  uniqueName,
} from "@cards/protocol";
import { HASHED, hashToken, makeBackup } from "./migration";
import type { AckMemory, HostGameRecord, HostPlayerRecord, HostSnapshot, HostStore } from "./store";
import { realTimers, type Timers } from "./timers";
import { Emitter, type PeerId, type Transport, type Unsubscribe } from "./transport";

type Ack = HostMessage & { t: "ack" };

/** Acks remembered per player for retried intents. */
const ACK_MEMORY = 8;

export interface HostOptions {
  readonly transport: Transport;
  readonly registry: Registry;
  readonly roomId: string;
  readonly secret: string;
  /** This app build; clients from another build are rejected ("version"). */
  readonly build: string;
  /** The player token of the host's own device: that player may run the lobby. */
  readonly hostToken: string;
  readonly store?: HostStore;
  readonly timers?: Timers;
  /** Random bytes for game seeds (default: crypto.getRandomValues). */
  readonly randomBytes?: (n: number) => Uint8Array;
  /**
   * Settings for a new room (e.g. the host's last game and house rules);
   * ignored on restore and if they don't fit the registry. Default: the
   * registry's first game with its own rules.
   */
  readonly initialSettings?: LobbySettings;
  /**
   * Computer players: picks a bot's next action from its view. The app plugs
   * in `@cards/bots` here (this package doesn't depend on it). Without it,
   * the host doesn't accept computer players.
   */
  readonly botMove?: (input: BotMoveInput) => Action | null;
  /** Pause before each computer move, so people can follow (default 900 ms). */
  readonly botDelayMs?: number;
  /** Pause before a computer player answers a reaction (default 300 ms). */
  readonly botReactDelayMs?: number;
  /** How long a person must be away mid-game before the host may let a computer stand in (default 2 min). */
  readonly standInAfterMs?: number;
  /**
   * A seated player's device that sends nothing (not even its pings, every 3 s)
   * for this long counts as gone (default 12 s, the same limit players use for
   * the host). A frozen phone can keep its connection open while sending nothing.
   */
  readonly playerTimeoutMs?: number;
  /**
   * Host migration: another device took over this room as host while this
   * one was away. This runtime has stopped; the app should rejoin the room
   * as a player.
   */
  readonly onSuperseded?: () => void;
  /** At most one backup to the successor per this many ms during a game (default 2 s). */
  readonly backupDelayMs?: number;
}

export interface BotMoveInput {
  readonly game: string;
  /** The bot's own view: it sees only what its player could. */
  readonly view: PlayerView;
  readonly player: PlayerId;
  readonly level: BotLevel;
  readonly actions: readonly ActionDescriptor[];
}

/** What the host UI may read. */
export interface HostStatus {
  readonly lobby: LobbyView;
  readonly state: GameState | null;
  readonly version: number;
  /** The open reaction's time limit (ms left now), or null. */
  readonly deadline: Deadline | null;
  /** The last persistence error, if saving failed (the game goes on). */
  readonly saveError: string | null;
}

const defaultRandomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** A move a player can make: anything but sorting the hand. */
const isMove = (a: ActionDescriptor) => a.type !== "arrange" && a.type !== "closeReaction";

/**
 * A safe default move for a computer player whose bot gave nothing usable:
 * the first listed option (for a buy question, "pass"), else a hint.
 */
function fallbackMove(player: PlayerId, actions: readonly ActionDescriptor[]): Action | null {
  for (const a of actions) {
    if (a.type === "react")
      return { type: "react", player, reaction: a.reaction, answer: a.options[0] ?? null };
    if (a.type === "step" && a.payloads?.length)
      return { type: "step", player, name: a.name, payload: a.payloads[0] ?? null };
    if (a.type === "step" && a.hint !== undefined)
      return { type: "step", player, name: a.name, payload: a.hint };
    if (a.type === "commit" && a.payloads?.length)
      return { type: "commit", player, payload: a.payloads[0] ?? null };
    if (a.type === "commit" && a.hint !== undefined)
      return { type: "commit", player, payload: a.hint };
  }
  return null;
}

export class HostRuntime {
  private readonly players = new Map<PlayerId, HostPlayerRecord>();
  private seatOrder: PlayerId[] = [];
  private settings: LobbySettings;
  private nextPlayer = 1;
  private game: HostGameRecord | null = null;
  private acks: Record<PlayerId, Ack[]> = {};
  /** Which player each connected peer is (null until a hello is accepted). */
  private readonly peers = new Map<PeerId, PlayerId | null>();
  /** TV / table screens: they only ever get spectator views. */
  private readonly spectators = new Set<PeerId>();
  private queue: Promise<void> = Promise.resolve();
  private readonly changed = new Emitter<[]>();
  private readonly unsubs: Unsubscribe[];
  private readonly timers: Timers;
  private saveError: string | null = null;
  /** The pending computer move, if one is scheduled. */
  private botTimer: unknown = null;
  /** The open reaction's timer: which reaction, and when it runs out (host clock). */
  private reactionTimer: {
    readonly reaction: string;
    readonly at: number;
    readonly handle: unknown;
  } | null = null;
  private closed = false;
  /** Host migration: this room's host generation, and the successor's backups. */
  private epoch = 0;
  private backupTimer: unknown = null;
  private backupTo: PeerId | null = null;
  /** Mid-game: when each absent person went away (host clock), for stand-ins. */
  private readonly away = new Map<PlayerId, number>();
  private standInTimer: unknown = null;
  /** When the host last heard from each peer, and the peers that have gone silent. */
  private readonly lastHeard = new Map<PeerId, number>();
  private readonly silent = new Set<PeerId>();
  private readonly livenessTimer: unknown;

  constructor(
    private readonly options: HostOptions,
    snapshot?: HostSnapshot,
  ) {
    this.timers = options.timers ?? realTimers;
    const first = Object.keys(options.registry.games)[0];
    if (first === undefined) throw new Error("the registry has no games");
    this.settings =
      options.initialSettings && settingsProblem(options.initialSettings, options.registry) === null
        ? options.initialSettings
        : defaultLobbySettings(first);
    if (snapshot) this.load(snapshot);
    const t = options.transport;
    this.unsubs = [
      t.onMessage((peer, data) => this.enqueue(() => this.onMessage(peer, data))),
      t.onPeerJoin((peer) => {
        this.peers.set(peer, this.peers.get(peer) ?? null);
        this.lastHeard.set(peer, this.timers.now());
        // A device that hosted this room before (and is back) learns it was replaced.
        // (Host to host, so it's a client-side message: sent on the transport directly.)
        if (this.epoch > 0) t.send(peer, { t: "takeover", epoch: this.epoch });
      }),
      t.onPeerLeave((peer) => this.enqueue(() => this.onLeave(peer))),
    ];
    this.livenessTimer = this.timers.setInterval(
      () => this.enqueue(() => this.checkSilence()),
      3000,
    );
    // A restored game carries on by itself: computer moves, and an open reaction's timer.
    // Nobody is connected yet, so every person's away-time starts now.
    if (this.game)
      for (const p of this.players.values()) if (!p.host && !p.bot) this.markAway(p.id);
    this.scheduleReactionTimer();
    this.scheduleBots();
  }

  /** Rebuild a host from its saved snapshot (host tab reloaded); null if there is none. */
  static async restore(options: HostOptions & { store: HostStore }): Promise<HostRuntime | null> {
    const snapshot = await options.store.load(options.roomId);
    if (!snapshot) return null;
    return new HostRuntime(options, snapshot);
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  get status(): HostStatus {
    return {
      lobby: this.lobbyView(),
      state: this.game?.state ?? null,
      version: this.game?.version ?? 0,
      deadline: this.deadline(),
      saveError: this.saveError,
    };
  }

  /** Called after every change (for the host UI and tests). */
  subscribe(listener: () => void): Unsubscribe {
    return this.changed.on(listener);
  }

  /** Resolves once every message received so far has been handled. */
  idle(): Promise<void> {
    return this.queue;
  }

  close(): void {
    this.closed = true;
    for (const t of [
      this.botTimer,
      this.backupTimer,
      this.reactionTimer?.handle,
      this.standInTimer,
    ])
      if (t !== null && t !== undefined) this.timers.clearTimeout(t);
    this.timers.clearInterval(this.livenessTimer);
    this.botTimer = null;
    this.standInTimer = null;
    this.backupTimer = null;
    this.reactionTimer = null;
    for (const u of this.unsubs) u();
    this.changed.clear();
  }

  // ── Message handling ────────────────────────────────────────────────────────

  private enqueue(job: () => Promise<void> | void): void {
    this.queue = this.queue.then(async () => {
      if (!this.closed) await job();
    });
  }

  private async onMessage(peer: PeerId, data: unknown): Promise<void> {
    const msg = parseClientMessage(data);
    if (!msg) return; // Not ours or malformed: drop.
    this.lastHeard.set(peer, this.timers.now());
    if (this.silent.delete(peer)) {
      // A silent device speaks again (a phone unlocked): its player is back.
      const player = this.peers.get(peer);
      if (player) {
        this.comeBack(player);
        await this.commit({ lobby: true, persist: false });
      }
    }
    if (msg.t === "takeover") {
      if (msg.epoch > this.epoch) {
        this.close();
        this.options.onSuperseded?.();
      }
      return;
    }
    if (msg.t === "hello") {
      this.spectators.delete(peer);
      return this.onHello(peer, msg);
    }
    if (msg.t === "watch") return this.onWatch(peer, msg);
    if (msg.t === "peek") {
      if (msg.protocol !== PROTOCOL_VERSION || msg.build !== this.options.build)
        return this.reject(peer, "version");
      return this.send(peer, { t: "lobby", lobby: this.lobbyView() });
    }
    if (msg.t === "ping") return this.send(peer, { t: "pong", ts: msg.ts });
    const player = this.peers.get(peer);
    if (!player) return; // Must say hello first.
    if (msg.t === "lobby") return this.onLobby(player, msg.change);
    return this.onIntent(peer, player, msg.seq, msg.action);
  }

  private async onHello(peer: PeerId, msg: ClientMessage & { t: "hello" }): Promise<void> {
    if (msg.protocol !== PROTOCOL_VERSION || msg.build !== this.options.build)
      return this.reject(peer, "version");
    let record = await this.recordFor(msg.playerToken);
    if (!record) {
      if (this.game) return this.reject(peer, "started");
      if (this.players.size >= this.range().max) return this.reject(peer, "full");
      const host = msg.playerToken === this.options.hostToken;
      record = {
        id: `p${this.nextPlayer++}`,
        token: msg.playerToken,
        // Names are unique in a room: a second "Bo" becomes "Bo 2".
        name: uniqueName(
          msg.name,
          [...this.players.values()].map((p) => p.name),
        ),
        ready: host,
        host,
      };
      this.players.set(record.id, record);
      this.seatOrder.push(record.id);
    }
    // One connection per player: a newer one takes over the seat and the old one is told.
    for (const [p, id] of this.peers) {
      if (id === record.id && p !== peer) {
        this.peers.set(p, null);
        this.reject(p, "replaced");
      }
    }
    this.peers.set(peer, record.id);
    this.comeBack(record.id);
    const lastSeq = this.acks[record.id]?.at(-1)?.seq ?? 0;
    this.send(peer, { t: "welcome", seat: record.id, lobby: this.lobbyView(), lastSeq });
    if (this.game) this.sendState(peer, record.id, []);
    await this.commit({ lobby: true });
  }

  /** The player with this token (after a migration, seats may hold only its hash). */
  private async recordFor(token: string): Promise<HostPlayerRecord | undefined> {
    const all = [...this.players.values()];
    const plain = all.find((p) => p.token === token);
    if (plain || !all.some((p) => p.token.startsWith(HASHED))) return plain;
    const hashed = await hashToken(token);
    return all.find((p) => p.token === hashed);
  }

  /** A TV / table screen: no seat, spectator views only. */
  private async onWatch(peer: PeerId, msg: ClientMessage & { t: "watch" }): Promise<void> {
    if (msg.protocol !== PROTOCOL_VERSION || msg.build !== this.options.build)
      return this.reject(peer, "version");
    if (this.peers.get(peer)) return; // A seated player's connection can't turn into a TV.
    this.spectators.add(peer);
    this.send(peer, { t: "welcome", seat: null, lobby: this.lobbyView(), lastSeq: 0 });
    if (this.game) this.sendSpectatorState(peer, []);
    await this.commit({ lobby: true, persist: false });
  }

  private reject(peer: PeerId, reason: RejectReason): void {
    this.send(peer, { t: "reject", reason });
  }

  private async onLeave(peer: PeerId): Promise<void> {
    const player = this.peers.get(peer);
    this.peers.delete(peer);
    this.lastHeard.delete(peer);
    this.silent.delete(peer);
    if (player && this.game && !this.isConnected(player)) this.markAway(player);
    const watcher = this.spectators.delete(peer);
    if (player || watcher) await this.commit({ lobby: true, persist: false });
  }

  private async onLobby(player: PlayerId, change: LobbyChange): Promise<void> {
    const me = this.players.get(player) as HostPlayerRecord;
    if (change.kind === "playAgain") return this.playAgain(me);
    if (change.kind === "standIn") return this.setStandIn(me, change.player, change.on);
    if (this.game) return; // The lobby is closed once the game has started.
    const set = (patch: Partial<HostPlayerRecord>) => this.players.set(player, { ...me, ...patch });
    switch (change.kind) {
      case "name": {
        const others = [...this.players.values()].filter((p) => p.id !== player);
        if (others.some((p) => sameName(p.name, change.name))) return;
        set({ name: change.name });
        break;
      }
      case "ready":
        set({ ready: change.ready || me.host });
        break;
      case "seatOrder": {
        const same =
          change.order.length === this.seatOrder.length &&
          new Set(change.order).size === change.order.length &&
          change.order.every((id) => this.players.has(id));
        if (!me.host || !same) return;
        this.seatOrder = [...change.order];
        break;
      }
      case "kick": {
        const target = this.players.get(change.player);
        if (!me.host || !target || target.host) return;
        this.players.delete(target.id);
        this.seatOrder = this.seatOrder.filter((id) => id !== target.id);
        for (const [p, id] of this.peers) {
          if (id === target.id) {
            this.peers.set(p, null);
            this.reject(p, "kicked");
          }
        }
        if (this.settings.dealer === target.id)
          this.settings = { ...this.settings, dealer: "random" };
        break;
      }
      case "settings": {
        if (!me.host) return;
        const s = change.settings;
        // Another game starts from its own rules unless the host sends some along.
        const houseRules =
          s.houseRules ?? (s.game && s.game !== this.settings.game ? {} : this.settings.houseRules);
        const next = { ...this.settings, ...s, houseRules } as LobbySettings;
        if (settingsProblem(next, this.options.registry) !== null) return;
        if (next.dealer !== "random" && !this.players.has(next.dealer)) return;
        this.settings = next;
        break;
      }
      case "addBot": {
        if (!me.host || !this.options.botMove) return;
        if (this.players.size >= this.range().max) return;
        const id = `p${this.nextPlayer++}`;
        this.players.set(id, {
          id,
          token: `bot:${id}`,
          name: uniqueName(
            change.name,
            [...this.players.values()].map((p) => p.name),
          ),
          ready: true,
          host: false,
          bot: change.level,
        });
        this.seatOrder.push(id);
        break;
      }
      case "start":
        if (!me.host || !this.canStart()) return;
        return this.startGame();
    }
    await this.commit({ lobby: true });
  }

  /**
   * "Play again" (host only, once the game is over): back to the lobby with the
   * same players, seats and settings. Everyone but the host has to get ready again.
   */
  private async playAgain(me: HostPlayerRecord): Promise<void> {
    if (!me.host || this.game?.state.status !== "finished") return;
    this.game = null;
    this.acks = {};
    this.away.clear();
    for (const p of this.players.values()) {
      const { standIn: _, ...own } = p;
      this.players.set(p.id, { ...own, ready: p.host || p.bot !== undefined });
    }
    await this.commit({ lobby: true });
  }

  // ── Liveness and stand-ins (Phase 12) ───────────────────────────────────────

  /** Whether some live (not silent) device holds this player's seat. */
  private isConnected(player: PlayerId): boolean {
    for (const [peer, id] of this.peers) if (id === player && !this.silent.has(peer)) return true;
    return false;
  }

  /** Seated devices that have sent nothing for too long count as gone (a frozen phone). */
  private async checkSilence(): Promise<void> {
    const now = this.timers.now();
    const limit = this.options.playerTimeoutMs ?? 12_000;
    let changed = false;
    for (const [peer, player] of this.peers) {
      if (!player || this.silent.has(peer)) continue;
      if (now - (this.lastHeard.get(peer) ?? now) <= limit) continue;
      this.silent.add(peer);
      changed = true;
      if (this.game && !this.isConnected(player)) this.markAway(player);
    }
    if (changed) await this.commit({ lobby: true, persist: false });
  }

  /** A person is back: a computer standing in for them stops, and the seat is theirs again. */
  private comeBack(player: PlayerId): void {
    this.away.delete(player);
    const record = this.players.get(player);
    if (record?.standIn) {
      const { standIn: _, ...own } = record;
      this.players.set(player, own);
    }
  }

  private standInAfter(): number {
    return this.options.standInAfterMs ?? 120_000;
  }

  /** A person lost their connection mid-game: start their away-time (once). */
  private markAway(player: PlayerId): void {
    if (!this.away.has(player)) this.away.set(player, this.timers.now());
    this.scheduleStandInCheck();
  }

  /** Whether the host may let a computer play for this person now. */
  private canStandIn(id: PlayerId): boolean {
    const p = this.players.get(id);
    const since = this.away.get(id);
    return (
      this.game?.state.status === "playing" &&
      p !== undefined &&
      !p.host &&
      !p.bot &&
      !p.standIn &&
      since !== undefined &&
      this.timers.now() - since >= this.standInAfter()
    );
  }

  /** Tell everyone when the next absent person passes the limit (the host's button appears). */
  private scheduleStandInCheck(): void {
    if (this.closed || this.standInTimer !== null) return;
    const now = this.timers.now();
    const due = [...this.away.values()]
      .map((since) => since + this.standInAfter())
      .filter((at) => at > now);
    if (due.length === 0) return;
    this.standInTimer = this.timers.setTimeout(
      () => {
        this.standInTimer = null;
        this.enqueue(() => this.commit({ lobby: true, persist: false }));
        this.scheduleStandInCheck();
      },
      Math.min(...due) - now,
    );
  }

  private async setStandIn(me: HostPlayerRecord, id: PlayerId, on: boolean): Promise<void> {
    const target = this.players.get(id);
    if (!me.host || !target || target.host || target.bot) return;
    if (on) {
      if (!this.canStandIn(id)) return;
      this.players.set(id, { ...target, standIn: "normal" });
    } else {
      if (!target.standIn) return;
      const { standIn: _, ...own } = target;
      this.players.set(id, own);
    }
    await this.commit({ lobby: true });
  }

  private range(): { min: number; max: number } {
    return seatRange(this.settings, this.options.registry);
  }

  /** As many players as the chosen game takes, all ready. */
  canStart(): boolean {
    const players = this.seatOrder.map((id) => this.players.get(id) as HostPlayerRecord);
    const { min, max } = this.range();
    return players.length >= min && players.length <= max && players.every((p) => p.ready);
  }

  private async startGame(): Promise<void> {
    const random = this.options.randomBytes ?? defaultRandomBytes;
    const seed = base64url(random(12));
    const setup: GameSetup = {
      game: this.settings.game,
      players: this.seatOrder.map((id) => ({
        id,
        name: (this.players.get(id) as HostPlayerRecord).name,
      })),
      ...(this.settings.dealer === "random" ? {} : { dealer: this.settings.dealer }),
      options: { houseRules: this.settings.houseRules },
    };
    const { state, events } = createGameWithEvents(setup, this.options.registry, seed);
    this.game = { setup, seed, log: [], state, version: 1 };
    await this.commit({ lobby: true, events });
  }

  private async onIntent(peer: PeerId, player: PlayerId, seq: number, action: Action) {
    const past = this.acks[player] ?? [];
    const last = past.at(-1)?.seq ?? 0;
    if (seq <= last) {
      // A retry: answer with the original ack if it's still remembered.
      const old = past.find((a) => a.seq === seq);
      if (old) this.send(peer, old);
      return;
    }
    const result = this.apply(player, action);
    const ack: Ack = result.ok
      ? { t: "ack", seq, ok: true }
      : { t: "ack", seq, ok: false, error: result.error };
    this.acks = { ...this.acks, [player]: [...past, ack].slice(-ACK_MEMORY) };
    await this.commit(result.ok ? { events: result.events } : {});
    this.send(peer, ack);
  }

  /** Apply one action for `player` (who may only act for themselves; `HOST` for system actions). */
  private apply(player: PlayerId, action: Action): ActionResult {
    if (action.player !== player) {
      const error: EngineError = {
        code: "ACTION_NOT_ALLOWED",
        message: "you can only act for your own seat",
      };
      return { ok: false, error };
    }
    if (!this.game)
      return {
        ok: false,
        error: { code: "ACTION_NOT_ALLOWED", message: "the game hasn't started" },
      };
    const result = applyAction(this.game.state, action, this.options.registry);
    if (result.ok) {
      this.game = {
        ...this.game,
        state: result.state,
        log: [...this.game.log, action],
        version: this.game.version + 1,
      };
    }
    return result;
  }

  // ── Persist and broadcast ───────────────────────────────────────────────────

  /** After a change: persist, then tell the clients, then the host UI. */
  private async commit(what: {
    lobby?: boolean;
    events?: readonly GameEvent[];
    persist?: boolean;
  }): Promise<void> {
    if (what.persist !== false) await this.persist();
    // The reaction timer first, so the state messages carry the new deadline.
    this.scheduleReactionTimer();
    if (what.lobby) this.broadcastLobby();
    if (what.events) {
      for (const [peer, player] of this.peers)
        if (player) this.sendState(peer, player, what.events);
      for (const peer of this.spectators) this.sendSpectatorState(peer, what.events);
    }
    this.changed.emit();
    this.scheduleBots();
    this.scheduleBackup();
  }

  // ── Reactions (PLAN.md §6.4) ────────────────────────────────────────────────

  /**
   * After every change: a newly opened reaction gets a timer of `claimSeconds`
   * (none if the host waits for everyone); a closed one loses its timer.
   */
  private scheduleReactionTimer(): void {
    const open = this.game?.state.status === "playing" ? this.game.state.reaction : null;
    if (this.reactionTimer && this.reactionTimer.reaction !== open?.id) {
      this.timers.clearTimeout(this.reactionTimer.handle);
      this.reactionTimer = null;
    }
    const seconds = this.settings.claimSeconds;
    if (this.closed || !open || this.reactionTimer || seconds === null) return;
    const id = open.id;
    const ms = seconds * 1000;
    const handle = this.timers.setTimeout(() => this.enqueue(() => this.timeUp(id)), ms);
    this.reactionTimer = { reaction: id, at: this.timers.now() + ms, handle };
  }

  /** Time's up for a reaction: close it as the host (unanswered players count as passing). */
  private async timeUp(reaction: string): Promise<void> {
    if (this.reactionTimer?.reaction === reaction) this.reactionTimer = null;
    if (this.game?.state.reaction?.id !== reaction) return; // Closed meanwhile.
    const result = this.apply(HOST, { type: "closeReaction", player: HOST, reaction });
    if (result.ok) await this.commit({ events: result.events });
  }

  private deadline(): Deadline | null {
    const t = this.reactionTimer;
    return t ? { reaction: t.reaction, msLeft: Math.max(0, t.at - this.timers.now()) } : null;
  }

  // ── Host migration ──────────────────────────────────────────────────────────

  /**
   * The successor: the first person (not the host, not a computer) in seat
   * order who is connected. Their device gets the backups and takes over if
   * the host disappears during a game.
   */
  private successor(): { player: PlayerId; peer: PeerId } | null {
    for (const id of this.seatOrder) {
      const p = this.players.get(id);
      if (!p || p.host || p.bot) continue;
      for (const [peer, player] of this.peers)
        if (player === id && !this.silent.has(peer)) return { player: id, peer };
    }
    return null;
  }

  /** During a game: a backup to the successor now if they changed, else within `backupDelayMs`. */
  private scheduleBackup(): void {
    if (this.closed || !this.game) return;
    const to = this.successor()?.peer ?? null;
    if (to !== this.backupTo) {
      this.backupTo = to;
      if (this.backupTimer !== null) this.timers.clearTimeout(this.backupTimer);
      this.backupTimer = null;
      void this.sendBackup();
      return;
    }
    if (this.backupTimer !== null || to === null) return;
    this.backupTimer = this.timers.setTimeout(() => {
      this.backupTimer = null;
      void this.sendBackup();
    }, this.options.backupDelayMs ?? 2000);
  }

  private async sendBackup(): Promise<void> {
    const to = this.backupTo;
    if (this.closed || to === null || !this.game) return;
    const backup = await makeBackup(this.snapshot());
    if (!this.closed && this.backupTo === to)
      this.send(to, { t: "backup", backup: backup as unknown as Record<string, unknown> });
  }

  // ── Computer players ────────────────────────────────────────────────────────

  /** Computer players with a move to make now, in seat order, and whether it's a reaction. */
  private busyBots(): { player: HostPlayerRecord; reacting: boolean }[] {
    const state = this.game?.state;
    if (state?.status !== "playing") return [];
    return this.seatOrder
      .map((id) => this.players.get(id) as HostPlayerRecord)
      .filter((p) => p.bot || p.standIn)
      .map((p) => ({ player: p, actions: legalActions(state, p.id, this.options.registry) }))
      .filter((b) => b.actions.some(isMove))
      .map((b) => ({ player: b.player, reacting: b.actions.some((a) => a.type === "react") }));
  }

  /**
   * After every change: if a computer player can act, schedule one move after
   * a short pause (shorter for answering a reaction). Each move goes through
   * the same queue as a person's, and its commit schedules the next.
   */
  private scheduleBots(): void {
    if (this.closed || this.botTimer !== null || !this.options.botMove) return;
    const busy = this.busyBots();
    if (busy.length === 0) return;
    const delay = busy.some((b) => b.reacting)
      ? (this.options.botReactDelayMs ?? 300)
      : (this.options.botDelayMs ?? 900);
    this.botTimer = this.timers.setTimeout(() => {
      this.botTimer = null;
      this.enqueue(() => this.botTurn());
    }, delay);
  }

  private async botTurn(): Promise<void> {
    const busy = this.busyBots();
    const bot = (busy.find((b) => b.reacting) ?? busy[0])?.player;
    const state = this.game?.state;
    // A computer player, or a computer standing in for a person who is away.
    const level = bot?.bot ?? bot?.standIn;
    if (!bot || !level || !state || !this.options.botMove) return;
    const registry = this.options.registry;
    const actions = legalActions(state, bot.id, registry);
    let action: Action | null = null;
    try {
      action = this.options.botMove({
        game: state.game,
        view: viewFor(state, bot.id, registry),
        player: bot.id,
        level,
        actions,
      });
    } catch {
      action = null;
    }
    let result = action ? this.apply(bot.id, action) : null;
    // A bot that can't decide or picks an illegal move must not stall the game.
    if (!result?.ok) {
      const fallback = fallbackMove(bot.id, actions);
      result = fallback ? this.apply(bot.id, fallback) : null;
    }
    if (result?.ok) await this.commit({ events: result.events });
  }

  private async persist(): Promise<void> {
    if (!this.options.store) return;
    try {
      await this.options.store.save(this.snapshot());
      this.saveError = null;
    } catch (e) {
      this.saveError = e instanceof Error ? e.message : String(e);
    }
  }

  private broadcastLobby(): void {
    const lobby = this.lobbyView();
    for (const [peer, player] of this.peers) if (player) this.send(peer, { t: "lobby", lobby });
    for (const peer of this.spectators) this.send(peer, { t: "lobby", lobby });
  }

  private sendState(peer: PeerId, player: PlayerId, events: readonly GameEvent[]): void {
    const game = this.game as HostGameRecord;
    const registry = this.options.registry;
    this.send(peer, {
      t: "state",
      version: game.version,
      view: viewFor(game.state, player, registry),
      events: eventsFor(events, player),
      actions: legalActions(game.state, player, registry),
      deadline: this.deadline(),
    });
  }

  /** The spectator's state: `viewFor(…, "spectator")`, events redacted for a spectator, nothing to do. */
  private sendSpectatorState(peer: PeerId, events: readonly GameEvent[]): void {
    const game = this.game as HostGameRecord;
    this.send(peer, {
      t: "state",
      version: game.version,
      view: viewFor(game.state, "spectator", this.options.registry),
      events: eventsFor(events, "spectator"),
      actions: [],
      deadline: this.deadline(),
    });
  }

  private send(peer: PeerId, message: HostMessage): void {
    this.options.transport.send(peer, message);
  }

  private lobbyView(): LobbyView {
    const { min, max } = this.range();
    return {
      players: this.seatOrder.map((id) => {
        const p = this.players.get(id) as HostPlayerRecord;
        return {
          id,
          name: p.name,
          ready: p.ready,
          connected: p.bot ? true : this.isConnected(id),
          host: p.host,
          bot: p.bot ?? null,
          ...(p.standIn ? { standIn: true } : {}),
          ...(this.canStandIn(id) ? { canStandIn: true } : {}),
        };
      }),
      settings: this.settings,
      started: this.game !== null,
      minPlayers: min,
      maxPlayers: max,
      watchers: this.spectators.size,
      successor: this.game ? (this.successor()?.player ?? null) : null,
      epoch: this.epoch,
    };
  }

  snapshot(): HostSnapshot {
    return {
      schema: 1,
      roomId: this.options.roomId,
      secret: this.options.secret,
      hostToken: this.options.hostToken,
      players: this.seatOrder.map((id) => this.players.get(id) as HostPlayerRecord),
      settings: this.settings,
      nextPlayer: this.nextPlayer,
      game: this.game,
      acks: this.acks as AckMemory,
      savedAt: this.timers.now(),
      epoch: this.epoch,
    };
  }

  private load(s: HostSnapshot): void {
    this.epoch = s.epoch ?? 0;
    for (const p of s.players) this.players.set(p.id, p);
    this.seatOrder = s.players.map((p) => p.id);
    this.settings = s.settings;
    this.nextPlayer = s.nextPlayer;
    this.acks = Object.fromEntries(Object.entries(s.acks).map(([k, v]) => [k, [...v]]));
    if (s.game) {
      // The log is the source of truth; the saved state must match it.
      const state = replay(s.game.setup, s.game.seed, s.game.log, this.options.registry);
      if (JSON.stringify(state) !== JSON.stringify(s.game.state))
        throw new Error("saved game state doesn't match its action log");
      this.game = { ...s.game, state };
    }
  }
}
