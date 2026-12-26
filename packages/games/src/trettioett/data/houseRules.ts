/**
 * 31's house rules (docs/rules/trettioett/OPEN_QUESTIONS.md; spec-synced).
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
  rule("knockerPenalty", "TT-2", [2, 1]),
  rule("knockerTie", "TT-3", ["safe", "loses"]),
  rule("threeOfAKind", "TT-4", ["thirty", "none", "thirtyHalf"]),
  rule("brink", "TT-6", [true, false]),
  rule("knockMinimum", "TT-7", [0, 21]),
  rule("lives", "TT-12", [3, 5]),
];
