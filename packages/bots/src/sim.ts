/**
 * Simulation runner (PLAN.md Phase 5): plays seeded games with bots, checks
 * the invariants after every action, optionally fuzzes the engine with junk
 * actions in between, and gathers statistics for a sanity report.
 *
 * Everything is deterministic from the simulation seed, so any violation can
 * be reproduced with `runGame(gameConfig(seed, index, options))`. Timing is
 * optional (`now`), because the pure packages may not read clocks.
 */
import {
  type Action,
  type ActionDescriptor,
  applyAction,
  createGame,
  type EngineErrorCode,
  type GameEvent,
  type GameSetup,
  type GameState,
  gameOf,
  HOST,
  type Json,
  legalActions,
  type PlayerId,
  type Registry,
  type Rng,
  replay,
  viewFor,
} from "@cards/engine";
import {
  BYGGKASINO,
  createRegistry,
  HJARTER,
  HOLLYWOOD,
  PLUMP,
  SKITGUBBE,
  TRETTIOETT,
  VANDATTA,
} from "@cards/games";
import { isMove } from "./answers";
import { createByggkasinoBot } from "./byggkasino";
import { junkAction } from "./fuzz";
import { createHjarterBot } from "./hjarter";
import { createHollywoodBot } from "./hollywood";
import { checkTransition, jsonProblem } from "./invariants";
import { createPlumpBot } from "./plump";
import { createRandomBot } from "./random";
import { createSkitgubbeBot } from "./skitgubbe";
import { createTrettioettBot } from "./trettioett";
import { type Bot, botRng } from "./types";
import { createVandattaBot } from "./vandatta";

// ── Bots and game configs ─────────────────────────────────────────────────────

/** Bot kinds per game; the first is the default seat filler. */
export const BOT_KINDS: Readonly<Record<string, readonly string[]>> = {
  [HOLLYWOOD]: ["normal", "easy", "random"],
  [SKITGUBBE]: ["normal", "easy", "random"],
  [VANDATTA]: ["normal", "easy", "random"],
  [HJARTER]: ["normal", "easy", "random"],
  [TRETTIOETT]: ["normal", "easy", "random"],
  [PLUMP]: ["normal", "easy", "random"],
  [BYGGKASINO]: ["normal", "easy", "random"],
};

export function createBot(game: string, kind: string, seed: string): Bot {
  if (kind === "random") return createRandomBot(seed);
  if (game === HOLLYWOOD && (kind === "easy" || kind === "normal"))
    return createHollywoodBot(kind, seed);
  if (game === SKITGUBBE && (kind === "easy" || kind === "normal"))
    return createSkitgubbeBot(kind, seed);
  if (game === VANDATTA && (kind === "easy" || kind === "normal"))
    return createVandattaBot(kind, seed);
  if (game === HJARTER && (kind === "easy" || kind === "normal"))
    return createHjarterBot(kind, seed);
  if (game === TRETTIOETT && (kind === "easy" || kind === "normal"))
    return createTrettioettBot(kind, seed);
  if (game === PLUMP && (kind === "easy" || kind === "normal")) return createPlumpBot(kind, seed);
  if (game === BYGGKASINO && (kind === "easy" || kind === "normal"))
    return createByggkasinoBot(kind, seed);
  throw new RangeError(`no ${kind} bot for ${game}`);
}

export interface SimGameConfig {
  readonly seed: string;
  readonly setup: GameSetup;
  /** One bot kind per seat, in seat order. */
  readonly bots: readonly string[];
}

export interface ConfigOptions {
  /** Default Hollywood. */
  readonly game?: string;
  /** Player counts to choose from (default the game's whole range). */
  readonly playerCounts?: readonly number[];
  /** Bot kinds to choose from per seat (default all the game has). */
  readonly bots?: readonly string[];
  /** "default": the game's defaults; "random": every house rule random. */
  readonly houseRules?: "default" | "random";
}

/** Check the views for leaks after every this-many actions (they are the slowest check). */
const LEAK_EVERY = 4;

const NAMES = ["Ada", "Bo", "Cy", "Di", "Ek", "Fia", "Gus", "Hed"];

function pickOne<T>(rng: Rng, items: readonly T[]): T {
  return items[rng.int(items.length)] as T;
}

let shared: Registry | null = null;
/** The registry of every game, built once. */
export function simRegistry(): Registry {
  shared ??= createRegistry();
  return shared;
}

/** A random allowed value for every house rule of a game. */
export function randomHouseRules(rng: Rng, game: string): Record<string, Json> {
  const meta = gameOf(simRegistry(), game).module.houseRules ?? [];
  return Object.fromEntries(meta.map((r) => [r.key, pickOne(rng, r.values)]));
}

/** Game `index` of a simulation: player count, house rules, dealer and bots, from the seed. */
export function gameConfig(
  simSeed: string,
  index: number,
  options: ConfigOptions = {},
): SimGameConfig {
  const seed = `${simSeed}#${index}`;
  const rng = botRng(`config:${seed}`);
  const game = options.game ?? HOLLYWOOD;
  const { min, max } = gameOf(simRegistry(), game).module.players;
  const counts = options.playerCounts ?? Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const count = pickOne(rng, counts);
  const kinds = options.bots ?? BOT_KINDS[game] ?? ["random"];
  const players = NAMES.slice(0, count).map((name, i) => ({
    id: String.fromCharCode(97 + i),
    name,
  }));
  const houseRules = options.houseRules === "random" ? randomHouseRules(rng, game) : {};
  // Dealer first, then the bots: the order the seeded configs were made in.
  const dealer = pickOne(rng, players).id;
  const bots: string[] = players.map(() => pickOne(rng, kinds));
  // In games where random players may draw instead of playing, a table of
  // nothing but random players only measures how long random play takes
  // (tens of thousands of actions); one easy player in the first seat ends it.
  if (NO_ALL_RANDOM.has(game) && !bots.some((b) => b !== "random") && kinds.includes("easy"))
    bots[0] = "easy";
  return {
    seed,
    setup: { game, players, dealer, options: { houseRules } },
    bots,
  };
}

/** Games where a table of random players alone is too slow to simulate (see `gameConfig`). */
const NO_ALL_RANDOM: ReadonlySet<string> = new Set([VANDATTA]);

// ── One game ──────────────────────────────────────────────────────────────────

export interface RunOptions {
  /** Check the invariants after every action (slower). Default true. */
  readonly checkInvariants?: boolean;
  /** Replay the action log at the end and compare. Default true. */
  readonly checkReplay?: boolean;
  /** Chance (0–1) of a junk action before each real one. Default 0. */
  readonly fuzzRate?: number;
  /** Chance (0–1) that the host closes an open reaction before anyone answers (a timeout). Default 0.2. */
  readonly timeoutRate?: number;
  /** Clock in milliseconds, for timing; omit to skip timing. */
  readonly now?: () => number;
  /** Give up after this many actions. Default 20 000. */
  readonly maxActions?: number;
  /** Bot factory (tests plant a misbehaving bot with it). Default `createBot`. */
  readonly createBot?: (game: string, kind: string, seed: string) => Bot;
}

export interface Violation {
  readonly seed: string;
  /** Index into the game's action log when it was found (-1: at the end). */
  readonly action: number;
  readonly message: string;
}

export interface GameRun {
  readonly config: SimGameConfig;
  readonly finished: boolean;
  readonly state: GameState;
  readonly log: readonly Action[];
  readonly violations: readonly Violation[];
  /** Junk actions sent, and how many the engine accepted (legal by chance). */
  readonly fuzz: { readonly sent: number; readonly accepted: number };
  /** Game events by type (for the report: buys, refills, …). */
  readonly events: Readonly<Record<string, number>>;
  /** Rounds in which at least one event of each type happened (e.g. the stock was rebuilt). */
  readonly roundsWith: Readonly<Record<string, number>>;
  /** Milliseconds per real `applyAction` call (empty without a clock). */
  readonly applyMs: readonly number[];
  /** Whole game, engine and bots, without invariant checks and replay (0 without a clock). */
  readonly gameMs: number;
}

const ERROR_CODES: readonly EngineErrorCode[] = [
  "MALFORMED_ACTION",
  "UNKNOWN_PLAYER",
  "GAME_FINISHED",
  "NOT_YOUR_TURN",
  "ACTION_NOT_ALLOWED",
  "PROMPT_PENDING",
  "NO_SUCH_PROMPT",
  "INVALID_ANSWER",
  "INVALID_PAYLOAD",
  "REACTION_OPEN",
  "NO_SUCH_REACTION",
  "HOST_ONLY",
  "CONTRACT_NOT_MET",
];

function message(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function runGame(config: SimGameConfig, options: RunOptions = {}): GameRun {
  const registry = simRegistry();
  const game = config.setup.game;
  const check = options.checkInvariants ?? true;
  const fuzzRate = options.fuzzRate ?? 0;
  const timeoutRate = options.timeoutRate ?? 0.2;
  const maxActions = options.maxActions ?? 20_000;
  const now = options.now;
  const rng = botRng(`sim:${config.seed}`);
  const make = options.createBot ?? createBot;
  const bots = new Map<PlayerId, Bot>(
    config.setup.players.map((p, i) => [
      p.id,
      make(game, config.bots[i] ?? "random", `${config.seed}/${p.id}`),
    ]),
  );
  const violations: Violation[] = [];
  const flag = (action: number, msg: string) =>
    violations.push({ seed: config.seed, action, message: msg });

  const log: Action[] = [];
  const applyMs: number[] = [];
  const events: Record<string, number> = {};
  const roundsWith: Record<string, number> = {};
  let seen = new Set<string>();
  const fuzz = { sent: 0, accepted: 0 };
  let overhead = 0;
  const started = now?.() ?? 0;
  let state = createGame(config.setup, registry, config.seed);

  /** Apply, check and record one action. Returns false if it was refused. */
  const apply = (action: Action, junk: boolean): boolean => {
    const t0 = now?.() ?? 0;
    let r: ReturnType<typeof applyAction>;
    try {
      r = applyAction(state, action, registry);
    } catch (e) {
      flag(
        log.length,
        `applyAction threw on ${junk ? "a junk" : "a bot"} action ${safeJson(action)}: ${message(e)}`,
      );
      return false;
    }
    if (now && !junk) applyMs.push(now() - t0);
    if (!r.ok) {
      if (!ERROR_CODES.includes(r.error.code))
        flag(log.length, `unknown error code ${r.error.code}`);
      if (!junk)
        flag(
          log.length,
          `${bots.get(action.player)?.name ?? action.player} made an illegal move ${safeJson(action)}: ${r.error.code} ${r.error.message}`,
        );
      return false;
    }
    if (junk) fuzz.accepted += 1;
    const t1 = now?.() ?? 0;
    if (check) {
      // Views are checked after every LEAK_EVERY-th action, one viewer at a time in rotation.
      const viewers = [...r.state.seatOrder, "spectator"] as const;
      const k = log.length / LEAK_EVERY;
      const viewer = Number.isInteger(k)
        ? (viewers[k % viewers.length] as (typeof viewers)[number])
        : null;
      for (const v of checkTransition(state, r.state, r.events, registry, viewer, action))
        flag(log.length, v);
    }
    for (const e of r.events as GameEvent[]) {
      events[e.type] = (events[e.type] ?? 0) + 1;
      seen.add(e.type);
    }
    if (r.state.round !== state.round || r.state.status === "finished") {
      for (const type of seen) roundsWith[type] = (roundsWith[type] ?? 0) + 1;
      seen = new Set();
    }
    overhead += (now?.() ?? 0) - t1;
    log.push(action);
    state = r.state;
    return true;
  };

  while (state.status === "playing" && log.length < maxActions) {
    if (fuzzRate > 0 && rng.int(1_000_000) < fuzzRate * 1_000_000) {
      fuzz.sent += 1;
      const before = check ? JSON.stringify(state) : "";
      const accepted = fuzz.accepted;
      apply(junkAction(rng, state), true);
      if (check && fuzz.accepted === accepted && JSON.stringify(state) !== before)
        flag(log.length, "a refused junk action changed the state");
      if (state.status !== "playing") break;
    }
    const reaction = state.reaction;
    if (reaction && rng.int(1_000_000) < timeoutRate * 1_000_000) {
      if (!apply({ type: "closeReaction", player: HOST, reaction: reaction.id }, false)) break;
      continue;
    }
    const actors = state.seatOrder
      .map((id) => ({ id, actions: legalActions(state, id, registry) }))
      .filter((a) => a.actions.some(isMove));
    if (actors.length === 0) {
      flag(log.length, `nobody can act in round ${state.round}, step ${state.step?.id}`);
      break;
    }
    const actor = pickOne(rng, actors);
    const bot = bots.get(actor.id) as Bot;
    const view = viewFor(state, actor.id, registry);
    const action = bot.decide({
      view,
      player: actor.id,
      actions: actor.actions as readonly ActionDescriptor[],
    });
    if (!action) {
      flag(log.length, `${bot.name} gave no action`);
      break;
    }
    if (!apply(action, false)) break;
  }
  const gameMs = now ? now() - started - overhead : 0;

  const finished = state.status === "finished";
  if (!finished && violations.length === 0)
    flag(log.length, `unfinished after ${log.length} actions`);
  if (finished && (options.checkReplay ?? true)) {
    try {
      const again = replay(config.setup, config.seed, log, registry);
      if (JSON.stringify(again) !== JSON.stringify(state))
        flag(-1, "replay differs from the live state");
    } catch (e) {
      flag(-1, `replay failed: ${message(e)}`);
    }
    const json = jsonProblem(log, "log");
    if (json) flag(-1, `the action log is not plain JSON at ${json}`);
  }
  return { config, finished, state, log, violations, fuzz, events, roundsWith, applyMs, gameMs };
}

// ── Many games ────────────────────────────────────────────────────────────────

export interface SimOptions extends ConfigOptions, RunOptions {
  readonly games: number;
  readonly seed?: string;
  /** Index of the first game (for splitting a simulation over processes). Default 0. */
  readonly offset?: number;
  /** Called after each game (progress output). */
  readonly onGame?: (run: GameRun, index: number) => void;
}

export interface BotStats {
  readonly seats: number;
  /** First places (shared places count for everyone in them). */
  readonly wins: number;
  readonly totalScore: number;
}

export interface SimReport {
  readonly game: string;
  readonly games: number;
  readonly finished: number;
  readonly violations: readonly Violation[];
  readonly violationCount: number;
  readonly byBot: Readonly<Record<string, BotStats>>;
  readonly byPlayers: Readonly<Record<string, { games: number; actions: number }>>;
  /** Events by type over all games. */
  readonly events: Readonly<Record<string, number>>;
  /** Rounds with at least one event of each type, over all games. */
  readonly roundsWith: Readonly<Record<string, number>>;
  /** Rounds played, and player-rounds with their total points (average penalty). */
  readonly rounds: number;
  readonly playerRounds: number;
  readonly roundPoints: number;
  readonly fuzz: { readonly sent: number; readonly accepted: number };
  readonly applyMs: readonly number[];
  readonly gameMs: readonly number[];
}

/** Violations kept in full in a report; the rest are only counted. */
const KEEP_VIOLATIONS = 50;

function addCounts(
  into: Record<string, number>,
  from: Readonly<Record<string, number>>,
): Record<string, number> {
  for (const [k, n] of Object.entries(from)) into[k] = (into[k] ?? 0) + n;
  return into;
}

/** Combine the reports of parts of one simulation (e.g. from worker processes). */
export function mergeReports(parts: readonly SimReport[]): SimReport {
  const [first] = parts;
  if (!first) throw new RangeError("no reports to merge");
  const byBot: Record<string, BotStats> = {};
  const byPlayers: Record<string, { games: number; actions: number }> = {};
  for (const p of parts) {
    for (const [k, b] of Object.entries(p.byBot)) {
      const a = byBot[k] ?? { seats: 0, wins: 0, totalScore: 0 };
      byBot[k] = {
        seats: a.seats + b.seats,
        wins: a.wins + b.wins,
        totalScore: a.totalScore + b.totalScore,
      };
    }
    for (const [k, b] of Object.entries(p.byPlayers)) {
      const a = byPlayers[k] ?? { games: 0, actions: 0 };
      byPlayers[k] = { games: a.games + b.games, actions: a.actions + b.actions };
    }
  }
  const sum = (f: (r: SimReport) => number) => parts.reduce((n, r) => n + f(r), 0);
  return {
    game: first.game,
    games: sum((r) => r.games),
    finished: sum((r) => r.finished),
    violations: parts.flatMap((r) => r.violations).slice(0, KEEP_VIOLATIONS),
    violationCount: sum((r) => r.violationCount),
    byBot,
    byPlayers,
    events: parts.reduce((acc, r) => addCounts(acc, r.events), {} as Record<string, number>),
    roundsWith: parts.reduce(
      (acc, r) => addCounts(acc, r.roundsWith),
      {} as Record<string, number>,
    ),
    rounds: sum((r) => r.rounds),
    playerRounds: sum((r) => r.playerRounds),
    roundPoints: sum((r) => r.roundPoints),
    fuzz: { sent: sum((r) => r.fuzz.sent), accepted: sum((r) => r.fuzz.accepted) },
    applyMs: parts.flatMap((r) => r.applyMs),
    gameMs: parts.flatMap((r) => r.gameMs),
  };
}

export function runSimulation(options: SimOptions): SimReport {
  const seed = options.seed ?? "sim";
  const byBot: Record<string, { seats: number; wins: number; totalScore: number }> = {};
  const byPlayers: Record<string, { games: number; actions: number }> = {};
  const events: Record<string, number> = {};
  const roundsWith: Record<string, number> = {};
  const violations: Violation[] = [];
  let violationCount = 0;
  let finished = 0;
  let rounds = 0;
  let playerRounds = 0;
  let roundPoints = 0;
  const fuzz = { sent: 0, accepted: 0 };
  const applyMs: number[] = [];
  const gameMs: number[] = [];

  const offset = options.offset ?? 0;
  for (let i = offset; i < offset + options.games; i++) {
    const run = runGame(gameConfig(seed, i, options), options);
    violationCount += run.violations.length;
    violations.push(...run.violations.slice(0, Math.max(0, KEEP_VIOLATIONS - violations.length)));
    fuzz.sent += run.fuzz.sent;
    fuzz.accepted += run.fuzz.accepted;
    for (const [type, n] of Object.entries(run.events)) events[type] = (events[type] ?? 0) + n;
    for (const [type, n] of Object.entries(run.roundsWith))
      roundsWith[type] = (roundsWith[type] ?? 0) + n;
    for (const ms of run.applyMs) applyMs.push(ms);
    if (options.now) gameMs.push(run.gameMs);
    rounds += run.state.results.length;
    for (const r of run.state.results)
      for (const v of Object.values(r.points)) {
        playerRounds += 1;
        roundPoints += v;
      }
    if (run.finished) {
      finished += 1;
      const n = String(run.config.bots.length);
      byPlayers[n] ??= { games: 0, actions: 0 };
      byPlayers[n].games += 1;
      byPlayers[n].actions += run.log.length;
      const first = new Set(run.state.ranking?.[0] ?? []);
      run.config.setup.players.forEach((p, seat) => {
        const kind = run.config.bots[seat] ?? "random";
        byBot[kind] ??= { seats: 0, wins: 0, totalScore: 0 };
        byBot[kind].seats += 1;
        byBot[kind].totalScore += run.state.players[p.id]?.score ?? 0;
        if (first.has(p.id)) byBot[kind].wins += 1;
      });
    }
    options.onGame?.(run, i);
  }
  return {
    game: options.game ?? HOLLYWOOD,
    games: options.games,
    finished,
    violations,
    violationCount,
    byBot,
    byPlayers,
    events,
    roundsWith,
    rounds,
    playerRounds,
    roundPoints,
    fuzz,
    applyMs,
    gameMs,
  };
}
