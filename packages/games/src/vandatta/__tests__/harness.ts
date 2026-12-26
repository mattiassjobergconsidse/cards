/**
 * Vändåtta test harness: start games, stack any zone by card code, act by
 * name, and play whole games with deterministic random players.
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
  type Json,
  legalActions,
  type PlayerId,
} from "@cards/engine";
import { type PlayPayload, VANDATTA, vandatta } from "..";

export const registry = buildRegistry([vandatta]);
export const NAMES = ["anna", "bo", "cia", "dan", "eva", "fia", "gus", "hed"];

/** A new game; anna deals, so bo starts. */
export function newGame(
  players = 3,
  houseRules: Record<string, Json> = {},
  seed = "va",
): GameState {
  return createGame(
    {
      game: VANDATTA,
      players: NAMES.slice(0, players).map((id) => ({ id, name: id })),
      dealer: "anna",
      options: { houseRules },
    },
    registry,
    seed,
  );
}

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

export const step = (player: PlayerId, name: string, payload: Json = null): Action => ({
  type: "step",
  player,
  name,
  payload,
});

/** A compact code for a face ("7H", "10S"). */
export const code = (face: StandardFace): string =>
  "joker" in face
    ? `JK${face.joker}`
    : cardName(face).replace("♠", "S").replace("♥", "H").replace("♦", "D").replace("♣", "C");

export const codesOf = (state: GameState, zone: string): string[] =>
  (state.zones[zone]?.cards ?? []).map((id) => code(asFace(state.cards[id]?.face)));

export const idsIn = (state: GameState, zone: string, codes: readonly string[]): CardId[] =>
  codes.map((c) => {
    const id = state.zones[zone]?.cards.find((x) =>
      sameFace(asFace(state.cards[x]?.face), parseCard(c)),
    );
    if (!id) throw new Error(`no ${c} in ${zone}`);
    return id;
  });

export const names = (state: GameState, player: PlayerId): string[] =>
  legalActions(state, player, registry).flatMap((a) => (a.type === "step" ? [a.name] : []));

/**
 * Stack the table: give the listed zones exactly these cards (by code, bottom
 * first, so the last is the top); `stock` lists its top cards (first = top);
 * the rest of the deck goes under them, or beyond `stockSize` under the
 * discard pile (or into the zone `rest`). Zones not listed are emptied.
 */
export function rig(
  state: GameState,
  zones: Record<string, string[] | number>,
  opts: { stock?: string[]; stockSize?: number; turn?: PlayerId; rest?: string } = {},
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
  // Named cards first; then zones asking for "any n cards" get the lowest free ones.
  for (const [zone, codes] of Object.entries(zones)) {
    const z = s.zones[zone];
    if (!z) throw new Error(`no zone ${zone}`);
    if (Array.isArray(codes)) z.cards = codes.map(take);
  }
  const top = (opts.stock ?? []).map(take);
  for (const [zone, n] of Object.entries(zones)) {
    if (Array.isArray(n)) continue;
    const ids = [...free].sort().slice(0, n);
    for (const id of ids) free.delete(id);
    (s.zones[zone] as { cards: string[] }).cards = ids;
  }
  let others = [...free].sort();
  if (opts.stockSize !== undefined) {
    const keep = Math.max(0, opts.stockSize - top.length);
    const restZone = s.zones[opts.rest ?? "discard"] as { cards: string[] };
    restZone.cards.unshift(...others.slice(keep));
    others = others.slice(0, keep);
  }
  (s.zones["stock"] as { cards: string[] }).cards = [...others, ...[...top].reverse()];
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  if (opts.turn) s.turn = opts.turn;
  return s;
}

/** Deterministic random players (a tiny LCG) play to the end; returns the final state. */
export function playOut(state: GameState, seed = 1, max = 50000): GameState {
  let s = state;
  let x = seed;
  const rand = (n: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
  for (let i = 0; i < max && s.status === "playing"; i++) {
    const who = s.turn; // Vändåtta has only turns: the player in turn acts.
    if (!who) throw new Error("nobody can act");
    const options = legalActions(s, who, registry).flatMap((a) =>
      a.type === "step" ? (a.payloads ?? [null]).map((pl) => step(who, a.name, pl)) : [],
    );
    // Prefer playing over drawing, so deals end.
    const plays = options.filter((o) => o.type === "step" && o.name === "play");
    const pool = plays.length > 0 && rand(10) > 0 ? plays : options;
    s = act(s, pool[rand(pool.length)] as Action).state;
  }
  return s;
}

/** The listed plays of `p`, as payloads. */
export const plays = (state: GameState, p: PlayerId): PlayPayload[] =>
  legalActions(state, p, registry).flatMap((a) =>
    a.type === "step" && a.name === "play" ? ((a.payloads ?? []) as unknown as PlayPayload[]) : [],
  );

/** The listed plays of `p` as card codes ("5H+5S", "8D>H" for an 8 naming hearts, "+!" with a call). */
export const playCodes = (state: GameState, p: PlayerId): string[] =>
  plays(state, p).map(
    (o) =>
      o.cards.map((id) => code(asFace(state.cards[id]?.face))).join("+") +
      (o.suit ? `>${o.suit}` : "") +
      (o.call ? "!" : ""),
  );

/** A play by card codes in order; `suit` for an 8, `call` to say lappen. */
export const playStep = (
  state: GameState,
  p: PlayerId,
  codes: readonly string[],
  opts: { suit?: string; call?: boolean } = {},
): Action =>
  step(p, "play", {
    cards: idsIn(state, `hand:${p}`, codes),
    suit: opts.suit ?? null,
    call: opts.call ?? false,
  } as unknown as Json);
