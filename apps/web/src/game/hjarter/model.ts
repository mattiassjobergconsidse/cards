/**
 * The Hjärter table as the UI needs it (PLAN.md Phase 14c), computed from the
 * player's own view and legal actions only: every button maps to a listed
 * action or the step's commit, so the rules stay in the engine.
 */
import { asFace, type Card, type NaturalFace, type Suit } from "@cards/cardlib";
import type { ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";

export const handZone = (p: PlayerId): string => `hand:${p}`;
export type PassDirection = "left" | "right" | "across" | "hold";

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  readonly count: number;
  readonly score: number;
  /** Points taken in this deal so far. */
  readonly taken: number;
  readonly turn: boolean;
  readonly dealer: boolean;
}

export interface TrickPlay {
  readonly player: PlayerId;
  readonly cards: readonly NaturalFace[];
}

export interface DealSummary {
  readonly round: number;
  readonly taken: Readonly<Record<PlayerId, number>>;
  readonly points: Readonly<Record<PlayerId, number>>;
  readonly moon: PlayerId | null;
}

export interface Table {
  readonly me: PlayerId | null;
  readonly round: number;
  readonly limit: number;
  readonly phase: "pass" | "play" | null;
  readonly pass: PassDirection;
  /** Who this player passes to (null when nobody passes). */
  readonly passTo: PlayerId | null;
  readonly turn: PlayerId | null;
  readonly myTurn: boolean;
  readonly finished: boolean;
  readonly hand: readonly Card[];
  readonly seats: readonly Seat[];
  readonly trickNo: number;
  readonly trick: readonly TrickPlay[];
  readonly broken: boolean;
  readonly lastTrick: {
    readonly winner: PlayerId;
    readonly points: number;
    readonly trick: number;
    readonly plays: readonly TrickPlay[];
  } | null;
  readonly lastDeal: DealSummary | null;
  readonly can: {
    /** Passing: a commit is expected from this player now. */
    readonly pass: boolean;
    /** Every legal play: sorted card-ID lists. */
    readonly plays: readonly (readonly CardId[])[];
    readonly arrange: boolean;
  };
}

const isObj = (x: Json | undefined): x is Record<string, Json> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** The player `p` passes to: play goes left (the next seat). */
export function passTarget(
  seats: readonly PlayerId[],
  p: PlayerId,
  dir: PassDirection,
): PlayerId | null {
  if (dir === "hold") return null;
  const i = seats.indexOf(p);
  const step = dir === "left" ? 1 : dir === "right" ? -1 : 2;
  return seats[(i + step + seats.length) % seats.length] ?? null;
}

export function tableOf(
  view: PlayerView,
  me: PlayerId | null,
  actions: readonly ActionDescriptor[],
): Table {
  const x = view.extras as Record<string, Json>;
  const finished = view.status === "finished";
  const phase = x["phase"] === "pass" || x["phase"] === "play" ? x["phase"] : null;
  const turn = phase === "play" && !finished ? view.turn : null;
  const points = isObj(x["points"]) ? x["points"] : {};
  const pass =
    (["left", "right", "across", "hold"] as const).find((d) => d === x["pass"]) ?? "hold";
  const seats: Seat[] = view.seatOrder.map((id) => ({
    id,
    name: view.players[id]?.name ?? id,
    count: view.zones[handZone(id)]?.count ?? 0,
    score: view.players[id]?.score ?? 0,
    taken: Number(points[id] ?? 0),
    turn: turn === id,
    dealer: view.dealer === id,
  }));
  const trick = (Array.isArray(x["plays"]) ? x["plays"] : []).flatMap((p) =>
    isObj(p) && typeof p["player"] === "string" && Array.isArray(p["cards"])
      ? [{ player: p["player"], cards: p["cards"].map((f) => asFace(f) as NaturalFace) }]
      : [],
  );
  const last = x["lastTrick"];
  const deal = x["lastDeal"];
  const play = actions.find((d) => d.type === "step" && d.name === "play") as
    | (ActionDescriptor & { type: "step"; payloads?: readonly Json[] })
    | undefined;
  return {
    me,
    round: view.round,
    limit: typeof x["limit"] === "number" ? x["limit"] : 100,
    phase,
    pass,
    passTo: me ? passTarget(view.seatOrder, me, pass) : null,
    turn,
    myTurn: me !== null && turn === me,
    finished,
    hand: (me ? (view.zones[handZone(me)]?.cards ?? []) : []).flatMap((c) =>
      c && c.face !== null ? [{ id: c.id, face: asFace(c.face) }] : [],
    ),
    seats,
    trickNo: typeof x["trickNo"] === "number" ? x["trickNo"] : 0,
    trick,
    broken: x["broken"] === true,
    lastTrick:
      isObj(last) && typeof last["winner"] === "string"
        ? {
            winner: last["winner"],
            points: Number(last["points"] ?? 0),
            trick: Number(last["trick"] ?? 0),
            plays: (Array.isArray(last["plays"]) ? last["plays"] : []).flatMap((p) =>
              isObj(p) && typeof p["player"] === "string" && Array.isArray(p["cards"])
                ? [{ player: p["player"], cards: p["cards"].map((f) => asFace(f) as NaturalFace) }]
                : [],
            ),
          }
        : null,
    lastDeal:
      isObj(deal) && typeof deal["round"] === "number"
        ? {
            round: deal["round"],
            taken: (isObj(deal["taken"]) ? deal["taken"] : {}) as Record<string, number>,
            points: (isObj(deal["points"]) ? deal["points"] : {}) as Record<string, number>,
            moon: typeof deal["moon"] === "string" ? deal["moon"] : null,
          }
        : null,
    can: {
      pass: actions.some((d) => d.type === "commit"),
      plays: (play?.payloads ?? []) as unknown as CardId[][],
      arrange: me !== null && actions.some((d) => d.type === "arrange"),
    },
  };
}

/** The listed play that is exactly the chosen cards, if any. */
export function playFor(table: Table, chosen: ReadonlySet<CardId>): readonly CardId[] | null {
  if (chosen.size === 0) return null;
  return (
    table.can.plays.find((p) => p.length === chosen.size && p.every((id) => chosen.has(id))) ?? null
  );
}

/** How many cards this player plays to the current trick (two for an extra card in trick 1). */
export const cardsToPlay = (table: Table): number => table.can.plays[0]?.length ?? 1;

/** Cards that are part of some legal play now (the rest are dimmed). */
export function playable(table: Table): ReadonlySet<CardId> {
  return new Set(table.can.plays.flat());
}

/** The suit led to the current trick, if any. */
export const ledSuit = (table: Table): Suit | null => table.trick[0]?.cards[0]?.suit ?? null;

/** The hand by suit (clubs, diamonds, spades, hearts), low to high. */
export function sortedOrder(hand: readonly Card[]): CardId[] {
  const order: Record<Suit, number> = { C: 0, D: 1, S: 2, H: 3 };
  const w = (c: Card) => {
    const f = c.face as NaturalFace;
    return order[f.suit] * 100 + (f.rank === 1 ? 14 : f.rank);
  };
  return [...hand].sort((a, b) => w(a) - w(b)).map((c) => c.id);
}
