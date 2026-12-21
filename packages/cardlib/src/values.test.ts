import { describe, expect, it } from "vitest";
import { cardsOf } from "./cards";
import { cardValue, handValue, valueTable } from "./values";

describe("value tables", () => {
  // Hollywood's penalties (R-HW-OUT): A 15, 2–9 5, 10–K 10, joker 25.
  const hollywood = valueTable({ 1: 15, "2-9": 5, "10-13": 10 }, { joker: 25 });

  it("look up ranks, jokers and the default", () => {
    expect(cardValue({ suit: "H", rank: 1 }, hollywood)).toBe(15);
    expect(cardValue({ suit: "H", rank: 9 }, hollywood)).toBe(5);
    expect(cardValue({ suit: "H", rank: 12 }, hollywood)).toBe(10);
    expect(cardValue({ joker: 1, color: "red" }, hollywood)).toBe(25);
    const sparse = valueTable({ 8: 25 }, { other: 5 });
    expect(cardValue({ suit: "S", rank: 3 }, sparse)).toBe(5);
    expect(cardValue({ joker: 1, color: "red" }, sparse)).toBe(0);
  });

  it("sum a hand", () => {
    expect(handValue(cardsOf("AS", "5H", "KD", "JK1"), hollywood)).toBe(55);
    expect(handValue([], hollywood)).toBe(0);
  });

  it("reject bad ranges", () => {
    for (const bad of ["0", "14", "5-3", "x", "2-"])
      expect(() => valueTable({ [bad]: 1 })).toThrow(RangeError);
  });
});
