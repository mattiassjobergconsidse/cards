/** Spoken card names in the current language: "hjärter sju", "seven of hearts", "joker". */
import { isJoker, type Rank, type StandardFace, type Suit } from "@cards/cardlib";
import type { StringKey, Translate } from "../i18n";

export function rankName(t: Translate, rank: Rank): string {
  return t(`card.rank.${rank}` as StringKey);
}

/** Plural, for sets: "sjuor", "sevens". */
export function rankPlural(t: Translate, rank: Rank): string {
  return t(`card.ranks.${rank}` as StringKey);
}

export function suitName(t: Translate, suit: Suit): string {
  return t(`card.suit.${suit}` as StringKey);
}

export function cardName(t: Translate, face: StandardFace): string {
  if (isJoker(face)) return t("card.joker");
  return t("card.name", { rank: rankName(t, face.rank), suit: suitName(t, face.suit) });
}
