/**
 * The Byggkasino table as the UI needs it (PLAN.md Phase 14f), computed from
 * the player's own view and legal actions only, like the other games'
 * models: the player picks a hand card and table cards, and the buttons
 * offer exactly the listed moves that match, so the rules stay in the engine.
 */
import { asFace, type Card, type NaturalFace, type StandardFace } from "@cards/cardlib";
import type { ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";
import type { ByggkasinoBuild, ByggkasinoTake } from "@cards/games";

export const handZone = (p: PlayerId): string => `hand:${p}`;
export const pileZone = (p: PlayerId): string => `pile:${p}`;

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  readonly count: number;
  readonly score: number;
  readonly turn: boolean;
  readonly dealer: boolean;
  /** Cards in this player's pile. */
  readonly taken: number;
  readonly sweeps: number;
  /** The partner (4 players in partnerships), or null. */
  readonly partner: PlayerId | null;
}

export interface TableBuild {
  readonly id: string;
  readonly value: number;
  readonly owners: readonly PlayerId[];
  readonly cards: readonly StandardFace[];
}

export interface SideScore {
  readonly players: readonly PlayerId[];
  readonly cards: number;
  readonly spades: number;
  readonly aces: number;
  readonly bigCasino: boolean;
  readonly littleCasino: boolean;
  readonly sweeps: number;
  readonly last: boolean;
  readonly points: number;
}

export interface PackSummary {
  readonly round: number;
  readonly sides: readonly SideScore[];
}

export interface Table {
  readonly me: PlayerId | null;
  readonly round: number;
  readonly turn: PlayerId | null;
  readonly myTurn: boolean;
  readonly finished: boolean;
  readonly hand: readonly Card[];
  readonly seats: readonly Seat[];
  /** The loose table cards. */
  readonly loose: readonly Card[];
  readonly builds: readonly TableBuild[];
  readonly stock: number;
  readonly target: number | null;
  readonly partners: readonly (readonly PlayerId[])[] | null;
  readonly can: {
    readonly take: readonly ByggkasinoTake[];
    readonly build: readonly ByggkasinoBuild[];
    readonly lay: readonly CardId[];
    readonly arrange: boolean;
  };
  readonly lastPack: PackSummary | null;
}

const isObj = (x: Json | undefined): x is Record<string, Json> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

export function lastPackOf(view: PlayerView): PackSummary | null {
  const last = (view.extras as Record<string, Json>)["lastPack"];
  if (!isObj(last) || typeof last["round"] !== "number" || !Array.isArray(last["sides"]))
    return null;
  return { round: last["round"], sides: last["sides"] as unknown as SideScore[] };
}

export function tableOf(
  view: PlayerView,
  me: PlayerId | null,
  actions: readonly ActionDescriptor[],
): Table {
  const extras = view.extras as Record<string, Json>;
  const finished = view.status === "finished";
  const turn = extras["phase"] === "play" && !finished ? view.turn : null;
  const sweeps = isObj(extras["sweeps"]) ? extras["sweeps"] : {};
  const partners = Array.isArray(extras["partners"])
    ? (extras["partners"] as unknown as PlayerId[][])
    : null;
  const partnerOf = (p: PlayerId) =>
    partners?.find((s) => s.includes(p))?.find((q) => q !== p) ?? null;
  const seats: Seat[] = view.seatOrder.map((id) => {
    const p = view.players[id];
    return {
      id,
      name: p?.name ?? id,
      count: view.zones[handZone(id)]?.count ?? 0,
      score: p?.score ?? 0,
      turn: turn === id,
      dealer: view.dealer === id,
      taken: view.zones[pileZone(id)]?.count ?? 0,
      sweeps: Number(sweeps[id] ?? 0),
      partner: partnerOf(id),
    };
  });
  const cardsIn = (zone: string): Card[] =>
    (view.zones[zone]?.cards ?? []).flatMap((c) =>
      c && c.face !== null ? [{ id: c.id, face: asFace(c.face) }] : [],
    );
  const builds = (Array.isArray(extras["builds"]) ? extras["builds"] : []).flatMap((b) =>
    isObj(b) && typeof b["id"] === "string"
      ? [
          {
            id: b["id"],
            value: Number(b["value"] ?? 0),
            owners: (Array.isArray(b["owners"]) ? b["owners"] : []) as PlayerId[],
            cards: cardsIn(b["id"]).map((c) => c.face),
          },
        ]
      : [],
  );
  const step = (name: string) =>
    (
      actions.find((d) => d.type === "step" && d.name === name) as
        | (ActionDescriptor & { type: "step"; payloads?: readonly Json[] })
        | undefined
    )?.payloads ?? [];
  const target = extras["target"];
  return {
    me,
    round: view.round,
    turn,
    myTurn: me !== null && turn === me,
    finished,
    hand: me ? cardsIn(handZone(me)) : [],
    seats,
    loose: cardsIn("table"),
    builds,
    stock: view.zones["stock"]?.count ?? 0,
    target: typeof target === "number" ? target : null,
    partners,
    can: {
      take: step("take") as unknown as ByggkasinoTake[],
      build: step("build") as unknown as ByggkasinoBuild[],
      lay: step("lay") as CardId[],
      arrange: me !== null && actions.some((d) => d.type === "arrange"),
    },
    lastPack: lastPackOf(view),
  };
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** The take with hand card `card` of exactly the chosen table items, if listed. */
export function takeFor(
  table: Table,
  card: CardId | null,
  chosen: readonly string[],
): ByggkasinoTake | null {
  if (!card || chosen.length === 0) return null;
  return table.can.take.find((m) => m.card === card && same(m.items, chosen)) ?? null;
}

/** The builds with hand card `card` on exactly the chosen items (one value each). */
export function buildsFor(
  table: Table,
  card: CardId | null,
  chosen: readonly string[],
): ByggkasinoBuild[] {
  if (!card || chosen.length === 0) return [];
  const buildIds = new Set(table.builds.map((b) => b.id));
  const onto = chosen.filter((id) => buildIds.has(id));
  const loose = chosen.filter((id) => !buildIds.has(id));
  if (onto.length > 1) return [];
  return table.can.build.filter(
    (m) => m.card === card && (m.onto ?? null) === (onto[0] ?? null) && same(m.cards, loose),
  );
}

/** May `card` be laid out now (nothing chosen on the table)? */
export const mayLay = (table: Table, card: CardId | null, chosen: readonly string[]): boolean =>
  card !== null && chosen.length === 0 && table.can.lay.includes(card);

/** Table items that some listed move with `card` uses (the others are dimmed). */
export function usable(table: Table, card: CardId | null): ReadonlySet<string> {
  if (!card) return new Set();
  return new Set([
    ...table.can.take.filter((m) => m.card === card).flatMap((m) => m.items),
    ...table.can.build
      .filter((m) => m.card === card)
      .flatMap((m) => [...m.cards, ...(m.onto ? [m.onto] : [])]),
  ]);
}

/** Hand cards that can be played at all (all of them, unless your own build ties you). */
export function playable(table: Table): ReadonlySet<CardId> {
  return new Set([
    ...table.can.take.map((m) => m.card),
    ...table.can.build.map((m) => m.card),
    ...table.can.lay,
  ]);
}

/** Hand order by value (aces low), then suit. */
export function sortedOrder(hand: readonly Card[]): CardId[] {
  const SUIT = { S: 0, H: 1, D: 2, C: 3 } as Record<string, number>;
  const key = (c: Card) => {
    const f = c.face as NaturalFace;
    return f.rank * 4 + (SUIT[f.suit] ?? 0);
  };
  return [...hand].sort((a, b) => key(a) - key(b)).map((c) => c.id);
}
