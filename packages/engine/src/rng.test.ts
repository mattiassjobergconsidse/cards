import { describe, expect, it } from "vitest";
import { nextUint32, Rng, seedRng } from "./rng";
import type { RngState } from "./types";

describe("seeded RNG (xoshiro128**)", () => {
  it("is deterministic per seed and differs across seeds", () => {
    expect(seedRng("a")).toEqual(seedRng("a"));
    expect(seedRng("a")).not.toEqual(seedRng("b"));
  });

  it("produces uint32 values and advances the state", () => {
    const [v, next] = nextUint32(seedRng("x"));
    expect(Number.isInteger(v) && v >= 0 && v < 2 ** 32).toBe(true);
    expect(next).not.toEqual(seedRng("x"));
    expect(next.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** 32)).toBe(true);
  });

  it("keeps its state in the holder (JSON-safe)", () => {
    const holder: { rng: RngState } = { rng: seedRng("h") };
    const rng = new Rng(holder);
    const a = [rng.uint32(), rng.uint32()];
    const replayHolder = JSON.parse(JSON.stringify({ rng: seedRng("h") }));
    const again = new Rng(replayHolder);
    expect([again.uint32(), again.uint32()]).toEqual(a);
  });

  it("int(n) stays in range and is roughly uniform", () => {
    const rng = new Rng({ rng: seedRng("uniform") });
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) counts[rng.int(6)] = (counts[rng.int(6)] ?? 0) + 1;
    for (const c of counts) expect(c).toBeGreaterThan(9_000);
  });

  it("rejects invalid bounds", () => {
    const rng = new Rng({ rng: seedRng("b") });
    for (const n of [0, -1, 1.5, Number.NaN, 2 ** 33]) expect(() => rng.int(n)).toThrow(RangeError);
    expect(rng.int(1)).toBe(0);
    expect(rng.pickIndex(3)).toBeLessThan(3);
  });

  it("shuffle returns a permutation without touching the input", () => {
    const rng = new Rng({ rng: seedRng("s") });
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = rng.shuffle(input);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("never starts from an all-zero state", () => {
    expect(seedRng("").some((n) => n !== 0)).toBe(true);
  });
});
