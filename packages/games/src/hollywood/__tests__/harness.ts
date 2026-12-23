/**
 * Hollywood test harness: start games, stack hands and piles by card code,
 * act by name, and play whole games with simple deterministic players.
 */
import {
  asFace,
  cardName,
  handValue,
  isJoker,
  parseCard,
  type StandardFace,
  sameFace,
} from "@cards/cardlib";
import {
  type Action,
  type ActionDescriptor,
  applyAction,
  buildRegistry,
  type CardId,
  createGame,
  type GameEvent,
  type GameSetup,
  type GameState,
  HOST,
  type Json,
  legalActions,
  type PlayerId,
  Rng,
  seedRng,
} from "@cards/engine";
import { HOLLYWOOD, hand, hollywood } from "..";
import { PENALTIES } from "../data/penalties";

export const registry = buildRegistry([hollywood]);
export const NAMES = ["anna", "bo", "cia", "dan", "eva", "fia"];

export const setupOf = (
  players = 4,
  houseRules: Record<string, Json> = {},
  dealer = "anna",
): GameSetup => ({
  game: HOLLYWOOD,
  players: NAMES.slice(0, players).map((id) => ({ id, name: id })),
  dealer,
  options: { houseRules },
});

export function newGame(
  players = 4,
  seed = "hw",
  houseRules: Record<string, Json> = {},
  dealer = "anna",
): GameState {
  return createGame(setupOf(players, houseRules, dealer), registry, seed);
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

export const step = (player: PlayerId, name: string, payload: Json = null): Action => ({
  type: "step",
  player,
  name,
  payload,
});

export const codesOf = (state: GameState, zone: string): string[] =>
  (state.zones[zone]?.cards ?? []).map((id) => code(asFace(state.cards[id]?.face)));

/** A compact code for a face ("7H", "10S", "JK1"). */
export function code(face: StandardFace): string {
  if (isJoker(face)) return `JK${face.joker}`;
  return cardName(face).replace("♠", "S").replace("♥", "H").replace("♦", "D").replace("♣", "C");
}

/** The ID of a card with this code in `zone` (first match), or throws. */
export function idIn(state: GameState, zone: string, c: string): CardId {
  return idsIn(state, zone, [c])[0] as CardId;
}

/** Distinct IDs for these codes in `zone` (duplicates get different cards). */
export function idsIn(state: GameState, zone: string, codes: readonly string[]): CardId[] {
  const used = new Set<CardId>();
  return codes.map((c) => {
    const face = /^JK/.test(c) ? null : parseCard(c);
    const fits = (x: CardId) => {
      const f = asFace(state.cards[x]?.face);
      return face === null ? isJoker(f) : sameFace(f, face);
    };
    const id = state.zones[zone]?.cards.find((x) => !used.has(x) && fits(x));
    if (!id) throw new Error(`${c} not in ${zone}`);
    used.add(id);
    return id;
  });
}

/** A `meld` payload from card codes in the player's hand, one list per meld. */
export function meldOf(state: GameState, p: PlayerId, melds: readonly (readonly string[])[]): Json {
  const all = idsIn(state, hand(p), melds.flat());
  let i = 0;
  return { melds: melds.map((m) => ({ cards: m.map(() => all[i++] as string) })) };
}

/** The hint of one of the player's step actions (e.g. a `meld` solution). */
export function hintOf(state: GameState, p: PlayerId, name: string): Json | undefined {
  const a = legalActions(state, p, registry).find((x) => x.type === "step" && x.name === name);
  return a && a.type === "step" ? a.hint : undefined;
}

/** Names of the player's legal step actions. */
export const stepNames = (state: GameState, p: PlayerId): string[] =>
  legalActions(state, p, registry).flatMap((a) => (a.type === "step" ? [a.name] : []));

/** The payloads listed for one of the player's step actions. */
export function payloadsOf(state: GameState, p: PlayerId, name: string): readonly Json[] {
  const a = legalActions(state, p, registry).find((x) => x.type === "step" && x.name === name);
  return a && a.type === "step" ? (a.payloads ?? []) : [];
}

/** Expect an action to be refused with this error code. */
export function refused(state: GameState, action: Action): string {
  const r = applyAction(state, action, registry);
  if (r.ok) throw new Error(`${JSON.stringify(action)} was accepted`);
  return r.error.code;
}

/**
 * Stack the table: give zones exactly these cards (by code), taking them from
 * wherever they are. Hands not listed get 10 other cards; everything else goes
 * into the stock, whose top cards `stock` lists (first = top). "JK" is any joker.
 */
export function rig(
  state: GameState,
  layout: {
    hands?: Record<PlayerId, string[]>;
    discard?: string[];
    stock?: string[];
    round?: number;
    /** Only this many cards in the stock; the rest go to `rest` (a zone, default the bottom of the discard). */
    stockSize?: number;
    rest?: string;
  },
): GameState {
  const s = JSON.parse(JSON.stringify(state)) as GameState;
  const free = new Set(Object.keys(s.cards));
  const take = (c: string): CardId => {
    const face = c === "JK" ? null : parseCard(c);
    const id = [...free].find((x) => {
      const f = asFace(s.cards[x]?.face);
      return face === null || /^JK\d$/.test(c) ? isJoker(f) : sameFace(f, face);
    });
    if (!id) throw new Error(`no free ${c}`);
    free.delete(id);
    return id;
  };
  const assigned: Record<string, CardId[]> = {};
  for (const [p, codes] of Object.entries(layout.hands ?? {})) assigned[hand(p)] = codes.map(take);
  // The discard pile gets the listed cards, or else one ordinary card.
  if (layout.discard) assigned["discard"] = layout.discard.map(take);
  else {
    const one = [...free].sort().find((x) => !isJoker(asFace(s.cards[x]?.face))) as CardId;
    free.delete(one);
    assigned["discard"] = [one];
  }
  const stockTop = (layout.stock ?? []).map(take);
  // Hands not listed get 10 cards from what's left (lowest IDs first, no jokers).
  for (const p of s.seatOrder) {
    if (assigned[hand(p)]) continue;
    const ids = [...free].filter((x) => !isJoker(asFace(s.cards[x]?.face))).slice(0, 10);
    for (const id of ids) free.delete(id);
    assigned[hand(p)] = ids;
  }
  for (const z of Object.values(s.zones)) z.cards = [];
  for (const [zone, ids] of Object.entries(assigned)) {
    const z = s.zones[zone];
    if (!z) throw new Error(`no zone ${zone}`);
    z.cards = ids;
  }
  const stock = s.zones["stock"];
  if (!stock) throw new Error("no stock");
  // The stock's top is its last card: the others first, then the listed cards reversed.
  let others = [...free].sort();
  if (layout.stockSize !== undefined) {
    const keep = Math.max(0, layout.stockSize - stockTop.length);
    const extra = others.slice(keep);
    others = others.slice(0, keep);
    const rest = s.zones[layout.rest ?? "discard"];
    if (!rest) throw new Error(`no zone ${layout.rest}`);
    rest.cards = [...extra, ...rest.cards];
  }
  stock.cards = [...others, ...[...stockTop].reverse()];
  if (layout.round !== undefined) s.round = layout.round;
  s.where = {};
  for (const z of Object.values(s.zones)) for (const id of z.cards) s.where[id] = z.id;
  return s;
}

// ── Simple players ────────────────────────────────────────────────────────────

/** How many other cards in the hand this card could meld with (same rank, or same suit within 2). */
function usefulness(state: GameState, id: CardId, others: readonly CardId[]): number {
  const f = asFace(state.cards[id]?.face);
  if (isJoker(f)) return 99;
  let n = 0;
  for (const o of others) {
    if (o === id) continue;
    const g = asFace(state.cards[o]?.face);
    if (isJoker(g)) continue;
    if (g.rank === f.rank) n += 2;
    else if (g.suit === f.suit && Math.abs(g.rank - f.rank) <= 2) n += 1;
  }
  return n;
}

/**
 * A simple player: takes the discard if it pairs up with the hand, otherwise
 * draws (buying now and then), lays down as soon as it can, lays off what it
 * can, discards its least useful card (most expensive on ties). Good enough to
 * finish rounds; real bots come in Phase 5.
 */
function greedyChoice(
  state: GameState,
  player: PlayerId,
  d: ActionDescriptor[],
  rng: Rng,
  buyChance: number,
): Action | null {
  const handIds = state.zones[hand(player)]?.cards ?? [];
  const top = state.zones["discard"]?.cards.at(-1);
  const hasMelded = state.players[player]?.data["melded"] === true;
  const wants =
    top !== undefined && !hasMelded && handIds.length < 14 && usefulness(state, top, handIds) >= 2;
  const prompt = d.find((x) => x.type === "react");
  if (prompt && prompt.type === "react")
    return {
      type: "react",
      player,
      reaction: prompt.reaction,
      answer: wants && rng.int(100) < buyChance ? "buy" : "pass",
    };
  const by = (name: string) => d.find((x) => x.type === "step" && x.name === name);
  const meld = by("meld");
  if (meld && meld.type === "step" && meld.hint) return step(player, "meld", meld.hint);
  const layOff = by("layOff");
  if (layOff && layOff.type === "step" && layOff.payloads?.length)
    return step(player, "layOff", layOff.payloads[0] as Json);
  if (by("takeDiscard") && wants) return step(player, "takeDiscard");
  const draw = by("drawStock") ?? by("takeDiscard");
  if (draw && draw.type === "step") return step(player, draw.name, null);
  const discard = by("discard");
  if (discard && discard.type === "step" && discard.payloads) {
    const ids = discard.payloads as CardId[];
    const value = (id: CardId) => handValue([{ face: asFace(state.cards[id]?.face) }], PENALTIES);
    const score = (id: CardId) => usefulness(state, id, handIds) * 100 - value(id);
    const worst = [...ids].sort((a, b) => score(a) - score(b) || (a < b ? -1 : 1))[0] as CardId;
    return step(player, "discard", worst);
  }
  if (by("endTurn")) return step(player, "endTurn", null);
  return null;
}

export interface Played {
  readonly state: GameState;
  readonly log: Action[];
  readonly events: GameEvent[];
}

/**
 * Play until the game ends (or `maxMoves`). Players act greedily; the host
 * closes reactions now and then (a timeout). Throws if nobody can act.
 */
export function playGreedy(
  start: GameState,
  seed: string,
  maxMoves = 20000,
  buyChance = 50,
): Played {
  const rng = new Rng({ rng: seedRng(seed) });
  let state = start;
  const log: Action[] = [];
  const events: GameEvent[] = [];
  for (let n = 0; n < maxMoves && state.status === "playing"; n++) {
    let action: Action | null = null;
    if (state.reaction && rng.int(4) === 0)
      action = { type: "closeReaction", player: HOST, reaction: state.reaction.id };
    for (const p of state.seatOrder) {
      if (action) break;
      action = greedyChoice(state, p, legalActions(state, p, registry), rng, buyChance);
    }
    if (!action) throw new Error(`nobody can act (move ${n}, round ${state.round})`);
    const r = applyAction(state, action, registry);
    if (!r.ok)
      throw new Error(`rejected ${JSON.stringify(action)}: ${r.error.code} ${r.error.message}`);
    state = r.state;
    log.push(action);
    events.push(...r.events);
  }
  return { state, log, events };
}
