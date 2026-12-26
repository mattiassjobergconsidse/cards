/**
 * The 31 table as the UI needs it (PLAN.md Phase 14e), computed from the
 * player's own view and legal actions only, like the other games' models:
 * every button maps to a listed action, so the rules stay in the engine.
 */
import { asFace, type Card, type NaturalFace, type StandardFace } from "@cards/cardlib";
import type { ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";
import { trettioettHandValue } from "@cards/games";

export const handZone = (p: PlayerId): string => `hand:${p}`;

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  readonly count: number;
  /** Points ("lives") left. */
  readonly score: number;
  readonly turn: boolean;
  readonly dealer: boolean;
  readonly out: boolean;
  /** No points left but still playing: out at the next loss. */
  readonly brink: boolean;
  readonly knocked: boolean;
}

export interface DealSummary {
  readonly round: number;
  readonly reason: "knock" | "stockOut" | "made31" | "dealt31";
  readonly thirtyOne: readonly PlayerId[];
  readonly knocker: PlayerId | null;
  readonly players: readonly {
    readonly id: PlayerId;
    readonly cards: readonly StandardFace[];
    readonly value: number;
    /** Points lost (0 or more). */
    readonly lost: number;
  }[];
  readonly out: readonly PlayerId[];
  readonly replay: boolean;
}

export interface Table {
  readonly me: PlayerId | null;
  readonly round: number;
  readonly turn: PlayerId | null;
  readonly myTurn: boolean;
  readonly finished: boolean;
  readonly hand: readonly Card[];
  /** The value of my hand (best suit, three of a kind), or null with no hand. */
  readonly value: number | null;
  readonly seats: readonly Seat[];
  readonly top: StandardFace | null;
  readonly discard: number;
  readonly stock: number;
  readonly knocker: PlayerId | null;
  /** Last turns still to come after a knock or an empty stock, or null. */
  readonly final: readonly PlayerId[] | null;
  readonly lives: number;
  readonly pot: number;
  readonly triple: number;
  readonly can: {
    readonly drawStock: boolean;
    readonly drawDiscard: boolean;
    readonly knock: boolean;
    /** Cards I may throw now (empty unless it's my turn to throw). */
    readonly discard: readonly CardId[];
    readonly arrange: boolean;
  };
  readonly lastDeal: DealSummary | null;
}

const step = (actions: readonly ActionDescriptor[], name: string) =>
  actions.find((d) => d.type === "step" && d.name === name) as
    | (ActionDescriptor & { type: "step"; payloads?: readonly Json[] })
    | undefined;

const isObj = (x: Json | undefined): x is Record<string, Json> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const ids = (x: Json | undefined): PlayerId[] =>
  Array.isArray(x) ? x.filter((p): p is string => typeof p === "string") : [];

const REASONS = ["knock", "stockOut", "made31", "dealt31"] as const;

export function lastDealOf(view: PlayerView): DealSummary | null {
  const last = (view.extras as Record<string, Json>)["lastDeal"];
  if (!isObj(last) || typeof last["round"] !== "number") return null;
  const hands = isObj(last["hands"]) ? last["hands"] : {};
  const values = isObj(last["values"]) ? last["values"] : {};
  const lost = isObj(last["lost"]) ? last["lost"] : {};
  const reason = REASONS.find((r) => r === last["reason"]) ?? "knock";
  return {
    round: last["round"],
    reason,
    thirtyOne: ids(last["thirtyOne"]),
    knocker: typeof last["knocker"] === "string" ? last["knocker"] : null,
    players: view.seatOrder
      .filter((id) => Array.isArray(hands[id]))
      .map((id) => ({
        id,
        cards: (hands[id] as Json[]).map((f) => asFace(f)),
        value: Number(values[id] ?? 0),
        lost: Math.abs(Number(lost[id] ?? 0)),
      })),
    out: ids(last["out"]),
    replay: last["replay"] === true,
  };
}

export function tableOf(
  view: PlayerView,
  me: PlayerId | null,
  actions: readonly ActionDescriptor[],
): Table {
  const extras = view.extras as Record<string, Json>;
  const finished = view.status === "finished";
  const turn = extras["phase"] === "play" && !finished ? view.turn : null;
  const brink = isObj(extras["brink"]) ? extras["brink"] : {};
  const knocker = typeof extras["knocker"] === "string" ? extras["knocker"] : null;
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
      brink: brink[id] === true,
      knocked: knocker === id && extras["phase"] === "play",
    };
  });
  const discard = view.zones["discard"];
  const topCard = discard?.cards.at(-1);
  const hand = (me ? (view.zones[handZone(me)]?.cards ?? []) : []).flatMap((c) =>
    c && c.face !== null ? [{ id: c.id, face: asFace(c.face) }] : [],
  );
  const triple = typeof extras["triple"] === "number" ? extras["triple"] : 30;
  const draw = (step(actions, "draw")?.payloads ?? []) as Json[];
  return {
    me,
    round: view.round,
    turn,
    myTurn: me !== null && turn === me,
    finished,
    hand,
    value:
      hand.length > 0
        ? trettioettHandValue(
            hand.map((c) => c.face as NaturalFace),
            triple,
          )
        : null,
    seats,
    top: topCard && topCard.face !== null ? asFace(topCard.face) : null,
    discard: discard?.count ?? 0,
    stock: view.zones["stock"]?.count ?? 0,
    knocker: extras["phase"] === "play" ? knocker : null,
    final: Array.isArray(extras["final"]) ? ids(extras["final"]) : null,
    lives: typeof extras["lives"] === "number" ? extras["lives"] : 3,
    pot: typeof extras["pot"] === "number" ? extras["pot"] : 0,
    triple,
    can: {
      drawStock: draw.includes("stock"),
      drawDiscard: draw.includes("discard"),
      knock: step(actions, "knock") !== undefined,
      discard: (step(actions, "discard")?.payloads ?? []) as CardId[],
      arrange: me !== null && actions.some((d) => d.type === "arrange"),
    },
    lastDeal: lastDealOf(view),
  };
}

/** A hand value as text: 30½ for the half. */
export const valueText = (v: number): string =>
  Number.isInteger(v) ? String(v) : `${Math.floor(v)}½`;

/** Hand order by suit, then high to low (ace high). */
export function sortedOrder(hand: readonly Card[]): CardId[] {
  const SUIT = { S: 0, H: 1, D: 2, C: 3 } as Record<string, number>;
  const key = (c: Card) => {
    const f = c.face as NaturalFace;
    return (SUIT[f.suit] ?? 0) * 20 - (f.rank === 1 ? 14 : f.rank);
  };
  return [...hand].sort((a, b) => key(a) - key(b)).map((c) => c.id);
}
