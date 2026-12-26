/**
 * Hjärter's house rules (docs/rules/hjarter/OPEN_QUESTIONS.md; spec-synced).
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
  rule("heartsBroken", "HJ-1", [true, false]),
  rule("passOrder", "HJ-4", ["owner", "pagat"]),
  rule("moon", "HJ-6", ["othersGet26", "minus26"]),
  rule("tieBreak", "HJ-7", ["share", "playOn"]),
  rule("threePlayer", "HJ-8", ["extraCard", "removeTwo"]),
  rule("fivePlayer", "HJ-9", ["extraCards", "removeTwos"]),
];
