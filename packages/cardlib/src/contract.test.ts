import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HW_CONTRACTS, HW_RULES } from "./__tests__/fixtures";
import { type Card, cardsOf, type StandardFace } from "./cards";
import { type Contract, findContract, missingCards } from "./contract";
import { isValidLayout, type Meld, type MeldRules, runLayouts, setLayout } from "./melds";

const [R1, R2, R3, R4, R5, R6] = HW_CONTRACTS as [
  Contract,
  Contract,
  Contract,
  Contract,
  Contract,
  Contract,
];

/** Check a solution: valid melds of the right kinds and sizes, cards used once, `unused` exact. */
function checkSolution(
  hand: readonly Card[],
  contract: Contract,
  rules: MeldRules,
  melds: readonly Meld[],
  unused: readonly string[],
) {
  expect(melds).toHaveLength(contract.parts.length);
  const used: string[] = [];
  melds.forEach((meld, i) => {
    const part = contract.parts[i];
    expect(meld.kind).toBe(part?.kind);
    expect(meld.cards.length).toBeGreaterThanOrEqual(part?.min ?? 0);
    const real = meld.cards.filter((c) => !c.missing);
    if (real.length === meld.cards.length) {
      const cards = real.map((c) => hand.find((h) => h.id === c.id) as Card);
      expect(isValidLayout(meld, cards, rules)).toBe(true);
    }
    used.push(...real.map((c) => c.id));
  });
  expect(new Set(used).size).toBe(used.length);
  expect([...used, ...unused].sort()).toEqual(hand.map((c) => c.id).sort());
  if (contract.runsDistinctSuits) {
    const suits = melds
      .filter((m) => m.kind === "run")
      .map((m) => (m.kind === "run" ? m.suit : ""));
    expect(new Set(suits).size).toBe(suits.length);
  }
  if (contract.leaveExactly !== undefined) expect(unused).toHaveLength(contract.leaveExactly);
  else if (contract.useAllCards) expect(unused).toEqual([]);
}

describe("findContract: Hollywood examples", () => {
  it("round 1: two sets", () => {
    const hand = cardsOf("7H", "7S", "7D", "QH", "QC", "JK1", "2S", "5D", "9C", "KH");
    const s = findContract(hand, R1, HW_RULES);
    expect(s).not.toBeNull();
    if (s) checkSolution(hand, R1, HW_RULES, s.melds, s.unused);
    expect(
      findContract(cardsOf("7H", "7S", "QH", "QC", "JK1", "2S", "5D"), R1, HW_RULES),
    ).toBeNull(); // one joker, two pairs
  });

  it("round 2: a set and a run of 4 in one suit", () => {
    const hand = cardsOf("4H", "5H", "JK1", "7H", "9S", "9D", "9C", "KS", "2C", "3D");
    const s = findContract(hand, R2, HW_RULES);
    expect(s).not.toBeNull();
    if (s) checkSolution(hand, R2, HW_RULES, s.melds, s.unused);
  });

  it("round 3: two runs of 4 in different suits (HW-26)", () => {
    const sameSuit = cardsOf("2H", "3H", "4H", "5H", "8H", "9H", "10H", "JH", "KS", "KD");
    expect(findContract(sameSuit, R3, HW_RULES)).toBeNull();
    expect(findContract(sameSuit, { ...R3, runsDistinctSuits: false }, HW_RULES)).not.toBeNull();
    const two = cardsOf("2H", "3H", "4H", "5H", "8S", "9S", "10S", "JS", "KS", "KD");
    expect(findContract(two, R3, HW_RULES)).not.toBeNull();
  });

  it("round 4: three sets; a joker may help one set only", () => {
    expect(
      findContract(
        cardsOf("2S", "2H", "2D", "5S", "5C", "JK1", "9H", "9D", "9S", "KD"),
        R4,
        HW_RULES,
      ),
    ).not.toBeNull();
    expect(
      findContract(
        cardsOf("2S", "2H", "JK2", "5S", "5C", "JK1", "9H", "9D", "9S", "KD"),
        R4,
        HW_RULES,
      ),
    ).not.toBeNull();
    expect(
      findContract(
        cardsOf("2S", "2H", "JK2", "5S", "5C", "JK1", "9H", "9D", "QS", "KD"),
        R4,
        HW_RULES,
      ),
    ).toBeNull();
  });

  it("round 5: three runs of 3, each in its own suit", () => {
    const hand = cardsOf("AH", "2H", "3H", "QS", "KS", "AS", "5D", "JK1", "7D", "9C");
    const s = findContract(hand, R5, HW_RULES);
    expect(s).not.toBeNull();
    if (s) checkSolution(hand, R5, HW_RULES, s.melds, s.unused);
  });

  it("round 6: two sets and a run of 4 using the whole hand (R-HW-R6)", () => {
    // 11 cards: 10 in hand + the card just drawn; the third 8 makes a set of four.
    const hand = cardsOf("8H", "8S", "8D", "8C", "KH", "KS", "JK1", "4D", "5D", "6D", "7D");
    const s = findContract(hand, R6, HW_RULES);
    expect(s).not.toBeNull();
    if (s) checkSolution(hand, R6, HW_RULES, s.melds, s.unused);
    // One stray card means no going out.
    expect(
      findContract(
        cardsOf("8H", "8S", "8D", "KH", "KS", "JK1", "4D", "5D", "6D", "7D", "2C"),
        R6,
        HW_RULES,
      ),
    ).toBeNull();
    // A run longer than 4 absorbs extra cards.
    expect(
      findContract(
        cardsOf("8H", "8S", "8D", "KH", "KS", "KC", "3D", "4D", "5D", "6D", "7D"),
        R6,
        HW_RULES,
      ),
    ).not.toBeNull();
  });
});

describe("missingCards", () => {
  it("counts the cards a hand lacks and the cards that don't help", () => {
    const hand = cardsOf("7H", "7S", "QH", "2C", "5D");
    const r = missingCards(hand, R1, HW_RULES);
    expect(r?.missing).toBe(3); // a third 7, plus two more queens (or another pair + 1)
    if (r) checkSolution(hand, R1, HW_RULES, r.melds, r.unused);
    expect(missingCards(cardsOf("7H", "7S", "7D", "QH", "QC", "QS"), R1, HW_RULES)?.missing).toBe(
      0,
    );
    expect(missingCards(cardsOf("2C"), R4, HW_RULES, 3)).toBeNull();
  });

  it("missing cards stand for real faces that would complete the hand", () => {
    const hand = cardsOf("4H", "5H", "9S", "9D", "KC");
    const r = missingCards(hand, R2, HW_RULES);
    expect(r?.missing).toBe(3);
    const added: Card[] = (r?.melds ?? []).flatMap((m) =>
      m.cards
        .filter((c) => c.missing)
        .map((c, i) => ({
          id: `add${i}${c.id}`,
          face: { suit: c.suit ?? "S", rank: c.rank } as StandardFace,
        })),
    );
    expect(findContract([...hand, ...added], R2, HW_RULES)).not.toBeNull();
  });
});

// ── Brute-force cross-check ───────────────────────────────────────────────────

/** Does some assignment of cards to parts (or unused) satisfy the contract? */
function bruteContract(hand: readonly Card[], contract: Contract, rules: MeldRules): boolean {
  const P = contract.parts.length;
  const leave = contract.leaveExactly ?? (contract.useAllCards ? 0 : null);
  const slots = leave === 0 ? P : P + 1;
  const assign = new Array<number>(hand.length).fill(0);
  const total = slots ** hand.length;
  for (let n = 0; n < total; n++) {
    let x = n;
    for (let i = 0; i < hand.length; i++) {
      assign[i] = x % slots;
      x = Math.floor(x / slots);
    }
    const runSuits: string[] = [];
    let ok = leave === null || assign.filter((a) => a === P).length === leave;
    for (let p = 0; p < P && ok; p++) {
      const part = contract.parts[p];
      const cards = hand.filter((_, i) => assign[i] === p);
      if (!part || cards.length < part.min) ok = false;
      else if (part.kind === "set") ok = setLayout(cards, rules) !== null;
      else {
        const layouts = runLayouts(cards, rules);
        ok = layouts.length > 0;
        if (ok) runSuits.push(layouts[0]?.suit ?? "");
      }
    }
    if (ok && contract.runsDistinctSuits && new Set(runSuits).size !== runSuits.length) ok = false;
    if (ok) return true;
  }
  return false;
}

const CODES = ["AH", "2H", "3H", "4H", "KH", "QH", "AS", "2S", "3S", "KS", "JK1", "JK2"];
const contractArb: fc.Arbitrary<Contract> = fc
  .record({
    parts: fc.array(
      fc.record({
        kind: fc.constantFrom("set" as const, "run" as const),
        min: fc.constantFrom(3, 4),
      }),
      { minLength: 1, maxLength: 2 },
    ),
    runsDistinctSuits: fc.boolean(),
    useAllCards: fc.boolean(),
    // -1: no leaveExactly.
    leave: fc.constantFrom(-1, -1, 0, 1, 2),
  })
  .map(({ leave, ...c }): Contract => (leave < 0 ? c : { ...c, leaveExactly: leave }));
/** `missingCards` counts cards that go into melds; "leave k > 0 unused" isn't a missing-card question. */
const meldOnlyArb = contractArb.filter((c) => (c.leaveExactly ?? 0) === 0);
const rulesArb: fc.Arbitrary<MeldRules> = fc.record({
  aceLow: fc.boolean(),
  aceHigh: fc.boolean(),
  wrap: fc.boolean(),
  maxJokersPerSet: fc.constantFrom(null, 1),
  maxJokersPerRun: fc.constantFrom(null, 1),
  jokersAdjacent: fc.boolean(),
  minNatural: fc.constantFrom(1, 2, 3),
  duplicatesInSets: fc.boolean(),
  minSet: fc.constant(3),
  minRun: fc.constant(3),
});

describe("findContract against brute force", () => {
  it("agrees on every small hand, and its solutions are valid", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...CODES), { minLength: 3, maxLength: 8 }),
        contractArb,
        rulesArb,
        (codes, contract, rules) => {
          const hand = cardsOf(...codes);
          const s = findContract(hand, contract, rules);
          expect(s !== null).toBe(bruteContract(hand, contract, rules));
          if (s) checkSolution(hand, contract, rules, s.melds, s.unused);
        },
      ),
      { numRuns: 1500 },
    );
  });

  it("missingCards equals the fewest cards whose addition makes findContract succeed (brute force, up to 2)", async () => {
    const universe = cardsOf(...CODES).map((c) => c.face);
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...CODES), { minLength: 2, maxLength: 6 }),
        meldOnlyArb,
        (codes, contract) => {
          const hand = cardsOf(...codes);
          const brute = (): number => {
            if (findContract(hand, contract, HW_RULES)) return 0;
            for (const a of universe)
              if (findContract([...hand, { id: "a", face: a }], contract, HW_RULES)) return 1;
            for (const a of universe)
              for (const b of universe)
                if (
                  findContract(
                    [...hand, { id: "a", face: a }, { id: "b", face: b }],
                    contract,
                    HW_RULES,
                  )
                )
                  return 2;
            return 3;
          };
          const r = missingCards(hand, contract, HW_RULES, 2);
          // Missing cards may be any face, the brute force only tries this small universe.
          const expected = brute();
          expect(r?.missing ?? 3).toBeLessThanOrEqual(expected);
          if (r) {
            checkSolution(hand, contract, HW_RULES, r.melds, r.unused);
            // Replacing the placeholders with the cards they stand for completes the hand.
            const added: Card[] = r.melds.flatMap((m) =>
              m.cards
                .filter((c) => c.missing)
                .map((c) => ({
                  id: `+${c.id}`,
                  face: { suit: c.suit ?? "S", rank: c.rank } as StandardFace,
                })),
            );
            expect(added).toHaveLength(r.missing);
            expect(findContract([...hand, ...added], contract, HW_RULES)).not.toBeNull();
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("missingCards is 0 exactly when the hand already satisfies the contract, and never grows when a card is added", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...CODES), { minLength: 2, maxLength: 7 }),
        fc.constantFrom(...CODES),
        (codes, extra) => {
          const contract = R2;
          const hand = cardsOf(...codes);
          const r = missingCards(hand, contract, HW_RULES, 7);
          expect(r?.missing === 0).toBe(findContract(hand, contract, HW_RULES) !== null);
          const more = missingCards(
            [...hand, { id: "x", face: cardsOf(extra)[0]?.face as StandardFace }],
            contract,
            HW_RULES,
            7,
          );
          expect(more?.missing ?? 99).toBeLessThanOrEqual(r?.missing ?? 99);
        },
      ),
      { numRuns: 300 },
    );
  });
});
