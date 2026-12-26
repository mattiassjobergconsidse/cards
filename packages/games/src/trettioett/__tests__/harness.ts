/**
 * 31 test harness: start games, stack hands by card code, act by name, and
 * play whole games with deterministic random players.
 */
import { asFace, cardName, parseCard, type StandardFace, sameFace } from "@cards/cardlib";
import {
  type Action,
  applyAction,
  buildRegistry,
  type CardId,
  createGame,
  type GameEvent,
  type GameState,
  gameOf,
  type Json,
  legalActions,
  type PlayerId,
  type ReadContext,
  readContext,
} from "@cards/engine";
import { TRETTIOETT, trettioett } from "..";

export const registry = buildRegistry([trettioett]);
export const NAMES = ["anna", "bo", "cia", "dan", "eva", "finn", "gun", "hans"];

/** A new game; anna deals, so bo plays first. */
export function newGame(
  players = 3,
  houseRules: Record<string, Json> = {},
  seed = "tt",
): GameState {
  return createGame(
    {
      game: TRETTIOETT,
      players: NAMES.slice(0, players).map((id) => ({ id, name: id })),
      dealer: "anna",
      options: { houseRules },
    },
    registry,
    seed,
  );
}

export const ctxOf = (state: GameState): ReadContext =>
  readContext(state, gameOf(registry, TRETTIOETT));

export function act(
  state: GameState,
  action: Action,
): { state: GameState; events: readonly GameEvent[] } {
  const r = applyAction(state, action, registry);
  if (!r.ok)
    throw new Error(`${JSON.stringify(action)} failed: ${r.error.code} ${r.error.message}`);
  return { state: r.state, events: r.events };
}

export function refused(state: GameState, action: Action): string {
  const r = applyAction(state, action, registry);
  if (r.ok) throw new Error(`${JSON.stringify(action)} was allowed`);
  return r.error.code;
}

export const code = (face: StandardFace): string =>
  cardName(face).replace("♠", "S").replace("♥", "H").replace("♦", "D").replace("♣", "C");

export const codesOf = (state: GameState, zone: string): string[] =>
  (state.zones[zone]?.cards ?? []).map((id) => code(asFace(state.cards[id]?.face)));

export const idOf = (state: GameState, zone: string, c: string): CardId => {
  const id = state.zones[zone]?.cards.find((x) =>
    sameFace(asFace(state.cards[x]?.face), parseCard(c)),
  );
  if (!id) throw new Error(`no ${c} in ${zone}`);
  return id;
};

/**
 * Stack the table in the play step: the listed hands get exactly these
 * cards, the discard pile `discard` (bottom first, top last) and the stock
 * `stock` (top first) then, unless `stock` is given, every other card.
 */
export function rig(
  state: GameState,
  hands: Record<PlayerId, string[]>,
  opts: {
    turn: PlayerId;
    discard?: string[];
    stock?: string[];
    knocker?: PlayerId | null;
    final?: PlayerId[] | null;
  },
): GameState {
  const s = JSON.parse(JSON.stringify(state)) as GameState;
  const free = new Set(Object.keys(s.cards));
  const take = (c: string): CardId => {
    const face = parseCard(c);
    const id = [...free].find((x) => sameFace(asFace(s.cards[x]?.face), face));
    if (!id) throw new Error(`no free ${c}`);
    free.delete(id);
    return id;
  };
  for (const z of Object.values(s.zones)) z.cards = [];
  for (const [p, codes] of Object.entries(hands))
    (s.zones[`hand:${p}`] as { cards: string[] }).cards = codes.map(take);
  (s.zones["discard"] as { cards: string[] }).cards = (opts.discard ?? ["2C"]).map(take);
  // Zone order: the last card is the top.
  const stock = opts.stock ? opts.stock.map(take) : [...free];
  (s.zones["stock"] as { cards: string[] }).cards = [...stock].reverse();
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  s.turn = opts.turn;
  if (s.step)
    s.step = {
      ...s.step,
      data: { ...s.step.data, phase: "draw", took: null, final: (opts.final ?? null) as Json },
    };
  s.data["knocker"] = opts.knocker ?? null;
  return s;
}

export const step = (player: PlayerId, name: string, payload: Json = null): Action => ({
  type: "step",
  player,
  name,
  payload,
});

/** One whole turn: draw from `from`, then throw away the card `discard`. */
export function turn(state: GameState, p: PlayerId, from: "stock" | "discard", discard: string) {
  const s = act(state, step(p, "draw", from)).state;
  return act(s, step(p, "discard", idOf(s, `hand:${p}`, discard)));
}

/** The names of the actions `p` has. */
export const actionNames = (state: GameState, p: PlayerId): string[] =>
  legalActions(state, p, registry).flatMap((a) => (a.type === "step" ? [a.name] : []));

/** Deterministic random players (a tiny LCG) play to the end; returns the final state. */
export function playOut(state: GameState, seed = 1, max = 50000): GameState {
  let s = state;
  let x = seed;
  const rand = (n: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
  for (let i = 0; i < max && s.status === "playing"; i++) {
    const who = s.turn as PlayerId;
    const options = legalActions(s, who, registry).flatMap((a) =>
      a.type === "step" ? (a.payloads ?? []).map((pl) => step(who, a.name, pl)) : [],
    );
    if (options.length === 0) throw new Error(`${who} can't act`);
    // Knock now and then, not at every chance.
    const knock = options.find((o) => o.type === "step" && o.name === "knock");
    const rest = options.filter((o) => o !== knock);
    const choice = knock && rand(8) === 0 ? knock : (rest[rand(rest.length)] as Action);
    s = act(s, choice).state;
  }
  return s;
}
