/**
 * Trick-taking helpers (PLAN.md §5.5) for Hjärter, Plump and similar games:
 * which cards may follow, and who wins a trick. Game-specific limits (e.g.
 * no hearts in Hjärter's first trick) stay in the game module.
 */
import type { PlayerId } from "@cards/engine";
import { type Card, isJoker, type NaturalFace, rankValue, type Suit } from "./cards";

/** A card played to a trick, in playing order. */
export interface TrickPlay {
  readonly player: PlayerId;
  readonly card: Card;
}

/** The suit led (the first natural card's suit), or null for an empty trick. */
export function ledSuit(plays: readonly TrickPlay[]): Suit | null {
  const first = plays.find((p) => !isJoker(p.card.face));
  return first ? (first.card.face as NaturalFace).suit : null;
}

/** Cards of a hand that may be played: the led suit if the hand has it, otherwise anything. */
export function legalFollow<T extends Card>(hand: readonly T[], led: Suit | null): T[] {
  if (led === null) return [...hand];
  const follow = hand.filter((c) => !isJoker(c.face) && (c.face as NaturalFace).suit === led);
  return follow.length > 0 ? follow : [...hand];
}

/**
 * Who wins a trick: the highest trump if any was played, else the highest card
 * of the led suit (ace high). Between equal cards (two decks) the first played
 * wins. Jokers never win here (games with jokers in tricks decide themselves).
 */
export function trickWinner(plays: readonly TrickPlay[], trump: Suit | null = null): PlayerId {
  const led = ledSuit(plays);
  if (led === null) throw new RangeError("trickWinner: no natural card in the trick");
  let best: TrickPlay | undefined;
  let bestScore = -1;
  for (const play of plays) {
    if (isJoker(play.card.face)) continue;
    const face = play.card.face as NaturalFace;
    const tier = face.suit === trump ? 2 : face.suit === led ? 1 : 0;
    if (tier === 0) continue;
    const score = tier * 100 + rankValue(face.rank);
    if (score > bestScore) {
      best = play;
      bestScore = score;
    }
  }
  return (best as TrickPlay).player;
}
