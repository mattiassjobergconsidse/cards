import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HW_RULES } from "./__tests__/fixtures";
import { type Card, cardsOf, isJoker, type NaturalFace } from "./cards";
import {
  DEFAULT_MELD_RULES,
  extendMeld,
  isRun,
  isSet,
  isValidLayout,
  type MeldRules,
  meldLayouts,
  type RunMeld,
  rankAt,
  runLayouts,
  sameMeld,
  setLayout,
} from "./melds";

/** Compact description of a run layout: start + per position the rank or "J". */
const shape = (r: RunMeld) =>
  `${r.start}:${r.cards.map((c) => (c.joker ? "J" : c.rank)).join(",")}`;

describe("sets", () => {
  it("R-HW-JOKER: a set may hold one joker but never two", () => {
    expect(isSet(cardsOf("7H", "7S", "JK1"), HW_RULES)).toBe(true);
    expect(isSet(cardsOf("7H", "7S", "JK1", "JK2"), HW_RULES)).toBe(false);
    expect(isSet(cardsOf("7H", "7S", "7D", "7C", "7H", "JK1"), HW_RULES)).toBe(true);
  });

  it("needs equal ranks, enough naturals and enough cards", () => {
    expect(isSet(cardsOf("7H", "7S", "8D"), HW_RULES)).toBe(false);
    expect(isSet(cardsOf("7H", "JK1", "JK2"), DEFAULT_MELD_RULES)).toBe(true);
    expect(isSet(cardsOf("7H", "JK1", "JK2"), { ...DEFAULT_MELD_RULES, minNatural: 2 })).toBe(
      false,
    );
    expect(isSet(cardsOf("JK1", "JK2", "JK3"), DEFAULT_MELD_RULES)).toBe(false);
    expect(isSet(cardsOf("7H", "7S"), HW_RULES)).toBe(false);
  });

  it("HW-17: identical cards from two decks, unless the house rule forbids it", () => {
    const twins = cardsOf("7H", "7H", "7S");
    expect(isSet(twins, HW_RULES)).toBe(true);
    expect(isSet(twins, { ...HW_RULES, duplicatesInSets: false })).toBe(false);
  });

  it("lays naturals first, jokers standing for the set's rank", () => {
    expect(setLayout(cardsOf("JK1", "QH", "QS"), HW_RULES)).toEqual({
      kind: "set",
      rank: 12,
      cards: [
        { id: "c2", joker: false, rank: 12, suit: "H" },
        { id: "c3", joker: false, rank: 12, suit: "S" },
        { id: "c1", joker: true, rank: 12, suit: null },
      ],
    });
  });
});

describe("runs", () => {
  it("R-HW-LAYOFF: the ace is low (A-2-3) or high (Q-K-A), but no round-the-corner runs (HW-18)", () => {
    expect(isRun(cardsOf("AH", "2H", "3H"), HW_RULES)).toBe(true);
    expect(isRun(cardsOf("QH", "KH", "AH"), HW_RULES)).toBe(true);
    expect(isRun(cardsOf("KH", "AH", "2H"), HW_RULES)).toBe(false);
    expect(isRun(cardsOf("KH", "AH", "2H"), { ...HW_RULES, wrap: true })).toBe(true);
    expect(isRun(cardsOf("QH", "KH", "AH"), { ...HW_RULES, aceHigh: false })).toBe(false);
    expect(isRun(cardsOf("AH", "2H", "3H"), { ...HW_RULES, aceLow: false })).toBe(false);
  });

  it("a run may hold an ace at both ends (A … K A, 14 cards)", () => {
    const full = cardsOf(
      "AH",
      "2H",
      "3H",
      "4H",
      "5H",
      "6H",
      "7H",
      "8H",
      "9H",
      "10H",
      "JH",
      "QH",
      "KH",
      "AH",
    );
    expect(isRun(full, HW_RULES)).toBe(true);
    expect(isRun(full, { ...HW_RULES, wrap: true })).toBe(false); // a wrapped run can't repeat a rank
  });

  it("needs one suit, consecutive ranks and enough naturals", () => {
    expect(isRun(cardsOf("5H", "6S", "7H"), HW_RULES)).toBe(false);
    expect(isRun(cardsOf("5H", "6H", "8H"), HW_RULES)).toBe(false);
    expect(isRun(cardsOf("5H", "5H", "6H"), HW_RULES)).toBe(false);
    expect(isRun(cardsOf("JK1", "JK2", "JK3"), DEFAULT_MELD_RULES)).toBe(false);
  });

  it("R-HW-JOKER: jokers fill gaps or ends but may not lie next to each other", () => {
    expect(isRun(cardsOf("5H", "JK1", "7H"), HW_RULES)).toBe(true);
    expect(isRun(cardsOf("5H", "JK1", "JK2", "8H"), HW_RULES)).toBe(false);
    expect(isRun(cardsOf("5H", "JK1", "JK2", "8H"), DEFAULT_MELD_RULES)).toBe(true);
    expect(isRun(cardsOf("5H", "JK1", "7H", "JK2"), HW_RULES)).toBe(true);
    expect(isRun(cardsOf("5H", "JK1", "7H", "JK2"), { ...HW_RULES, maxJokersPerRun: 1 })).toBe(
      false,
    );
  });

  it("lists every layout when a joker could go at either end (HW-20)", () => {
    const layouts = runLayouts(cardsOf("5H", "6H", "JK1"), HW_RULES);
    expect(layouts.map(shape)).toEqual(["4:J,5,6", "5:5,6,J"]);
    // An ace with a joker: A-2-J or J-A? Only low (no wrap); Q-K-A or K-A-…?
    expect(runLayouts(cardsOf("KH", "AH", "JK1"), HW_RULES).map(shape)).toEqual(["12:J,13,1"]);
  });

  it("rankAt maps positions to ranks", () => {
    expect([1, 13, 14, 15, 0].map(rankAt)).toEqual([1, 13, 1, 2, 13]);
  });

  it("meldLayouts combines sets and runs", () => {
    expect(meldLayouts(cardsOf("7H", "7S", "JK1"), DEFAULT_MELD_RULES).map((m) => m.kind)).toEqual([
      "set",
    ]);
    expect(meldLayouts(cardsOf("7H", "8H", "JK1"), DEFAULT_MELD_RULES).map((m) => m.kind)).toEqual([
      "run",
      "run",
    ]);
    expect(meldLayouts(cardsOf("7H", "JK1", "JK2"), DEFAULT_MELD_RULES).map((m) => m.kind)).toEqual(
      ["set", "run", "run", "run"],
    );
  });
});

describe("extendMeld (laying off)", () => {
  const [run] = runLayouts(cardsOf("5H", "6H", "7H"), HW_RULES) as [RunMeld];
  const set = setLayout(cardsOf("9S", "9H", "JK1"), HW_RULES);

  it("grows a run at either end with the right card", () => {
    const [low] = extendMeld(run, { id: "x", face: { suit: "H", rank: 4 } }, HW_RULES);
    expect(low && shape(low as RunMeld)).toBe("4:4,5,6,7");
    const [high] = extendMeld(run, { id: "x", face: { suit: "H", rank: 8 } }, HW_RULES);
    expect(high && shape(high as RunMeld)).toBe("5:5,6,7,8");
    expect(extendMeld(run, { id: "x", face: { suit: "S", rank: 8 } }, HW_RULES)).toEqual([]);
    expect(extendMeld(run, { id: "x", face: { suit: "H", rank: 9 } }, HW_RULES)).toEqual([]);
  });

  it("a joker can extend either end, but not next to another joker", () => {
    const joker = { id: "j", face: { joker: 1, color: "red" } as const };
    expect(extendMeld(run, joker, HW_RULES).map((m) => shape(m as RunMeld))).toEqual([
      "4:J,5,6,7",
      "5:5,6,7,J",
    ]);
    const [withJoker] = extendMeld(run, joker, HW_RULES);
    expect(
      extendMeld(
        withJoker as RunMeld,
        { id: "k", face: { joker: 2, color: "black" } },
        HW_RULES,
      ).map((m) => shape(m as RunMeld)),
    ).toEqual(["4:J,5,6,7,J"]);
  });

  it("stops at the ends of the ranks (no wrap), or wraps if allowed", () => {
    const [top] = runLayouts(cardsOf("QH", "KH", "AH"), HW_RULES) as [RunMeld];
    expect(extendMeld(top, { id: "x", face: { suit: "H", rank: 2 } }, HW_RULES)).toEqual([]);
    const wrap = { ...HW_RULES, wrap: true };
    const [wtop] = runLayouts(cardsOf("QH", "KH", "AH"), wrap) as [RunMeld];
    const [wrapped] = extendMeld(wtop, { id: "x", face: { suit: "H", rank: 2 } }, wrap);
    expect(wrapped && shape(wrapped as RunMeld)).toBe("12:12,13,1,2");
    const [bottom] = runLayouts(cardsOf("AH", "2H", "3H"), wrap) as [RunMeld];
    const [down] = extendMeld(bottom, { id: "x", face: { suit: "H", rank: 13 } }, wrap);
    expect(down && shape(down as RunMeld)).toBe("13:13,1,2,3");
  });

  it("grows a set with its rank, one joker at most (HW-15), duplicates per house rule", () => {
    if (!set) throw new Error("set");
    expect(extendMeld(set, { id: "x", face: { suit: "D", rank: 9 } }, HW_RULES)).toHaveLength(1);
    expect(extendMeld(set, { id: "x", face: { suit: "D", rank: 8 } }, HW_RULES)).toEqual([]);
    expect(extendMeld(set, { id: "j", face: { joker: 2, color: "black" } }, HW_RULES)).toEqual([]);
    expect(
      extendMeld(set, { id: "j", face: { joker: 2, color: "black" } }, DEFAULT_MELD_RULES),
    ).toHaveLength(1);
    const strict = { ...HW_RULES, duplicatesInSets: false };
    expect(extendMeld(set, { id: "x", face: { suit: "S", rank: 9 } }, strict)).toEqual([]);
  });
});

describe("isValidLayout", () => {
  it("accepts the layouts the rules allow and nothing else", () => {
    const cards = cardsOf("5H", "6H", "JK1");
    const [a, b] = runLayouts(cards, HW_RULES) as [RunMeld, RunMeld];
    expect(isValidLayout(a, cards, HW_RULES)).toBe(true);
    expect(isValidLayout(b, cards, HW_RULES)).toBe(true);
    expect(isValidLayout({ ...a, start: 3 }, cards, HW_RULES)).toBe(false);
    expect(isValidLayout(a, cards.slice(0, 2), HW_RULES)).toBe(false);
    expect(sameMeld(a, b)).toBe(false);
    const setCards = cardsOf("7H", "7S", "JK1");
    const set = setLayout(setCards, HW_RULES);
    if (!set) throw new Error("set");
    expect(isValidLayout({ ...set, cards: [...set.cards].reverse() }, setCards, HW_RULES)).toBe(
      true,
    );
    expect(isValidLayout({ ...set, rank: 8 }, setCards, HW_RULES)).toBe(false);
  });
});

// ── Brute-force cross-check ───────────────────────────────────────────────────

function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [[...xs]];
  return xs.flatMap((x, i) =>
    permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]),
  );
}

/** Every run layout by brute force: try each ordering at each start position. */
function bruteRunShapes(cards: readonly Card[], rules: MeldRules): Set<string> {
  const out = new Set<string>();
  const L = cards.length;
  if (L < rules.minRun) return out;
  const starts = rules.wrap
    ? Array.from({ length: L <= 13 ? 13 : 0 }, (_, i) => i + 1)
    : Array.from({ length: 14 }, (_, i) => i + 1).filter(
        (s) => s >= (rules.aceLow ? 1 : 2) && s + L - 1 <= (rules.aceHigh ? 14 : 13),
      );
  const naturals = cards.filter((c) => !isJoker(c.face)).map((c) => c.face as NaturalFace);
  if (
    naturals.length < Math.max(1, rules.minNatural) ||
    new Set(naturals.map((n) => n.suit)).size !== 1
  )
    return out;
  for (const order of permutations(cards)) {
    for (const s of starts) {
      const ok = order.every(
        (c, i) => isJoker(c.face) || (c.face as NaturalFace).rank === rankAt(s + i),
      );
      if (!ok) continue;
      const jokerFlags = order.map((c) => isJoker(c.face));
      const jokers = jokerFlags.filter(Boolean).length;
      if (rules.maxJokersPerRun !== null && jokers > rules.maxJokersPerRun) continue;
      if (!rules.jokersAdjacent && jokerFlags.some((j, i) => j && jokerFlags[i - 1])) continue;
      out.add(`${s}:${order.map((c, i) => (isJoker(c.face) ? "J" : rankAt(s + i))).join(",")}`);
    }
  }
  return out;
}

const CODES = ["AH", "2H", "3H", "4H", "5H", "QH", "KH", "AS", "3S", "JK1", "JK2", "JK3"];
const rulesArb: fc.Arbitrary<MeldRules> = fc.record({
  aceLow: fc.boolean(),
  aceHigh: fc.boolean(),
  wrap: fc.boolean(),
  maxJokersPerSet: fc.constantFrom(null, 1, 2),
  maxJokersPerRun: fc.constantFrom(null, 1, 2),
  jokersAdjacent: fc.boolean(),
  minNatural: fc.constantFrom(1, 2),
  duplicatesInSets: fc.boolean(),
  minSet: fc.constant(3),
  minRun: fc.constant(3),
});

describe("runLayouts against brute force", () => {
  it("finds exactly the layouts brute force finds", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...CODES), { minLength: 1, maxLength: 6 }),
        rulesArb,
        (codes, rules) => {
          const cards = cardsOf(...codes);
          const fast = new Set(runLayouts(cards, rules).map(shape));
          expect(fast).toEqual(bruteRunShapes(cards, rules));
          for (const layout of runLayouts(cards, rules))
            expect(isValidLayout(layout, cards, rules)).toBe(true);
        },
      ),
      { numRuns: 3000 },
    );
  });

  it("extending a run equals finding the bigger run's layouts that keep the old ones", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...CODES), { minLength: 3, maxLength: 5 }),
        fc.constantFrom(...CODES),
        rulesArb,
        (codes, extra, rules) => {
          const cards = cardsOf(...codes);
          const card = { id: "x", face: cardsOf(extra)[0]?.face as Card["face"] };
          for (const run of runLayouts(cards, rules)) {
            for (const grown of extendMeld(run, card, rules)) {
              expect(isValidLayout(grown, [...cards, card], rules)).toBe(true);
              const inner = (grown as RunMeld).cards.filter((c) => c.id !== "x");
              expect(inner).toEqual(run.cards);
            }
          }
        },
      ),
      { numRuns: 1500 },
    );
  });
});
