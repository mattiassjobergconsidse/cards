/**
 * Skitgubbe's house rules (docs/rules/skitgubbe/OPEN_QUESTIONS.md; spec-synced).
 * The first value is the default. All defaults accepted by the owner 2026-12-25.
 */
import type { HouseRuleMeta, Json } from "@cards/engine";

const rule = (key: string, source: string, values: readonly Json[]): HouseRuleMeta => ({
  key,
  values,
  default: values[0] as Json,
  source,
});

export const HOUSE_RULES: readonly HouseRuleMeta[] = [
  rule("swapBeforeStart", "SG-3", [true, false]),
  rule("firstCardEffects", "SG-5", [false, true]),
  rule("twoPlayAgain", "SG-6", [false, true]),
  rule("voluntaryPickUp", "SG-11", [true, false]),
  rule("mixHandAndTable", "SG-14", [false, true]),
  rule("pileVisible", "SG-16", ["all", "top"]),
  rule("sevenSpecial", "SG-19", [false, true]),
  rule("goOutRestriction", "SG-20", ["none", "twoTen", "twoTenAce"]),
  rule("downCards", "SG-21", ["flipBlind", "turnUp"]),
  rule("firstPlay", "SG-22", ["dealerLeft", "lowestCard"]),
];
