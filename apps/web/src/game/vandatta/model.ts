/**
 * The Vändåtta table as the UI needs it (PLAN.md Phase 14b), computed from
 * the player's own view and legal actions only, like the other games'
 * models: every button maps to a listed action, so the rules stay in the
 * engine.
 */
import { asFace, type Card, isJoker, type StandardFace, type Suit } from "@cards/cardlib";
import type { ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";
import type { RoundSummary } from "../hollywood/model";

export const handZone = (p: PlayerId): string => `hand:${p}`;
export const SUITS: readonly Suit[] = ["S", "H", "D", "C"];

/** One legal play as the engine lists it. */
export interface Play {
  readonly cards: readonly CardId[];
  readonly suit: Suit | null;
  readonly call: boolean;
}

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  readonly count: number;
  readonly score: number;
  readonly turn: boolean;
  readonly dealer: boolean;
  /** Out of the game (100 points reached), or null. */
  readonly out: boolean;
  /** Said "lappen" and still holds one card. */
  readonly called: boolean;
  /** Forgot the call: may not go out on their next turn. */
  readonly noGoOut: boolean;
}

export interface Table {
  readonly me: PlayerId | null;
  readonly round: number;
  readonly deals: number | null;
  readonly limit: number;
  readonly turn: PlayerId | null;
  readonly myTurn: boolean;
  readonly finished: boolean;
  readonly hand: readonly Card[];
  readonly seats: readonly Seat[];
  readonly top: StandardFace | null;
  readonly discard: number;
  readonly stock: number;
  /** The suit to follow (also after an 8 or a joker). */
  readonly suit: Suit | null;
  readonly topKind: "eight" | "ace" | "joker" | "ordinary" | null;
  readonly direction: 1 | -1;
  /** Cards drawn this turn (at most 3). */
  readonly draws: number;
  readonly can: {
    readonly plays: readonly Play[];
    readonly draw: boolean;
    readonly pass: boolean;
    readonly arrange: boolean;
  };
  readonly lastDeal: RoundSummary | null;
}

const step = (actions: readonly ActionDescriptor[], name: string) =>
  actions.find((d) => d.type === "step" && d.name === name) as
    | (ActionDescriptor & { type: "step"; payloads?: readonly Json[] })
    | undefined;

const isObj = (x: Json | undefined): x is Record<string, Json> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

export function lastDealOf(view: PlayerView, scoring: Json): RoundSummary | null {
  const last = (view.extras as Record<string, Json>)["lastDeal"];
  if (!isObj(last) || typeof last["round"] !== "number") return null;
  const hands = isObj(last["hands"]) ? last["hands"] : {};
  const points = isObj(last["points"]) ? last["points"] : {};
  return {
    round: last["round"],
    wentOut: typeof last["wentOut"] === "string" ? last["wentOut"] : null,
    players: Object.keys(hands).map((id) => {
      const faces = (Array.isArray(hands[id]) ? hands[id] : []) as Json[];
      return {
        id,
        cards: faces.map((f) => {
          const face = asFace(f);
          return { face, penalty: penalty(face, scoring) };
        }),
        points: Number(points[id] ?? 0),
      };
    }),
  };
}

/** A card's penalty (R-VA-SCORE), for the round summary. */
export function penalty(face: StandardFace, scoring: Json): number {
  const pagat = scoring === "pagat";
  if (isJoker(face) || face.rank === 8) return pagat ? 10 : 25;
  if (face.rank === 1) return pagat ? 5 : 15;
  if (pagat) return 1;
  return face.rank >= 10 ? 10 : 5;
}

export function tableOf(
  view: PlayerView,
  me: PlayerId | null,
  actions: readonly ActionDescriptor[],
): Table {
  const extras = view.extras as Record<string, Json>;
  const finished = view.status === "finished";
  const turn = extras["phase"] === "play" && !finished ? view.turn : null;
  const called = isObj(extras["called"]) ? extras["called"] : {};
  const noGoOut = isObj(extras["noGoOut"]) ? extras["noGoOut"] : {};
  const seats: Seat[] = view.seatOrder.map((id) => {
    const p = view.players[id];
    return {
      id,
      name: p?.name ?? id,
      count: view.zones[handZone(id)]?.count ?? 0,
      score: p?.score ?? 0,
      turn: turn === id,
      dealer: view.dealer === id,
      out: (p?.eliminated ?? null) !== null,
      called: called[id] === true,
      noGoOut: noGoOut[id] === true,
    };
  });
  const discard = view.zones["discard"];
  const topCard = discard?.cards.at(-1);
  const hand = (me ? (view.zones[handZone(me)]?.cards ?? []) : []).flatMap((c) =>
    c && c.face !== null ? [{ id: c.id, face: asFace(c.face) }] : [],
  );
  const kind = extras["topKind"];
  return {
    me,
    round: view.round,
    deals: typeof extras["deals"] === "number" ? extras["deals"] : null,
    limit: typeof extras["limit"] === "number" ? extras["limit"] : 100,
    turn,
    myTurn: me !== null && turn === me,
    finished,
    hand,
    seats,
    top: topCard && topCard.face !== null ? asFace(topCard.face) : null,
    discard: discard?.count ?? 0,
    stock: view.zones["stock"]?.count ?? 0,
    suit: typeof extras["suit"] === "string" ? (extras["suit"] as Suit) : null,
    topKind:
      kind === "eight" || kind === "ace" || kind === "joker" || kind === "ordinary" ? kind : null,
    direction: extras["direction"] === -1 ? -1 : 1,
    draws: typeof extras["draws"] === "number" ? extras["draws"] : 0,
    can: {
      plays: (step(actions, "play")?.payloads ?? []) as unknown as Play[],
      draw: step(actions, "draw") !== undefined,
      pass: step(actions, "pass") !== undefined,
      arrange: me !== null && actions.some((d) => d.type === "arrange"),
    },
    lastDeal: lastDealOf(view, view.houseRules["scoring"] ?? "owner"),
  };
}

const sameSet = (a: readonly CardId[], b: readonly CardId[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * The listed plays for the cards chosen, in the order they were tapped: the
 * same cards, and where the order matters (the first must fit, the last sets
 * the suit) the tapped order when it is listed. An 8 gives one play per suit.
 * With `call`, the variant that says lappen (or varning) where one is due.
 */
export function playsFor(table: Table, chosen: readonly CardId[], call: boolean): readonly Play[] {
  if (chosen.length === 0) return [];
  const same = table.can.plays.filter((p) => sameSet(p.cards, chosen));
  if (same.length === 0) return [];
  // Prefer the call variant asked for, where both exist.
  const byCall = (ps: readonly Play[]) => {
    const wanted = ps.filter((p) => p.call === call);
    return wanted.length > 0 ? wanted : ps;
  };
  const pool = byCall(same);
  const exact = pool.filter((p) => p.cards.every((id, i) => chosen[i] === id));
  if (exact.length > 0) return exact;
  const last = chosen.at(-1);
  const endingSame = pool.filter((p) => p.cards.at(-1) === last);
  if (endingSame.length > 0) return endingSame;
  // One play per suit at most (8s), else the first listed order.
  const suits = new Set(pool.map((p) => p.suit));
  return suits.size > 1 ? pool : pool.slice(0, 1);
}

/** Cards that are part of some legal play now (the rest are dimmed). */
export function playable(table: Table): ReadonlySet<CardId> {
  return new Set(table.can.plays.flatMap((p) => p.cards));
}

/** Does the play leave a number of cards that needs a call? */
export const callDue = (table: Table, play: Play): "lappen" | "varning" | null => {
  const twin = table.can.plays.some(
    (p) => p.call && sameSet(p.cards, play.cards) && p.suit === play.suit,
  );
  if (!twin) return null;
  return table.hand.length - play.cards.length === 1 ? "lappen" : "varning";
};

/** The hand sorted by suit, then rank (eights and jokers last). */
export function sortedOrder(hand: readonly Card[]): CardId[] {
  const weight = (c: Card) => {
    if (isJoker(c.face)) return 900;
    if (c.face.rank === 8) return 800 + SUITS.indexOf(c.face.suit);
    return SUITS.indexOf(c.face.suit) * 100 + (c.face.rank === 1 ? 14 : c.face.rank);
  };
  return [...hand].sort((a, b) => weight(a) - weight(b)).map((c) => c.id);
}
