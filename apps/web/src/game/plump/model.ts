/**
 * The Plump table as the UI needs it (PLAN.md Phase 14d), computed from the
 * player's own view and legal actions only, like the other games' models:
 * every button maps to a listed action, so the rules stay in the engine.
 */
import { asFace, type Card, type NaturalFace, type StandardFace, type Suit } from "@cards/cardlib";
import type { ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";

export const handZone = (p: PlayerId): string => `hand:${p}`;

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  readonly count: number;
  readonly score: number;
  readonly turn: boolean;
  readonly dealer: boolean;
  /** The bid, once everyone may see it. */
  readonly bid: number | null;
  readonly tricks: number;
  readonly plumps: number;
  /** The faces of this player's cards that I can see (the forehead deal). */
  readonly shown: readonly StandardFace[];
}

export interface TrickCard {
  readonly player: PlayerId;
  readonly face: StandardFace;
}

export interface DealSummary {
  readonly round: number;
  readonly cards: number;
  readonly bids: Readonly<Record<PlayerId, number>>;
  readonly tricks: Readonly<Record<PlayerId, number>>;
  readonly points: Readonly<Record<PlayerId, number>>;
  readonly plumps: readonly PlayerId[];
}

export interface Table {
  readonly me: PlayerId | null;
  readonly round: number;
  readonly deals: number;
  readonly cards: number;
  /** Cards in each deal, in order. */
  readonly sizes: readonly number[];
  readonly phase: string | null;
  readonly turn: PlayerId | null;
  readonly myTurn: boolean;
  readonly finished: boolean;
  /** My cards I can see. */
  readonly hand: readonly Card[];
  /** My cards I can't see (forehead or blind deal). */
  readonly hidden: readonly CardId[];
  readonly seats: readonly Seat[];
  readonly trick: readonly TrickCard[];
  readonly lastTrick: { readonly winner: PlayerId; readonly plays: readonly TrickCard[] } | null;
  readonly oneCard: "owner" | "others" | "blind";
  /** The number the bidder on turn may not say, or null. */
  readonly forbidden: number | null;
  readonly can: {
    /** Bids I may make now (in turn, or as the dealer changing). */
    readonly bids: readonly number[];
    /** Bids I may commit now (everyone at once). */
    readonly commit: readonly number[];
    readonly plays: readonly CardId[];
    readonly arrange: boolean;
  };
  readonly lastDeal: DealSummary | null;
}

const isObj = (x: Json | undefined): x is Record<string, Json> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const numbers = (x: Json | undefined): Record<PlayerId, number> =>
  isObj(x)
    ? Object.fromEntries(
        Object.entries(x).filter((e): e is [string, number] => typeof e[1] === "number"),
      )
    : {};

const trickOf = (x: Json | undefined): TrickCard[] =>
  Array.isArray(x)
    ? x.flatMap((p) =>
        isObj(p) && typeof p["player"] === "string" && p["card"]
          ? [{ player: p["player"], face: asFace(p["card"]) }]
          : [],
      )
    : [];

export function lastDealOf(view: PlayerView): DealSummary | null {
  const last = (view.extras as Record<string, Json>)["lastDeal"];
  if (!isObj(last) || typeof last["round"] !== "number") return null;
  return {
    round: last["round"],
    cards: Number(last["cards"] ?? 0),
    bids: numbers(last["bids"]),
    tricks: numbers(last["tricks"]),
    points: numbers(last["points"]),
    plumps: Array.isArray(last["plumps"])
      ? last["plumps"].filter((p): p is string => typeof p === "string")
      : [],
  };
}

export function tableOf(
  view: PlayerView,
  me: PlayerId | null,
  actions: readonly ActionDescriptor[],
): Table {
  const extras = view.extras as Record<string, Json>;
  const finished = view.status === "finished";
  const phase = typeof extras["phase"] === "string" ? extras["phase"] : null;
  const turn = !finished && phase !== "bidAll" ? view.turn : null;
  const bids = numbers(extras["bids"]);
  const tricks = numbers(extras["tricks"]);
  const plumps = numbers(extras["plumps"]);
  const cardsOf = (p: PlayerId) => view.zones[handZone(p)]?.cards ?? [];
  const seats: Seat[] = view.seatOrder.map((id) => {
    const p = view.players[id];
    return {
      id,
      name: p?.name ?? id,
      count: view.zones[handZone(id)]?.count ?? 0,
      score: p?.score ?? 0,
      turn: turn === id,
      dealer: view.dealer === id,
      bid: bids[id] ?? null,
      tricks: tricks[id] ?? 0,
      plumps: plumps[id] ?? 0,
      shown:
        id === me ? [] : cardsOf(id).flatMap((c) => (c && c.face !== null ? [asFace(c.face)] : [])),
    };
  });
  const mine = me ? cardsOf(me) : [];
  const hand = mine.flatMap((c) =>
    c && c.face !== null ? [{ id: c.id, face: asFace(c.face) }] : [],
  );
  const step = (name: string) =>
    actions.find((d) => d.type === "step" && d.name === name) as
      | (ActionDescriptor & { type: "step"; payloads?: readonly Json[] })
      | undefined;
  const commit = actions.find((d) => d.type === "commit") as
    | (ActionDescriptor & { type: "commit"; payloads?: readonly Json[] })
    | undefined;
  const plays = (step("play")?.payloads ?? []) as CardId[];
  // My cards with no face: their IDs come from the play options (or the count only).
  const hidden = me && hand.length === 0 && mine.length > 0 ? plays : [];
  const one = extras["oneCard"];
  const last = extras["lastTrick"];
  return {
    me,
    round: view.round,
    deals: Number(extras["deals"] ?? 0),
    cards: Number(extras["cards"] ?? 0),
    sizes: Array.isArray(extras["sizes"])
      ? extras["sizes"].filter((n): n is number => typeof n === "number")
      : [],
    phase,
    turn,
    myTurn: me !== null && turn === me,
    finished,
    hand,
    hidden,
    seats,
    trick: trickOf(extras["plays"]),
    lastTrick:
      isObj(last) && typeof last["winner"] === "string"
        ? { winner: last["winner"], plays: trickOf(last["plays"]) }
        : null,
    oneCard: one === "others" || one === "blind" ? one : "owner",
    forbidden: typeof extras["forbidden"] === "number" ? extras["forbidden"] : null,
    can: {
      bids: (step("bid")?.payloads ?? []) as number[],
      commit: (commit?.payloads ?? []) as number[],
      plays,
      arrange: me !== null && actions.some((d) => d.type === "arrange"),
    },
    lastDeal: lastDealOf(view),
  };
}

/** The suit led in the trick so far, or null. */
export const ledSuit = (table: Table): Suit | null =>
  (table.trick[0]?.face as NaturalFace | undefined)?.suit ?? null;

/** Hand order by suit, then high to low (ace high). */
export function sortedOrder(hand: readonly Card[]): CardId[] {
  const SUIT = { S: 0, H: 1, D: 2, C: 3 } as Record<string, number>;
  const key = (c: Card) => {
    const f = c.face as NaturalFace;
    return (SUIT[f.suit] ?? 0) * 20 - (f.rank === 1 ? 14 : f.rank);
  };
  return [...hand].sort((a, b) => key(a) - key(b)).map((c) => c.id);
}
