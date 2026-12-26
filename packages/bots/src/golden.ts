/**
 * Golden replays (PLAN.md Phase 5): a fixed set of complete games, recorded
 * once: setup, seed and every action, plus fingerprints of the final state
 * and of every event on the way. Replaying them later must give exactly the
 * same results. If a change alters them, a game's behaviour changed: a bug,
 * unless the rules were deliberately changed (then re-record: AGENTS.md).
 *
 * Fingerprints spot change, not tampering: two 53-bit hashes of canonical
 * JSON (keys sorted, so reordering fields isn't a "change").
 */
import {
  type Action,
  applyAction,
  createGameWithEvents,
  type GameSetup,
  type GameState,
  replay,
} from "@cards/engine";
import {
  BYGGKASINO,
  HJARTER,
  HOLLYWOOD,
  PLUMP,
  SKITGUBBE,
  TRETTIOETT,
  VANDATTA,
} from "@cards/games";
import { gameConfig, runGame, type SimGameConfig, simRegistry } from "./sim";

/** JSON with object keys sorted, so equal data always gives the same text. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** cyrb53: a fast, well-mixed 53-bit string hash. */
function cyrb53(text: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** A fingerprint of a text: two independent 53-bit hashes, as hex. */
export function fingerprint(text: string): string {
  return [cyrb53(text, 1), cyrb53(text, 2)].map((n) => n.toString(16).padStart(14, "0")).join("");
}

/** What a reader checks first when a golden game no longer matches. */
export interface GoldenSummary {
  readonly status: GameState["status"];
  readonly round: number;
  readonly scores: Readonly<Record<string, number>>;
  readonly ranking: readonly (readonly string[])[] | null;
}

export interface GoldenGame {
  readonly format: 1;
  readonly name: string;
  readonly seed: string;
  readonly setup: GameSetup;
  readonly bots: readonly string[];
  readonly log: readonly Action[];
  readonly summary: GoldenSummary;
  readonly fingerprints: {
    readonly state: string;
    readonly events: string;
    readonly eventCount: number;
  };
}

const VARIANTS = ["normal", "mixed", "easy", "houseRules"] as const;

/**
 * The recorded set: per game, each player count (Hollywood 4, 5 and 6;
 * Skitgubbe 2, 3 and 4; Vändåtta 3, 5 and 8; Hjärter 3, 4 and 5; 31 2, 4 and 7; Plump 3, 4 and 6; Byggkasino 2, 3 and 4) × normal
 * bots, a mix of all bots, easy bots, and random house rules with a mix of
 * bots: 84 games.
 */
export function goldenConfigs(): { name: string; config: SimGameConfig }[] {
  const out: { name: string; config: SimGameConfig }[] = [];
  const sets: [string, readonly number[]][] = [
    [HOLLYWOOD, [4, 5, 6]],
    [SKITGUBBE, [2, 3, 4]],
    [VANDATTA, [3, 5, 8]],
    [HJARTER, [3, 4, 5]],
    [TRETTIOETT, [2, 4, 7]],
    [PLUMP, [3, 4, 6]],
    [BYGGKASINO, [2, 3, 4]],
  ];
  for (const [game, counts] of sets)
    for (const players of counts)
      for (const variant of VARIANTS) {
        const name = `${game}-${players}p-${variant}`;
        const bots =
          variant === "normal"
            ? ["normal"]
            : variant === "easy"
              ? ["easy"]
              : ["normal", "easy", "random"];
        const config = gameConfig(`golden:${name}`, 0, {
          game,
          playerCounts: [players],
          bots,
          houseRules: variant === "houseRules" ? "random" : "default",
        });
        out.push({ name, config });
      }
  return out;
}

function summaryOf(state: GameState): GoldenSummary {
  return {
    status: state.status,
    round: state.round,
    scores: Object.fromEntries(state.seatOrder.map((id) => [id, state.players[id]?.score ?? 0])),
    ranking: state.ranking,
  };
}

/** Play the game action by action: the final state and the fingerprints. */
function play(setup: GameSetup, seed: string, log: readonly Action[]) {
  const registry = simRegistry();
  const start = createGameWithEvents(setup, registry, seed);
  let state = start.state;
  let events = fingerprint(canonicalJson(start.events));
  let eventCount = start.events.length;
  log.forEach((action, i) => {
    const r = applyAction(state, action, registry);
    if (!r.ok)
      throw new Error(
        `action ${i} (${action.type}) was refused: ${r.error.code} ${r.error.message}`,
      );
    state = r.state;
    events = fingerprint(events + canonicalJson(r.events));
    eventCount += r.events.length;
  });
  return { state, fingerprints: { state: fingerprint(canonicalJson(state)), events, eventCount } };
}

/** Record one golden game: bots play it, then it is replayed for the fingerprints. */
export function recordGolden(name: string, config: SimGameConfig): GoldenGame {
  const run = runGame(config);
  if (!run.finished) throw new Error(`${name}: the game did not finish`);
  if (run.violations.length > 0) throw new Error(`${name}: ${run.violations[0]?.message}`);
  const { state, fingerprints } = play(config.setup, config.seed, run.log);
  return {
    format: 1,
    name,
    seed: config.seed,
    setup: config.setup,
    bots: config.bots,
    log: run.log,
    summary: summaryOf(state),
    fingerprints,
  };
}

/** Replay a golden game with today's code: the differences (empty = unchanged), most readable first. */
export function checkGolden(game: GoldenGame): string[] {
  let played: ReturnType<typeof play>;
  try {
    played = play(game.setup, game.seed, game.log);
  } catch (e) {
    return [`${game.name}: ${(e as Error).message}`];
  }
  const problems: string[] = [];
  const now = summaryOf(played.state);
  if (canonicalJson(now) !== canonicalJson(game.summary))
    problems.push(
      `${game.name}: the result changed: was ${canonicalJson(game.summary)}, now ${canonicalJson(now)}`,
    );
  if (played.fingerprints.eventCount !== game.fingerprints.eventCount)
    problems.push(
      `${game.name}: ${game.fingerprints.eventCount} events before, ${played.fingerprints.eventCount} now`,
    );
  if (played.fingerprints.events !== game.fingerprints.events)
    problems.push(`${game.name}: the events along the way changed`);
  if (played.fingerprints.state !== game.fingerprints.state)
    problems.push(`${game.name}: the final game state changed`);
  // The engine's own replay must agree with action-by-action play.
  const replayed = replay(game.setup, game.seed, game.log, simRegistry());
  if (canonicalJson(replayed) !== canonicalJson(played.state))
    problems.push(`${game.name}: replay() and action-by-action play disagree`);
  return problems;
}
