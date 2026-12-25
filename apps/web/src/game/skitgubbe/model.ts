/**
 * The Skitgubbe table as the UI needs it (PLAN.md Phase 14), computed from the
 * player's own view and legal actions only, like Hollywood's `model.ts`: every
 * button maps to a listed action, so the rules stay in the engine.
 */
import { asFace, type Card, type Rank, type StandardFace, sortCards } from "@cards/cardlib";
import type { ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";

export const STOCK = "stock";
export const PILE = "pile";
export const BURNED = "burned";
export const handZone = (p: PlayerId): string => `hand:${p}`;
export const upZone = (p: PlayerId): string => `up:${p}`;
export const downZone = (p: PlayerId): string => `down:${p}`;

export type Source = "hand" | "up" | "down" | "none";

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  readonly hand: number;
  /** Face-up table cards. */
  readonly up: readonly Card[];
  /** How many face-down table cards (nobody sees them; their ids come with `can.blind`). */
  readonly down: number;
  readonly turn: boolean;
  readonly dealer: boolean;
  /** Finishing place (1 = out first), or null while playing. */
  readonly place: number | null;
  readonly source: Source;
}

export interface Table {
  readonly me: PlayerId | null;
  readonly phase: "swap" | "play" | null;
  readonly turn: PlayerId | null;
  readonly myTurn: boolean;
  readonly finished: boolean;
  /** The last player left holding cards, once the game is over. */
  readonly skitgubbe: PlayerId | null;
  readonly hand: readonly Card[];
  readonly seats: readonly Seat[];
  /** The pile bottom to top; faces are null where the house rule hides them. */
  readonly pile: readonly (StandardFace | null)[];
  readonly stock: number;
  readonly burned: number;
  /** The rank a play must reach (ace = 14), or 0 when anything goes; null outside play. */
  readonly mustBeat: number | null;
  /** After a burn (or a 2 with `twoPlayAgain`) the same player plays again. */
  readonly again: boolean;
  readonly can: {
    /** [hand card, face-up card] pairs that may be swapped before the start. */
    readonly swap: readonly (readonly [CardId, CardId])[];
    readonly ready: boolean;
    /** Every legal play: the exact card sets the engine lists. */
    readonly plays: readonly (readonly CardId[])[];
    /** Face-down cards that may be played blind. */
    readonly blind: readonly CardId[];
    readonly chance: boolean;
    readonly pickUp: boolean;
    readonly arrange: boolean;
  };
}

const step = (actions: readonly ActionDescriptor[], name: string) =>
  actions.find((d) => d.type === "step" && d.name === name) as
    | (ActionDescriptor & { type: "step"; payloads?: readonly Json[] })
    | undefined;

const cardsOf = (view: PlayerView, zone: string): Card[] =>
  (view.zones[zone]?.cards ?? []).flatMap((c) =>
    c && c.face !== null ? [{ id: c.id, face: asFace(c.face) }] : [],
  );

const countOf = (view: PlayerView, zone: string): number => view.zones[zone]?.count ?? 0;

export function tableOf(
  view: PlayerView,
  me: PlayerId | null,
  actions: readonly ActionDescriptor[],
): Table {
  const extras = view.extras as Record<string, Json>;
  const phase = extras["phase"] === "swap" || extras["phase"] === "play" ? extras["phase"] : null;
  const finished = view.status === "finished";
  const turn = phase === "play" && !finished ? view.turn : null;
  const sources = (extras["sources"] ?? {}) as Record<string, Source>;
  const seats: Seat[] = view.seatOrder.map((id) => ({
    id,
    name: view.players[id]?.name ?? id,
    hand: countOf(view, handZone(id)),
    up: cardsOf(view, upZone(id)),
    down: countOf(view, downZone(id)),
    turn: turn === id,
    dealer: view.dealer === id,
    place: view.players[id]?.finished ?? null,
    source: sources[id] ?? "none",
  }));
  const pile = (view.zones[PILE]?.cards ?? []).map((c) =>
    c && c.face !== null ? asFace(c.face) : null,
  );
  const swap = step(actions, "swap");
  const play = step(actions, "play");
  const blind = step(actions, "playBlind");
  const mustBeat = typeof extras["mustBeat"] === "number" ? extras["mustBeat"] : null;
  return {
    me,
    phase,
    turn,
    myTurn: me !== null && turn === me,
    finished,
    skitgubbe: typeof extras["skitgubbe"] === "string" ? extras["skitgubbe"] : null,
    hand: me ? cardsOf(view, handZone(me)) : [],
    seats,
    pile,
    stock: countOf(view, STOCK),
    burned: countOf(view, BURNED),
    mustBeat,
    again: extras["again"] === true,
    can: {
      swap: (swap?.payloads ?? []) as unknown as (readonly [CardId, CardId])[],
      ready: step(actions, "ready") !== undefined,
      plays: (play?.payloads ?? []) as unknown as CardId[][],
      blind: (blind?.payloads ?? []) as unknown as CardId[],
      chance: step(actions, "chance") !== undefined,
      pickUp: step(actions, "pickUp") !== undefined,
      arrange: me !== null && actions.some((d) => d.type === "arrange"),
    },
  };
}

const sameSet = (a: readonly CardId[], b: ReadonlySet<CardId>) =>
  a.length === b.size && a.every((id) => b.has(id));

/** The listed play that is exactly these cards, if any. */
export function playFor(table: Table, selected: ReadonlySet<CardId>): readonly CardId[] | null {
  if (selected.size === 0) return null;
  return table.can.plays.find((p) => sameSet(p, selected)) ?? null;
}

/** Cards that are part of some legal play now (the rest are dimmed). */
export function playable(table: Table): ReadonlySet<CardId> {
  return new Set(table.can.plays.flat());
}

const rankOfCard = (table: Table, id: CardId): Rank | null => {
  const mine = table.me ? table.seats.find((s) => s.id === table.me) : undefined;
  const card = table.hand.find((c) => c.id === id) ?? mine?.up.find((c) => c.id === id);
  return card && "rank" in card.face ? card.face.rank : null;
};

/**
 * Tapping a card: it joins the selection if it has the same rank as the cards
 * already chosen (several of one rank go together), else it starts a new one.
 * Tapping a chosen card takes it out.
 */
export function toggleCard(
  table: Table,
  selected: ReadonlySet<CardId>,
  id: CardId,
): ReadonlySet<CardId> {
  if (selected.has(id)) return new Set([...selected].filter((x) => x !== id));
  const rank = rankOfCard(table, id);
  const same = [...selected].every((x) => rankOfCard(table, x) === rank);
  return new Set(same ? [...selected, id] : [id]);
}

/** In the swap phase: the listed swap for one hand card and one face-up card, if chosen. */
export function swapFor(
  table: Table,
  selected: ReadonlySet<CardId>,
): readonly [CardId, CardId] | null {
  if (selected.size !== 2) return null;
  return table.can.swap.find(([h, u]) => selected.has(h) && selected.has(u)) ?? null;
}

/** The hand sorted low to high as Skitgubbe counts (2 lowest, ace highest, 10s last). */
export function sortedOrder(hand: readonly Card[]): CardId[] {
  const weight = (c: Card) => {
    if (!("rank" in c.face)) return 99;
    const r = c.face.rank;
    return r === 10 ? 20 : r === 1 ? 14 : r;
  };
  return sortCards(hand, { by: "suit" })
    .sort((a, b) => weight(a) - weight(b))
    .map((c) => c.id);
}

/** The rank a value stands for (14 → ace), for "play at least …". */
export const rankOfValue = (value: number): Rank => (value === 14 ? 1 : value) as Rank;
