import { describe, expect, it } from "vitest";
import { cardsOf } from "./cards";
import { matches, playable } from "./shedding";
import { ledSuit, legalFollow, type TrickPlay, trickWinner } from "./tricks";

const trick = (...codes: string[]): TrickPlay[] =>
  cardsOf(...codes).map((card, i) => ({ player: `p${i + 1}`, card }));

describe("tricks", () => {
  it("the led suit is the first natural card's suit", () => {
    expect(ledSuit([])).toBeNull();
    expect(ledSuit(trick("JK1", "7H"))).toBe("H");
  });

  it("must follow suit when possible (R-HJ-FOLLOW, R-PL-PLAY)", () => {
    const hand = cardsOf("2H", "KS", "9H", "JK1");
    expect(legalFollow(hand, "H").map((c) => c.id)).toEqual(["c1", "c3"]);
    expect(legalFollow(hand, "D")).toHaveLength(4);
    expect(legalFollow(hand, null)).toHaveLength(4);
  });

  it("the highest card of the led suit wins; ace high; other suits never win", () => {
    expect(trickWinner(trick("9H", "KH", "AS", "2H"))).toBe("p2");
    expect(trickWinner(trick("9H", "AH", "KH"))).toBe("p2");
  });

  it("trumps beat the led suit", () => {
    expect(trickWinner(trick("9H", "2S", "AH"), "S")).toBe("p2");
    expect(trickWinner(trick("9H", "2S", "5S"), "S")).toBe("p3");
  });

  it("between equal cards (two decks) the first played wins (R-HJ-3/5)", () => {
    expect(trickWinner(trick("QH", "KH", "KH"))).toBe("p2");
  });

  it("jokers never win, and a trick without naturals is an error", () => {
    expect(trickWinner(trick("JK1", "5H", "3H"))).toBe("p2");
    expect(() => trickWinner(trick("JK1"))).toThrow(RangeError);
  });
});

describe("shedding (R-VA-PLAY, R-VA-EIGHT)", () => {
  const top = { suit: "H", rank: 9 } as const;
  it("matches suit or rank", () => {
    expect(matches({ suit: "H", rank: 2 }, top)).toBe(true);
    expect(matches({ suit: "S", rank: 9 }, top)).toBe(true);
    expect(matches({ suit: "S", rank: 2 }, top)).toBe(false);
  });

  it("wild ranks match anything; a named suit replaces the top card's suit", () => {
    expect(matches({ suit: "S", rank: 8 }, top, { wildRanks: [8] })).toBe(true);
    expect(matches({ suit: "C", rank: 9 }, { suit: "S", rank: 8 }, { namedSuit: "D" })).toBe(false);
    expect(matches({ suit: "D", rank: 2 }, { suit: "S", rank: 8 }, { namedSuit: "D" })).toBe(true);
  });

  it("jokers are left to the game", () => {
    expect(matches({ joker: 1, color: "red" }, top)).toBe(false);
    expect(matches({ suit: "H", rank: 2 }, { joker: 1, color: "red" })).toBe(false);
  });

  it("lists playable cards", () => {
    expect(
      playable(cardsOf("2H", "2S", "9C", "8D"), top, { wildRanks: [8] }).map((c) => c.id),
    ).toEqual(["c1", "c3", "c4"]);
  });
});
