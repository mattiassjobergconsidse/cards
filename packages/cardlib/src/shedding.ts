/**
 * Shedding helpers (PLAN.md §5.5) for Vändåtta-style games: does a card match
 * the top of the pile? Which cards are wild, which combinations are blocked
 * (e.g. no 8 on an 8 in Vändåtta) and what an ace forces stay in the game
 * module; this is only the matching itself.
 */
import { isJoker, type NaturalFace, type Rank, type StandardFace, type Suit } from "./cards";

export interface MatchOptions {
  /** Ranks that may be played on anything (Vändåtta: 8). */
  readonly wildRanks?: readonly Rank[];
  /** A suit named after a wild card, which replaces the top card's suit. */
  readonly namedSuit?: Suit | null;
}

/**
 * Whether `card` may be played on `top`: same suit (or the named suit), same
 * rank, or a wild rank. Jokers never match here; games give them their own
 * rules (Vändåtta's jokers).
 */
export function matches(
  card: StandardFace,
  top: StandardFace,
  options: MatchOptions = {},
): boolean {
  if (isJoker(card)) return false;
  const face = card as NaturalFace;
  if (options.wildRanks?.includes(face.rank)) return true;
  if (options.namedSuit) return face.suit === options.namedSuit;
  if (isJoker(top)) return false;
  const t = top as NaturalFace;
  return face.suit === t.suit || face.rank === t.rank;
}

/** The cards of a hand that may be played on `top`. */
export function playable<T extends { readonly face: StandardFace }>(
  hand: readonly T[],
  top: StandardFace,
  options: MatchOptions = {},
): T[] {
  return hand.filter((c) => matches(c.face, top, options));
}
