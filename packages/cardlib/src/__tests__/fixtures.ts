/**
 * Test fixtures: Hollywood's meld rules and contracts as proposed in PLAN.md
 * §9c (HW-15…HW-21 defaults). The real data moves into the Hollywood module in
 * Phases 1/4; these copies only drive cardlib's tests.
 */
import type { Contract } from "../contract";
import { DEFAULT_MELD_RULES, type MeldRules } from "../melds";

export const HW_RULES: MeldRules = {
  ...DEFAULT_MELD_RULES,
  maxJokersPerSet: 1, // HW-15: never two jokers in a set
  jokersAdjacent: false, // R-HW-JOKER: no two jokers next to each other in a run
  minNatural: 2, // HW-21
};

const set3 = { kind: "set", min: 3 } as const;
const run4 = { kind: "run", min: 4 } as const;
const run3 = { kind: "run", min: 3 } as const;

/** Hollywood's six contracts (R-HW-ROUND). */
export const HW_CONTRACTS: readonly Contract[] = [
  { parts: [set3, set3] },
  { parts: [set3, run4] },
  { parts: [run4, run4], runsDistinctSuits: true },
  { parts: [set3, set3, set3] },
  { parts: [run3, run3, run3], runsDistinctSuits: true },
  { parts: [set3, set3, run4], useAllCards: true },
];
