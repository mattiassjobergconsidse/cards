/**
 * Byggkasino's house rules (docs/rules/byggkasino/OPEN_QUESTIONS.md;
 * spec-synced). The first value is the default. Owner's answers 2026-12-26.
 */
import type { HouseRuleMeta, Json } from "@cards/engine";

const rule = (key: string, source: string, values: readonly Json[]): HouseRuleMeta => ({
  key,
  values,
  default: values[0] as Json,
  source,
});

export const HOUSE_RULES: readonly HouseRuleMeta[] = [
  rule("courtValues", "BK-2", ["numbers", "pairOnly"]),
  rule("lastPoint", "BK-6", [1, 0]),
  rule("spadesPoints", "BK-8", [2, 1]),
  rule("target", "BK-9", [16, 21, "onePack"]),
  rule("partners", "BK-11", [true, false]),
];
