import { describe, expect, it } from "vitest";
import {
  asFace,
  cardName,
  cardsOf,
  colorOf,
  isJoker,
  isNatural,
  parseCard,
  rankLabel,
  rankValue,
  sameFace,
  sortCards,
  standardDeck,
  suitColor,
  suitSymbol,
} from "./cards";

describe("standardDeck", () => {
  it("builds 52 cards per pack plus jokers in alternating colours", () => {
    expect(standardDeck()).toHaveLength(52);
    const hollywood = standardDeck({ decks: 2, jokers: 5 });
    expect(hollywood).toHaveLength(109);
    const jokers = hollywood.filter(isJoker);
    expect(jokers.map((j) => j.color)).toEqual(["red", "black", "red", "black", "red"]);
    expect(new Set(standardDeck().map((f) => JSON.stringify(f))).size).toBe(52);
  });

  it("rejects bad options", () => {
    expect(() => standardDeck({ decks: 0 })).toThrow(RangeError);
    expect(() => standardDeck({ jokers: -1 })).toThrow(RangeError);
    expect(() => standardDeck({ decks: 1.5 })).toThrow(RangeError);
  });
});

describe("names and parsing", () => {
  it("names cards", () => {
    expect(cardName({ suit: "H", rank: 7 })).toBe("7♥");
    expect(cardName({ suit: "S", rank: 1 })).toBe("A♠");
    expect(cardName({ suit: "C", rank: 10 })).toBe("10♣");
    expect(cardName({ joker: 2, color: "black" })).toBe("Joker 2");
    expect(rankLabel(12)).toBe("Q");
    expect(suitSymbol("D")).toBe("♦");
  });

  it("parses codes and rejects junk", () => {
    expect(parseCard("10S")).toEqual({ suit: "S", rank: 10 });
    expect(parseCard("AD")).toEqual({ suit: "D", rank: 1 });
    expect(parseCard("KC")).toEqual({ suit: "C", rank: 13 });
    expect(parseCard("JK1")).toEqual({ joker: 1, color: "red" });
    expect(parseCard("JK2")).toEqual({ joker: 2, color: "black" });
    for (const bad of ["1S", "11H", "7X", "JK0", "", "JK"])
      expect(() => parseCard(bad)).toThrow(RangeError);
    expect(cardsOf("7H", "JK1").map((c) => c.id)).toEqual(["c1", "c2"]);
  });

  it("narrows engine faces", () => {
    expect(asFace({ suit: "H", rank: 3 })).toEqual({ suit: "H", rank: 3 });
    expect(asFace({ joker: 1, color: "red" })).toEqual({ joker: 1, color: "red" });
    for (const bad of [null, 3, { suit: "X", rank: 3 }, { suit: "H", rank: 14 }, { joker: 1 }])
      expect(() => asFace(bad)).toThrow(RangeError);
  });
});

describe("colours, ranks and comparison", () => {
  it("knows colours", () => {
    expect(suitColor("H")).toBe("red");
    expect(suitColor("C")).toBe("black");
    expect(colorOf({ joker: 1, color: "red" })).toBe("red");
    expect(colorOf({ suit: "S", rank: 2 })).toBe("black");
    expect(isNatural({ suit: "S", rank: 2 })).toBe(true);
  });

  it("ranks the ace high or low", () => {
    expect(rankValue(1)).toBe(14);
    expect(rankValue(1, false)).toBe(1);
    expect(rankValue(13)).toBe(13);
  });

  it("compares faces", () => {
    expect(sameFace({ suit: "H", rank: 3 }, { suit: "H", rank: 3 })).toBe(true);
    expect(sameFace({ suit: "H", rank: 3 }, { suit: "D", rank: 3 })).toBe(false);
    expect(sameFace({ joker: 1, color: "red" }, { joker: 1, color: "red" })).toBe(true);
    expect(sameFace({ joker: 1, color: "red" }, { suit: "H", rank: 3 })).toBe(false);
  });
});

describe("sortCards", () => {
  const hand = cardsOf("KH", "JK1", "2S", "AH", "2H", "2S");
  const names = (cs: typeof hand) => cs.map((c) => cardName(c.face));

  it("sorts by suit then rank, jokers last, stable for equal cards", () => {
    const sorted = sortCards(hand);
    expect(names(sorted)).toEqual(["2♠", "2♠", "2♥", "K♥", "A♥", "Joker 1"]);
    expect(sorted.slice(0, 2).map((c) => c.id)).toEqual(["c3", "c6"]);
  });

  it("sorts by rank, with the ace low if asked, and a custom suit order", () => {
    expect(names(sortCards(hand, { by: "rank" }))).toEqual([
      "2♠",
      "2♠",
      "2♥",
      "K♥",
      "A♥",
      "Joker 1",
    ]);
    expect(
      names(sortCards(hand, { by: "rank", aceHigh: false, suitOrder: ["H", "S", "D", "C"] })),
    ).toEqual(["A♥", "2♥", "2♠", "2♠", "K♥", "Joker 1"]);
  });
});
