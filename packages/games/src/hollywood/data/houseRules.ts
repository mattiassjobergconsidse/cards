/**
 * Hollywood's house rules (docs/rules/hollywood/OPEN_QUESTIONS.md; spec-synced).
 * The first value is the default. All defaults accepted by the owner 2026-12-21.
 */
import { DEFAULT_MELD_RULES, type MeldRules } from "@cards/cardlib";
import type { HouseRuleMeta, Json, ReadContext } from "@cards/engine";

const rule = (key: string, source: string, values: readonly Json[]): HouseRuleMeta => ({
  key,
  values,
  default: values[0] as Json,
  source,
});

export const HOUSE_RULES: readonly HouseRuleMeta[] = [
  rule("jokers", "HW-1", ["players", 4, 5, 6]),
  rule("goOutByDiscard", "HW-4", [true, false]),
  rule("round6NoDiscard", "HW-5", [true, false]),
  rule("contractMeldsMayBeLonger", "HW-6", [true, false]),
  rule("extraMeldsAtFirstMeld", "HW-7", [false, true]),
  rule("layOffSameTurn", "HW-8", [true, false]),
  rule("newMeldsAfterContract", "HW-9", [false, true]),
  rule("maxBuysPerRound", "HW-11", [0, 1, 2, 3]),
  rule("buyAfterMeld", "HW-12", [true, false]),
  rule("rediscardTaken", "HW-14", [false, true]),
  rule("maxJokersPerSet", "HW-15", [1, 2]),
  rule("maxJokersPerRun", "HW-16", [0, 1, 2]),
  rule("duplicatesInSets", "HW-17", [true, false]),
  rule("runWrap", "HW-18", [false, true]),
  rule("jokerSwap", "HW-19", [false, true]),
  rule("minNaturalCards", "HW-21", [2, 1]),
  rule("stockEmpty", "HW-23", ["reshuffle", "endRound"]),
  rule("discardVisible", "HW-25", ["top", "all"]),
  rule("tieBreak", "HW-27", ["shared", "lastRounds"]),
  rule("goOutBonus", "HW-28", [0, 5, 10, 25]),
];

/** The meld rules (cardlib) these house rules give. */
export function meldRules(ctx: Pick<ReadContext, "houseRule">): MeldRules {
  const perRun = ctx.houseRule("maxJokersPerRun") as number;
  return {
    ...DEFAULT_MELD_RULES,
    aceLow: true,
    aceHigh: true,
    wrap: ctx.houseRule("runWrap") === true,
    maxJokersPerSet: ctx.houseRule("maxJokersPerSet") as number,
    maxJokersPerRun: perRun === 0 ? null : perRun,
    jokersAdjacent: false,
    minNatural: ctx.houseRule("minNaturalCards") as number,
    duplicatesInSets: ctx.houseRule("duplicatesInSets") === true,
    minSet: 3,
    minRun: 3,
  };
}
