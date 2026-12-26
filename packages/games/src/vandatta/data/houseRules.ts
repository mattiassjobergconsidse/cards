/**
 * Vändåtta's house rules (docs/rules/vandatta/OPEN_QUESTIONS.md; spec-synced).
 * The first value is the default. All defaults accepted by the owner 2026-12-26.
 */
import type { HouseRuleMeta, Json } from "@cards/engine";

const rule = (key: string, source: string, values: readonly Json[]): HouseRuleMeta => ({
  key,
  values,
  default: values[0] as Json,
  source,
});

export const HOUSE_RULES: readonly HouseRuleMeta[] = [
  rule("firstCardSpecial", "VA-1", ["pagat", "none"]),
  rule("voluntaryDraw", "VA-2", [true, false]),
  rule("multiPlay", "VA-3", [true, false]),
  rule("lappenPenalty", "VA-6", ["noGoOut", "drawThree"]),
  rule("scoring", "VA-9", ["owner", "pagat"]),
  rule("gameEnd", "VA-10", ["eliminate100", "fiveDeals", "tenDeals"]),
  rule("jokers", "VA-13", [false, true]),
  rule("varning", "VA-14", [false, true]),
  rule("decks", "VA-15", ["auto", "two"]),
];
