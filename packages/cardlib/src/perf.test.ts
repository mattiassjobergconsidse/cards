/**
 * Performance budget (PLAN.md Phase 3): `findContract` takes < 5 ms median for
 * Hollywood hands of 10–18 cards (measured 2026-12-21: median 0.09 ms, max
 * 25 ms). `missingCards` is budgeted for rounds 1–5 (median 0.8 ms); with
 * `useAllCards` (round 6) it is much slower on big hands (up to ~1 s for 18
 * cards) because no meld can be cut short: bots use `findContract` there. Hands come from a seeded shuffle of the real
 * deck (two packs + 5 jokers), so the numbers are reproducible. Timing uses
 * Node's high-resolution clock (allowed in tests only).
 */
import { Rng, seedRng } from "@cards/engine";
import { describe, expect, it } from "vitest";
import { HW_CONTRACTS, HW_RULES } from "./__tests__/fixtures";
import { type Card, standardDeck } from "./cards";
import { findContract, missingCards } from "./contract";

declare const process: { hrtime: { bigint(): bigint } };

const ms = (from: bigint) => Number(process.hrtime.bigint() - from) / 1e6;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

function hands(count: number, seed: string): Card[][] {
  const rng = new Rng({ rng: seedRng(seed) });
  const deck = standardDeck({ decks: 2, jokers: 5 }).map((face, i) => ({ id: `c${i}`, face }));
  return Array.from({ length: count }, (_, i) => rng.shuffle(deck).slice(0, 10 + (i % 9)));
}

describe("contract solver performance", () => {
  it("findContract: median under 5 ms, worst case under 250 ms", () => {
    const times: number[] = [];
    let found = 0;
    for (const hand of hands(120, "perf")) {
      for (const contract of HW_CONTRACTS) {
        const t = process.hrtime.bigint();
        if (findContract(hand, contract, HW_RULES)) found++;
        times.push(ms(t));
      }
    }
    expect(median(times)).toBeLessThan(5);
    expect(Math.max(...times)).toBeLessThan(250);
    expect(found).toBeGreaterThan(0);
  });

  it("missingCards (bots and hints), rounds 1–5: median under 5 ms", () => {
    const times: number[] = [];
    for (const hand of hands(40, "perf-missing")) {
      for (const contract of HW_CONTRACTS.slice(0, 5)) {
        const t = process.hrtime.bigint();
        missingCards(hand, contract, HW_RULES, 3);
        times.push(ms(t));
      }
    }
    expect(median(times)).toBeLessThan(5);
  });
});
