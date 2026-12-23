/**
 * Performance budget (PLAN.md Phase 3): `findContract` takes < 5 ms median for
 * Hollywood hands of 10–18 cards (measured 2026-12-21: median 0.09 ms, max
 * 25 ms). With `useAllCards` (round 6) no meld can be cut short; two cheap
 * prunings (every card left must still fit some meld, and the melds left must
 * be able to hold them all) keep it fast: median 0.2 ms, max 21 ms on
 * clustered, built and near-miss hands of up to 24 cards (Phase 4; before,
 * up to 12 s on a 33-card hand from play). `missingCards` is budgeted for
 * rounds 1–5 (median 0.8 ms); in round 6 bots use `findContract`. Hands come from a seeded shuffle of the real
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

/**
 * Round-6 hands as play makes them: built around a few ranks and suits, so
 * full of pairs, sets and near-runs, 15–24 cards (buying makes hands grow).
 */
function clusteredHands(count: number, seed: string): Card[][] {
  const rng = new Rng({ rng: seedRng(seed) });
  const deck = standardDeck({ decks: 2, jokers: 5 }).map((face, i) => ({ id: `c${i}`, face }));
  return Array.from({ length: count }, (_, i) => {
    const ranks = new Set(
      rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]).slice(0, 4 + (i % 3)),
    );
    const near = rng.shuffle(deck).filter((c) => "joker" in c.face || ranks.has(c.face.rank));
    return near.slice(0, 15 + (i % 10));
  });
}

/**
 * Hands made of two sets and a run (3–6 cards each, sometimes a joker),
 * every other one with a stray card added: solvable hands and near misses.
 */
function builtHands(count: number, seed: string): Card[][] {
  const rng = new Rng({ rng: seedRng(seed) });
  const deck = standardDeck({ decks: 2, jokers: 5 }).map((face, i) => ({ id: `c${i}`, face }));
  return Array.from({ length: count }, (_, i) => {
    const pool = rng.shuffle(deck);
    const used = new Set<string>();
    const pick = (ok: (c: Card) => boolean, n: number) => {
      const got = pool.filter((c) => !used.has(c.id) && ok(c)).slice(0, n);
      for (const c of got) used.add(c.id);
      return got;
    };
    const [a, b] = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const suit = rng.shuffle(["S", "H", "D", "C"] as const)[0];
    const start = 1 + rng.int(8);
    const length = 4 + rng.int(3);
    const hand = [
      ...pick((c) => !("joker" in c.face) && c.face.rank === a, 3 + rng.int(3)),
      ...pick((c) => !("joker" in c.face) && c.face.rank === b, 3 + rng.int(3)),
      ...Array.from({ length }, (_, k) =>
        pick((c) => !("joker" in c.face) && c.face.suit === suit && c.face.rank === start + k, 1),
      ).flat(),
      ...(i % 3 === 0 ? pick((c) => "joker" in c.face, 1) : []),
      ...(i % 2 === 1 ? pick(() => true, 1) : []),
    ];
    return rng.shuffle(hand);
  });
}

describe("contract solver performance", () => {
  it("findContract, whole hand (round 6), clustered and near-miss hands: worst case under 250 ms", () => {
    const times: number[] = [];
    let found = 0;
    const round6 = HW_CONTRACTS[5] as (typeof HW_CONTRACTS)[number];
    const all = [...clusteredHands(150, "perf-r6"), ...builtHands(150, "perf-r6-built")];
    for (const hand of all) {
      const t = process.hrtime.bigint();
      if (findContract(hand, round6, HW_RULES)) found++;
      times.push(ms(t));
    }
    expect(Math.max(...times)).toBeLessThan(250);
    expect(found).toBeGreaterThan(20);
  });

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
