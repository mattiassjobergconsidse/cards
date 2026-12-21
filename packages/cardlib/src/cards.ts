/**
 * The standard French-suited deck (PLAN.md §5.5): faces, decks with jokers,
 * names, parsing (for tests and tools) and sorting. Faces are plain JSON, as
 * the engine stores them.
 */
import type { CardId } from "@cards/engine";

export type Suit = "S" | "H" | "D" | "C";
/** 1 = ace, 11 = jack, 12 = queen, 13 = king. */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export type JokerColor = "red" | "black";

export interface NaturalFace {
  readonly suit: Suit;
  readonly rank: Rank;
}
export interface JokerFace {
  /** 1, 2, … (distinguishes the jokers of a deck). */
  readonly joker: number;
  readonly color: JokerColor;
}
export type StandardFace = NaturalFace | JokerFace;

/** A card as games handle it: the engine's ID plus its face. */
export interface Card {
  readonly id: CardId;
  readonly face: StandardFace;
}

export const SUITS: readonly Suit[] = ["S", "H", "D", "C"];
export const RANKS: readonly Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export const isJoker = (face: StandardFace): face is JokerFace => "joker" in face;
export const isNatural = (face: StandardFace): face is NaturalFace => !isJoker(face);

export const suitColor = (suit: Suit): JokerColor =>
  suit === "H" || suit === "D" ? "red" : "black";

/** The colour of any card (jokers have their own). */
export const colorOf = (face: StandardFace): JokerColor =>
  isJoker(face) ? face.color : suitColor(face.suit);

export interface DeckOptions {
  /** Number of 52-card packs (default 1). */
  readonly decks?: number;
  /** Number of jokers (default 0); colours alternate red, black, red, … */
  readonly jokers?: number;
}

/** All faces of the deck, in a fixed order (shuffle with the engine). */
export function standardDeck(options: DeckOptions = {}): StandardFace[] {
  const decks = options.decks ?? 1;
  const jokers = options.jokers ?? 0;
  if (!Number.isInteger(decks) || decks < 1)
    throw new RangeError("decks must be a positive integer");
  if (!Number.isInteger(jokers) || jokers < 0) throw new RangeError("jokers must be 0 or more");
  const faces: StandardFace[] = [];
  for (let d = 0; d < decks; d++)
    for (const suit of SUITS) for (const rank of RANKS) faces.push({ suit, rank });
  for (let j = 1; j <= jokers; j++) faces.push({ joker: j, color: j % 2 === 1 ? "red" : "black" });
  return faces;
}

const RANK_LABEL: Record<Rank, string> = {
  1: "A",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "10",
  11: "J",
  12: "Q",
  13: "K",
};
const SUIT_SYMBOL: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };

export const rankLabel = (rank: Rank): string => RANK_LABEL[rank];
export const suitSymbol = (suit: Suit): string => SUIT_SYMBOL[suit];

/** A short display name: "7♥", "A♠", "Joker 2". (UIs translate via i18n.) */
export function cardName(face: StandardFace): string {
  return isJoker(face)
    ? `Joker ${face.joker}`
    : `${RANK_LABEL[face.rank]}${SUIT_SYMBOL[face.suit]}`;
}

/**
 * Parse a compact code (tests and tools): "7H", "10S", "AD", "QC", "JK1"
 * (joker 1, red), "JK2" (joker 2, black). Throws on anything else.
 */
export function parseCard(code: string): StandardFace {
  const joker = /^JK(\d+)$/.exec(code);
  if (joker) {
    const n = Number(joker[1]);
    if (n < 1) throw new RangeError(`bad joker ${code}`);
    return { joker: n, color: n % 2 === 1 ? "red" : "black" };
  }
  const m = /^(A|[2-9]|10|J|Q|K)([SHDC])$/.exec(code);
  if (!m) throw new RangeError(`bad card code ${code}`);
  const label = m[1] as string;
  const rank = (Object.entries(RANK_LABEL).find(([, l]) => l === label)?.[0] ?? "0") as string;
  return { suit: m[2] as Suit, rank: Number(rank) as Rank };
}

/** Cards from codes, with IDs "c1", "c2", … in order (tests and tools). */
export function cardsOf(...codes: string[]): Card[] {
  return codes.map((code, i) => ({ id: `c${i + 1}`, face: parseCard(code) }));
}

/** Rank order value: ace high (14) by default, or low (1). */
export const rankValue = (rank: Rank, aceHigh = true): number =>
  rank === 1 && aceHigh ? 14 : rank;

export interface SortOptions {
  readonly by?: "suit" | "rank";
  readonly aceHigh?: boolean;
  readonly suitOrder?: readonly Suit[];
}

/**
 * Sorted copy: by suit then rank (default), or by rank then suit. Jokers go
 * last. Stable for equal faces (two decks).
 */
export function sortCards<T extends { readonly face: StandardFace }>(
  cards: readonly T[],
  options: SortOptions = {},
): T[] {
  const by = options.by ?? "suit";
  const aceHigh = options.aceHigh ?? true;
  const order = options.suitOrder ?? SUITS;
  const key = (f: StandardFace): [number, number, number] => {
    if (isJoker(f)) return [1, 99, f.joker];
    const s = order.indexOf(f.suit);
    const r = rankValue(f.rank, aceHigh);
    return by === "suit" ? [0, s * 100 + r, 0] : [0, r * 100 + s, 0];
  };
  return cards
    .map((c, i) => ({ c, i, k: key(c.face) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.i - b.i)
    .map((x) => x.c);
}

/** True for faces that are identical (two decks contain each natural twice). */
export function sameFace(a: StandardFace, b: StandardFace): boolean {
  if (isJoker(a) || isJoker(b)) return isJoker(a) && isJoker(b) && a.joker === b.joker;
  return a.suit === b.suit && a.rank === b.rank;
}

/** Narrow an engine face (JSON) to a standard face, or throw. */
export function asFace(face: unknown): StandardFace {
  if (face && typeof face === "object") {
    const f = face as Record<string, unknown>;
    if (typeof f["joker"] === "number" && (f["color"] === "red" || f["color"] === "black"))
      return { joker: f["joker"], color: f["color"] };
    if (
      typeof f["suit"] === "string" &&
      SUITS.includes(f["suit"] as Suit) &&
      RANKS.includes(f["rank"] as Rank)
    )
      return { suit: f["suit"] as Suit, rank: f["rank"] as Rank };
  }
  throw new RangeError(`not a standard card face: ${JSON.stringify(face)}`);
}
