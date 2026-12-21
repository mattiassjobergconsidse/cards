/**
 * Melds for the rummy family (PLAN.md §5.5): sets (equal ranks) and runs
 * (consecutive ranks of one suit), with jokers. Every rule that differs
 * between games or house rules is an option in `MeldRules` (Hollywood: HW-15
 * to HW-21). A meld on the table is a *layout*: each card's place, and for a
 * joker the card it stands for (fixed when laid, HW-20).
 */
import type { CardId } from "@cards/engine";
import { type Card, isJoker, type NaturalFace, type Rank, type Suit } from "./cards";

export interface MeldRules {
  /** Ace may come before the 2 (A-2-3). */
  readonly aceLow: boolean;
  /** Ace may come after the king (Q-K-A). */
  readonly aceHigh: boolean;
  /** Runs may go round the corner (K-A-2). */
  readonly wrap: boolean;
  /** Most jokers in one set (null = no limit). */
  readonly maxJokersPerSet: number | null;
  /** Most jokers in one run (null = no limit). */
  readonly maxJokersPerRun: number | null;
  /** May two jokers lie next to each other in a run? */
  readonly jokersAdjacent: boolean;
  /** Fewest natural (non-joker) cards in any meld (at least 1). */
  readonly minNatural: number;
  /** May a set hold two identical cards (two decks)? */
  readonly duplicatesInSets: boolean;
  readonly minSet: number;
  readonly minRun: number;
}

/** Plain rummy: ace low or high, no wrap, jokers unrestricted, melds of 3. */
export const DEFAULT_MELD_RULES: MeldRules = {
  aceLow: true,
  aceHigh: true,
  wrap: false,
  maxJokersPerSet: null,
  maxJokersPerRun: null,
  jokersAdjacent: true,
  minNatural: 1,
  duplicatesInSets: true,
  minSet: 3,
  minRun: 3,
};

/** A card in a meld. Jokers carry the card they stand for (suit null in a set). */
export interface PlacedCard {
  readonly id: CardId;
  readonly joker: boolean;
  readonly rank: Rank;
  readonly suit: Suit | null;
  /** A card the hand doesn't have yet (only in `missingCards` solutions). */
  readonly missing?: true;
}

export interface SetMeld {
  readonly kind: "set";
  readonly rank: Rank;
  readonly cards: readonly PlacedCard[];
}

/**
 * A run: `cards` in order, low to high. Card i sits at position `start + i`;
 * positions count ranks from 1 (ace low) upwards, so 14 is the high ace, and
 * with wrap-around 14 = ace, 15 = 2, …
 */
export interface RunMeld {
  readonly kind: "run";
  readonly suit: Suit;
  readonly start: number;
  readonly cards: readonly PlacedCard[];
}

export type Meld = SetMeld | RunMeld;

/** The rank at a run position (1 and 14 are aces; wraps after 13). */
export const rankAt = (position: number): Rank => (((((position - 1) % 13) + 13) % 13) + 1) as Rank;

const naturalMin = (rules: MeldRules) => Math.max(1, rules.minNatural);

/** Whether a run's jokers obey the adjacency and count rules. */
function runJokersOk(cards: readonly PlacedCard[], rules: MeldRules): boolean {
  const jokers = cards.filter((c) => c.joker).length;
  if (rules.maxJokersPerRun !== null && jokers > rules.maxJokersPerRun) return false;
  if (!rules.jokersAdjacent)
    for (let i = 1; i < cards.length; i++) if (cards[i]?.joker && cards[i - 1]?.joker) return false;
  return cards.length - jokers >= naturalMin(rules);
}

/** The positions a run of `length` may start at. */
function runStarts(length: number, rules: MeldRules): number[] {
  if (rules.wrap) return length <= 13 ? Array.from({ length: 13 }, (_, i) => i + 1) : [];
  const lo = rules.aceLow ? 1 : 2;
  const hi = rules.aceHigh ? 14 : 13;
  const out: number[] = [];
  for (let s = lo; s + length - 1 <= hi; s++) out.push(s);
  return out;
}

/** The only layout of `cards` as a set, or null. Order: naturals by suit, then jokers. */
export function setLayout(cards: readonly Card[], rules: MeldRules): SetMeld | null {
  if (cards.length < rules.minSet) return null;
  const naturals = cards.filter((c) => !isJoker(c.face));
  const jokers = cards.filter((c) => isJoker(c.face));
  const first = naturals[0]?.face as NaturalFace | undefined;
  if (!first || naturals.length < naturalMin(rules)) return null;
  if (!naturals.every((c) => (c.face as NaturalFace).rank === first.rank)) return null;
  if (rules.maxJokersPerSet !== null && jokers.length > rules.maxJokersPerSet) return null;
  if (!rules.duplicatesInSets) {
    const suits = naturals.map((c) => (c.face as NaturalFace).suit);
    if (new Set(suits).size !== suits.length) return null;
  }
  return {
    kind: "set",
    rank: first.rank,
    cards: [
      ...naturals.map((c) => ({
        id: c.id,
        joker: false,
        rank: first.rank,
        suit: (c.face as NaturalFace).suit,
      })),
      ...jokers.map((c) => ({ id: c.id, joker: true, rank: first.rank, suit: null })),
    ],
  };
}

/**
 * Every layout of `cards` as one run (empty if none). Several layouts are
 * possible when jokers could stand at either end, or an ace could be low or
 * high; the player picks one (HW-20).
 */
export function runLayouts(cards: readonly Card[], rules: MeldRules): RunMeld[] {
  const length = cards.length;
  if (length < rules.minRun) return [];
  const naturals = cards.filter((c) => !isJoker(c.face));
  const jokers = cards.filter((c) => isJoker(c.face));
  const first = naturals[0]?.face as NaturalFace | undefined;
  if (!first || naturals.length < naturalMin(rules)) return [];
  const suit = first.suit;
  if (!naturals.every((c) => (c.face as NaturalFace).suit === suit)) return [];

  const out: RunMeld[] = [];
  const seen = new Set<string>();
  for (const start of runStarts(length, rules)) {
    // Fill positions in order: a natural of that rank, or a joker.
    const used = new Set<CardId>();
    const placed: PlacedCard[] = [];
    const fill = (i: number, jokersLeft: number): void => {
      if (i === length) {
        if (used.size === length && runJokersOk(placed, rules)) {
          const key = `${start}:${placed.map((p) => (p.joker ? "J" : p.rank)).join(",")}`;
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ kind: "run", suit, start, cards: [...placed] });
          }
        }
        return;
      }
      const rank = rankAt(start + i);
      const natural = naturals.find(
        (c) => !used.has(c.id) && (c.face as NaturalFace).rank === rank,
      );
      if (natural) {
        used.add(natural.id);
        placed.push({ id: natural.id, joker: false, rank, suit });
        fill(i + 1, jokersLeft);
        placed.pop();
        used.delete(natural.id);
      }
      const joker = jokers.find((c) => !used.has(c.id));
      if (joker && jokersLeft > 0) {
        used.add(joker.id);
        placed.push({ id: joker.id, joker: true, rank, suit });
        fill(i + 1, jokersLeft - 1);
        placed.pop();
        used.delete(joker.id);
      }
    };
    fill(0, jokers.length);
  }
  return out;
}

export const isSet = (cards: readonly Card[], rules: MeldRules): boolean =>
  setLayout(cards, rules) !== null;

export const isRun = (cards: readonly Card[], rules: MeldRules): boolean =>
  runLayouts(cards, rules).length > 0;

/** All layouts of `cards` as a single meld (set or run). */
export function meldLayouts(cards: readonly Card[], rules: MeldRules): Meld[] {
  const set = setLayout(cards, rules);
  return [...(set ? [set] : []), ...runLayouts(cards, rules)];
}

/**
 * The ways `card` can be added to `meld` (laying off): a set grows by one; a
 * run grows at its low or high end. A joker's meaning in the meld is fixed by
 * where it goes. Empty if the card doesn't fit.
 */
export function extendMeld(meld: Meld, card: Card, rules: MeldRules): Meld[] {
  const joker = isJoker(card.face);
  if (meld.kind === "set") {
    if (joker) {
      const jokers = meld.cards.filter((c) => c.joker).length + 1;
      if (rules.maxJokersPerSet !== null && jokers > rules.maxJokersPerSet) return [];
      return [
        {
          ...meld,
          cards: [...meld.cards, { id: card.id, joker: true, rank: meld.rank, suit: null }],
        },
      ];
    }
    const face = card.face as NaturalFace;
    if (face.rank !== meld.rank) return [];
    if (!rules.duplicatesInSets && meld.cards.some((c) => !c.joker && c.suit === face.suit))
      return [];
    const placed: PlacedCard = { id: card.id, joker: false, rank: face.rank, suit: face.suit };
    const naturals = meld.cards.filter((c) => !c.joker);
    return [{ ...meld, cards: [...naturals, placed, ...meld.cards.filter((c) => c.joker)] }];
  }
  const out: Meld[] = [];
  const length = meld.cards.length + 1;
  for (const end of ["low", "high"] as const) {
    const start = end === "low" ? meld.start - 1 : meld.start;
    const position = end === "low" ? meld.start - 1 : meld.start + meld.cards.length;
    const rank = rankAt(position);
    if (!joker) {
      const face = card.face as NaturalFace;
      if (face.suit !== meld.suit || face.rank !== rank) continue;
    }
    // Normalise the start (wrap-around) and check the run still fits.
    const normal = rules.wrap ? ((((start - 1) % 13) + 13) % 13) + 1 : start;
    if (!runStarts(length, rules).includes(normal)) continue;
    const placed: PlacedCard = { id: card.id, joker, rank, suit: meld.suit };
    const cards = end === "low" ? [placed, ...meld.cards] : [...meld.cards, placed];
    if (!runJokersOk(cards, rules)) continue;
    out.push({ kind: "run", suit: meld.suit, start: normal, cards });
  }
  return out;
}

/** Same meld, comparing layouts (card IDs, order and joker meanings). */
export function sameMeld(a: Meld, b: Meld): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Whether a proposed layout is valid for these cards (e.g. a layout a player
 * sent): the same cards, each natural where its face says, jokers anywhere
 * the rules allow, and a start the rules allow.
 */
export function isValidLayout(meld: Meld, cards: readonly Card[], rules: MeldRules): boolean {
  if (meld.cards.length !== cards.length) return false;
  const byId = new Map(cards.map((c) => [c.id, c]));
  if (byId.size !== cards.length || new Set(meld.cards.map((c) => c.id)).size !== cards.length)
    return false;
  for (const placed of meld.cards) {
    const card = byId.get(placed.id);
    if (!card || placed.missing || isJoker(card.face) !== placed.joker) return false;
    if (!placed.joker) {
      const face = card.face as NaturalFace;
      if (face.rank !== placed.rank || face.suit !== placed.suit) return false;
    }
  }
  if (meld.kind === "set") {
    const set = setLayout(cards, rules);
    return (
      set !== null &&
      set.rank === meld.rank &&
      meld.cards.every((c) => c.rank === meld.rank && (c.joker ? c.suit === null : true))
    );
  }
  if (!runStarts(meld.cards.length, rules).includes(meld.start)) return false;
  const inPlace = meld.cards.every(
    (c, i) => c.rank === rankAt(meld.start + i) && c.suit === meld.suit,
  );
  return inPlace && meld.cards.length >= rules.minRun && runJokersOk(meld.cards, rules);
}
