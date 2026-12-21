/**
 * Test helpers: set up miniCards games and play them with random legal moves.
 */
import { applyAction, createGame, legalActions } from "../engine";
import { buildRegistry, type GameExtension, type Registry } from "../registry";
import { Rng, seedRng } from "../rng";
import type {
  Action,
  ActionDescriptor,
  GameEvent,
  GameSetup,
  GameState,
  Json,
  PlayerId,
} from "../types";
import { HOST } from "../types";
import { miniCards } from "./miniCards";

export const registry: Registry = buildRegistry([miniCards]);

export function setup(players = 3, houseRules: Record<string, Json> = {}): GameSetup {
  return {
    game: "mini",
    players: Array.from({ length: players }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` })),
    dealer: "p1",
    options: { houseRules },
  };
}

export function newGame(
  players = 3,
  seed = "seed",
  houseRules: Record<string, Json> = {},
): GameState {
  return createGame(setup(players, houseRules), registry, seed);
}

export function registryWith(...extensions: GameExtension[]): Registry {
  return buildRegistry([miniCards], extensions);
}

/** Apply or fail the test. */
export function act(
  state: GameState,
  action: Action,
  reg: Registry = registry,
): { state: GameState; events: readonly GameEvent[] } {
  const r = applyAction(state, action, reg);
  if (!r.ok)
    throw new Error(`${JSON.stringify(action)} failed: ${r.error.code} ${r.error.message}`);
  return { state: r.state, events: r.events };
}

/** Every concrete action a descriptor allows (arrange: a reversed order). */
export function concrete(state: GameState, player: PlayerId, d: ActionDescriptor): Action[] {
  switch (d.type) {
    case "step":
      return (d.payloads ?? [null]).map((payload) => ({
        type: "step",
        player,
        name: d.name,
        payload,
      }));
    case "commit": {
      // Free-form commits: try each hinted candidate (or null).
      const payloads = d.payloads ?? (Array.isArray(d.hint) ? d.hint : [null]);
      return payloads.map((payload) => ({ type: "commit", player, payload }));
    }
    case "react":
      return d.options.map((answer) => ({ type: "react", player, reaction: d.reaction, answer }));
    case "closeReaction":
      return [{ type: "closeReaction", player: HOST, reaction: d.reaction }];
    case "arrange":
      return d.zones.map((zone) => ({
        type: "arrange",
        player,
        zone,
        order: [...(state.zones[zone]?.cards ?? [])].reverse(),
      }));
    case "answerPrompt": {
      const p = d.prompt;
      const answers: Json[] =
        p.kind === "chooseOne"
          ? p.options.map((_, i) => i)
          : p.kind === "chooseNumber"
            ? [p.min, p.max]
            : p.kind === "confirm"
              ? [true, false]
              : p.kind === "chooseZone"
                ? [...p.zones]
                : [[], p.cards.slice(0, p.max)];
      return answers.map((answer) => ({ type: "answerPrompt", player, prompt: p.id, answer }));
    }
  }
}

/** All concrete actions anyone (including the host) may take now. */
export function allMoves(
  state: GameState,
  reg: Registry = registry,
  withArrange = false,
): Action[] {
  const actors = [...state.seatOrder, HOST];
  return actors.flatMap((p) =>
    legalActions(state, p, reg)
      .filter((d) => withArrange || d.type !== "arrange")
      .flatMap((d) => concrete(state, p, d)),
  );
}

export interface PlayResult {
  readonly states: GameState[];
  readonly log: Action[];
  readonly events: GameEvent[][];
}

/** Play random legal moves from a seed until the game ends (or `max` moves). */
export function playRandom(
  start: GameState,
  seed: string,
  max = 3000,
  reg: Registry = registry,
): PlayResult {
  const rng = new Rng({ rng: seedRng(seed) });
  const states = [start];
  const log: Action[] = [];
  const events: GameEvent[][] = [];
  let state = start;
  for (let i = 0; i < max && state.status === "playing"; i++) {
    const moves = allMoves(state, reg, rng.int(10) === 0);
    if (moves.length === 0) throw new Error(`stuck: no legal moves at move ${i}`);
    // The host times reactions out only now and then, so players usually answer.
    const players = moves.filter((m) => m.type !== "closeReaction");
    const pool = players.length > 0 && rng.int(5) > 0 ? players : moves;
    const action = pool[rng.int(pool.length)] as Action;
    const r = applyAction(state, action, reg);
    if (!r.ok)
      throw new Error(
        `legal move rejected: ${JSON.stringify(action)} ${r.error.code} ${r.error.message}`,
      );
    state = r.state;
    states.push(state);
    log.push(action);
    events.push([...r.events]);
  }
  return { states, log, events };
}
