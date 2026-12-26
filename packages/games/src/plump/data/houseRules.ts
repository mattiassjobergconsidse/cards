/**
 * Plump's house rules (docs/rules/plump/OPEN_QUESTIONS.md; spec-synced).
 * The first value is the default. Owner's answers 2026-12-26.
 */
import type { HouseRuleMeta, Json } from "@cards/engine";

const rule = (key: string, source: string, values: readonly Json[]): HouseRuleMeta => ({
  key,
  values,
  default: values[0] as Json,
  source,
});

export const HOUSE_RULES: readonly HouseRuleMeta[] = [
  rule("sequence", "PL-1", ["sheet", "down", "downUp"]),
  rule("bidding", "PL-3", ["inTurn", "simultaneous"]),
  rule("firstLead", "PL-5", ["highestBid", "leftOfDealer"]),
  rule("zeroBidScore", "PL-6", [10, 5]),
  rule("oneCardRound", "PL-8", ["forehead", "normal", "blind"]),
];
