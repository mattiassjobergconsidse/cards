/**
 * Card value tables (PLAN.md §5.5): penalty or score values per rank and for
 * jokers. Each game keeps its own table as data (e.g. Hollywood: A 15, 2–9 5,
 * 10–K 10, joker 25); this is only the generic lookup.
 */
import { isJoker, type Rank, type StandardFace } from "./cards";

export interface ValueTable {
  /** Value per rank; ranks not listed use `other`. */
  readonly ranks: Partial<Readonly<Record<Rank, number>>>;
  readonly other: number;
  readonly joker: number;
}

/** Build a table from rank ranges: `valueTable({ 1: 15, "2-9": 5, "10-13": 10 }, { joker: 25 })`. */
export function valueTable(
  spec: Readonly<Record<string, number>>,
  extra: { readonly joker?: number; readonly other?: number } = {},
): ValueTable {
  const ranks: Partial<Record<Rank, number>> = {};
  for (const [key, value] of Object.entries(spec)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(key);
    if (!m) throw new RangeError(`bad rank range ${key}`);
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from < 1 || to > 13 || from > to) throw new RangeError(`bad rank range ${key}`);
    for (let r = from; r <= to; r++) ranks[r as Rank] = value;
  }
  return { ranks, other: extra.other ?? 0, joker: extra.joker ?? 0 };
}

export function cardValue(face: StandardFace, table: ValueTable): number {
  if (isJoker(face)) return table.joker;
  return table.ranks[face.rank] ?? table.other;
}

/** Sum of the values of some cards (e.g. a hand's penalty points). */
export function handValue(
  cards: readonly { readonly face: StandardFace }[],
  table: ValueTable,
): number {
  return cards.reduce((sum, c) => sum + cardValue(c.face, table), 0);
}
