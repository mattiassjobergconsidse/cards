/**
 * Hollywood's six contracts (RULES_SPEC R-HW-ROUND; spec-synced with the
 * table in docs/rules/hollywood/RULES_SPEC.md).
 */
import type { Contract, ContractPart } from "@cards/cardlib";

const set3: ContractPart = { kind: "set", min: 3 };
const run3: ContractPart = { kind: "run", min: 3 };
const run4: ContractPart = { kind: "run", min: 4 };

/** Index 0 = round 1. Round 6's `useAllCards` is applied by the module (R-HW-R6, `round6NoDiscard`). */
export const CONTRACTS: readonly Contract[] = [
  { parts: [set3, set3] },
  { parts: [set3, run4] },
  { parts: [run4, run4], runsDistinctSuits: true },
  { parts: [set3, set3, set3] },
  { parts: [run3, run3, run3], runsDistinctSuits: true },
  { parts: [set3, set3, run4], useAllCards: true },
];

export const ROUNDS = CONTRACTS.length;

/** Cards needed by the contract of a round (1-based): 6-7-8-9-9-10. */
export const cardsNeeded = (round: number): number =>
  (CONTRACTS[round - 1]?.parts ?? []).reduce((n, p) => n + p.min, 0);

/** Short machine form used in the spec table: "set3 + run4 (distinct suits)". */
export function contractCode(contract: Contract): string {
  const parts = contract.parts.map((p) => `${p.kind}${p.min}`).join(" + ");
  const notes = [
    ...(contract.runsDistinctSuits ? ["distinct suits"] : []),
    ...(contract.useAllCards ? ["whole hand"] : []),
  ];
  return notes.length > 0 ? `${parts} (${notes.join(", ")})` : parts;
}
