/** Vändåtta rules (docs/rules/vandatta/RULES_SPEC.md), one `describe` per rule ID. */
import { parseCard } from "@cards/cardlib";
import { cardProblems, type GameState, type Json, type PlayerId, viewFor } from "@cards/engine";
import { describe, expect, it } from "vitest";
import { points } from ".";
import {
  act,
  codesOf,
  names,
  newGame,
  playCodes,
  playOut,
  playStep,
  refused,
  registry,
  rig,
  step,
} from "./__tests__/harness";

/** A table with bo in turn; `suit` sets the suit to follow (default: the top card's). */
function table(
  zones: Record<string, string[] | number>,
  opts: Parameters<typeof rig>[2] & { suit?: string; players?: number } = {},
  houseRules: Record<string, Json> = {},
): GameState {
  const base = newGame(opts.players ?? 3, houseRules);
  const filler: Record<string, number> = {};
  for (const p of base.seatOrder) filler[`hand:${p}`] = 3;
  const s = rig(base, { ...filler, ...zones }, { turn: "bo", ...opts });
  s.data["suit"] = opts.suit ?? null;
  return s;
}
const total = (s: GameState, p: PlayerId) => s.players[p]?.score ?? 0;
const handOf = (s: GameState, p: PlayerId) => codesOf(s, `hand:${p}`);

describe("R-VA-SETUP", () => {
  it("deals 7 cards each from one pack for 2–5 players, and turns one card", () => {
    const s = newGame(3);
    for (const p of s.seatOrder) expect(handOf(s, p)).toHaveLength(7);
    expect(Object.keys(s.cards)).toHaveLength(52);
    expect(s.zones["discard"]?.cards.length).toBeGreaterThanOrEqual(1);
    expect(s.turn).toBe("bo"); // Left of the dealer, anna.
  });

  it("uses two packs for 6–8 players, or always with `decks: two`; jokers come with each pack", () => {
    expect(Object.keys(newGame(6).cards)).toHaveLength(104);
    expect(Object.keys(newGame(3, { decks: "two" }).cards)).toHaveLength(104);
    expect(Object.keys(newGame(3, { jokers: true }).cards)).toHaveLength(54);
    expect(Object.keys(newGame(8, { jokers: true }).cards)).toHaveLength(108);
  });
});

describe("R-VA-FIRST", () => {
  it("a first 8 goes back into the stock and a new card is turned", () => {
    for (let i = 0; i < 40; i++) {
      const s = newGame(3, {}, `first-${i}`);
      const pile = codesOf(s, "discard");
      expect(pile).toHaveLength(1);
      expect(pile[0]?.startsWith("8")).toBe(false);
    }
  });

  it("a first ace stays and every player draws one; with `none` an 8 stays and sets its suit", () => {
    let sawAce = false;
    let sawEight = false;
    for (let i = 0; i < 200 && !(sawAce && sawEight); i++) {
      const s = newGame(3, {}, `first-${i}`);
      if (codesOf(s, "discard")[0]?.startsWith("A")) {
        sawAce = true;
        for (const p of s.seatOrder) expect(handOf(s, p)).toHaveLength(8);
      }
      const t = newGame(3, { firstCardSpecial: "none" }, `first-${i}`);
      const top = codesOf(t, "discard")[0] as string;
      if (top.startsWith("8")) {
        sawEight = true;
        expect(t.data["suit"]).toBe(top.at(-1));
      }
      if (top.startsWith("A")) for (const p of t.seatOrder) expect(handOf(t, p)).toHaveLength(7);
    }
    expect(sawAce && sawEight).toBe(true);
  });
});

describe("R-VA-PLAY", () => {
  it("same suit or same rank; a same-rank card changes the suit", () => {
    let s = table({ discard: ["5H"], "hand:bo": ["9H", "5S", "KC", "2D"] });
    expect(playCodes(s, "bo").sort()).toEqual(["5S", "9H"]);
    expect(refused(s, playStep(s, "bo", ["KC"]))).toBe("INVALID_PAYLOAD");
    s = act(s, playStep(s, "bo", ["5S"])).state;
    expect(s.data["suit"]).toBe("S");
    expect(s.turn).toBe("cia");
  });
});

describe("R-VA-MULTI", () => {
  it("several of one rank: the first must fit, the last sets the suit", () => {
    const s = table({ discard: ["9H"], "hand:bo": ["5H", "5S", "5C", "KD"] });
    const codes = playCodes(s, "bo");
    expect(codes).toContain("5H");
    expect(codes).toContain("5H+5S");
    expect(codes).toContain("5H+5C+5S");
    expect(codes).toContain("5H+5S+5C");
    expect(codes.some((c) => c.startsWith("5S"))).toBe(false); // 5S doesn't fit 9H.
    const after = act(s, playStep(s, "bo", ["5H", "5S", "5C"])).state;
    expect(after.data["suit"]).toBe("C");
    expect(handOf(after, "bo")).toEqual(["KD"]);
  });

  it("`multiPlay` off: one card at a time", () => {
    const s = table({ discard: ["9H"], "hand:bo": ["5H", "5S", "KD"] }, {}, { multiPlay: false });
    expect(playCodes(s, "bo")).toEqual(["5H"]);
  });
});

describe("R-VA-DRAW", () => {
  it("draw up to three cards, play as soon as one fits; after three, pass", () => {
    let s = table(
      { discard: ["9H"], "hand:bo": ["2C", "3C"] },
      { stock: ["4C", "5C", "6C", "7H"] },
    );
    expect(names(s, "bo")).toEqual(["draw"]);
    for (let i = 0; i < 3; i++) s = act(s, step("bo", "draw")).state;
    expect(handOf(s, "bo")).toHaveLength(5);
    expect(names(s, "bo")).toEqual(["pass"]);
    s = act(s, step("bo", "pass")).state;
    expect(s.turn).toBe("cia");
  });

  it("`voluntaryDraw`: drawing with a play in hand is allowed, and so is passing after three", () => {
    let s = table({ discard: ["9H"], "hand:bo": ["2H", "3C"] }, { stock: ["4C", "5C", "6C"] });
    expect(names(s, "bo")).toEqual(["play", "draw"]);
    for (let i = 0; i < 3; i++) s = act(s, step("bo", "draw")).state;
    expect(names(s, "bo")).toEqual(["play", "pass"]);
    const strict = table(
      { discard: ["9H"], "hand:bo": ["2H", "3C"] },
      { stock: ["4C"] },
      { voluntaryDraw: false },
    );
    expect(names(strict, "bo")).toEqual(["play"]);
  });

  it("a drawn card that fits may be played at once", () => {
    let s = table({ discard: ["9H"], "hand:bo": ["2C", "3C"] }, { stock: ["7H"] });
    s = act(s, step("bo", "draw")).state;
    expect(playCodes(s, "bo")).toEqual(["7H"]);
  });
});

describe("R-VA-RESHUFFLE", () => {
  it("an empty stock is remade from the discard pile under its top card", () => {
    let s = table(
      { discard: ["2S", "3S", "4S", "9H"], "hand:bo": ["2C"] },
      { stockSize: 0, rest: "hand:dan", players: 4 },
    );
    expect(s.zones["stock"]?.cards).toHaveLength(0);
    const r = act(s, step("bo", "draw"));
    s = r.state;
    expect(r.events.some((e) => e.type === "reshuffled")).toBe(true);
    expect(codesOf(s, "discard")).toEqual(["9H"]);
    expect(handOf(s, "bo")).toHaveLength(2);
    expect(s.zones["stock"]?.cards).toHaveLength(2);
  });
});

describe("R-VA-STUCK", () => {
  it("everyone passes with nothing to draw: the deal ends and everyone scores their hand", () => {
    let s = table(
      { discard: ["9H"], "hand:anna": ["2C"], "hand:bo": ["3C"], "hand:cia": ["4C"] },
      { stockSize: 0, rest: "hand:anna" },
    );
    const before = handOf(s, "anna").length;
    expect(before).toBeGreaterThan(1);
    expect(names(s, "bo")).toEqual(["pass"]);
    s = act(s, step("bo", "pass")).state;
    s = act(s, step("cia", "pass")).state;
    const r = act(s, step("anna", "pass"));
    expect(r.events.some((e) => e.type === "stuck")).toBe(true);
    expect(r.state.round).toBe(2);
    expect(total(r.state, "bo")).toBe(5);
    expect(total(r.state, "cia")).toBe(5);
  });
});

describe("R-VA-EIGHT", () => {
  it("an 8 goes on anything, names the suit, and the next player follows it with an ordinary card", () => {
    let s = table({
      discard: ["KC"],
      "hand:bo": ["8D", "4S"],
      "hand:cia": ["5H", "8S", "AH", "QC", "9H"],
    });
    expect(playCodes(s, "bo").filter((c) => !c.endsWith("!"))).toEqual([
      "8D>S",
      "8D>H",
      "8D>D",
      "8D>C",
    ]);
    s = act(s, playStep(s, "bo", ["8D"], { suit: "H", call: true })).state;
    expect(s.data["suit"]).toBe("H");
    // No 8 on an 8, no ace on an 8; a club no longer fits.
    expect(playCodes(s, "cia").sort()).toEqual(["5H", "9H"]);
  });

  it("an 8 can't be the last card", () => {
    const s = table({ discard: ["KC"], "hand:bo": ["8D"] });
    expect(names(s, "bo")).toEqual(["draw"]);
  });
});

describe("R-VA-ACE", () => {
  it("an ace and its follow-up are one move; everyone else draws one", () => {
    let s = table({ discard: ["KH"], "hand:bo": ["AH", "4H", "4C", "9S"] });
    const codes = playCodes(s, "bo");
    expect(codes).toContain("AH+4H");
    expect(codes).toContain("AH+4H+4C");
    expect(codes.some((c) => c === "AH")).toBe(false);
    const sizes = { anna: handOf(s, "anna").length, cia: handOf(s, "cia").length };
    const r = act(s, playStep(s, "bo", ["AH", "4H", "4C"]));
    s = r.state;
    expect(handOf(s, "anna")).toHaveLength(sizes.anna + 1);
    expect(handOf(s, "cia")).toHaveLength(sizes.cia + 1);
    expect(handOf(s, "bo")).toEqual(["9S"]);
    expect(codesOf(s, "discard").slice(-3)).toEqual(["AH", "4H", "4C"]);
    expect(s.data["suit"]).toBe("C");
  });

  it("no ace without a follow-up of its suit, and none that would empty the hand", () => {
    expect(playCodes(table({ discard: ["KH"], "hand:bo": ["AH", "4C"] }), "bo")).toEqual([]);
    expect(playCodes(table({ discard: ["KH"], "hand:bo": ["AH", "4H"] }), "bo").sort()).toEqual([
      "4H",
      "4H!",
    ]);
  });
});

describe("R-VA-BLOCK", () => {
  it("nothing special on a first ace: no 8, no ace; an ordinary card of its suit", () => {
    const s = table({ discard: ["AS"], "hand:bo": ["8D", "AH", "AC", "5S", "5H"] });
    expect(playCodes(s, "bo").sort()).toEqual(["5S", "5S+5H"]);
  });
});

describe("R-VA-JOKER", () => {
  const jokers = { jokers: true };

  it("a red joker on red reverses the direction, and the suit stays", () => {
    let s = table({ discard: ["9H"], "hand:bo": ["JK1", "JK2", "2C"] }, {}, jokers);
    expect(playCodes(s, "bo")).toEqual(["JK1"]);
    s = act(s, playStep(s, "bo", ["JK1"])).state;
    expect(s.direction).toBe(-1);
    expect(s.turn).toBe("anna");
    expect(s.data["suit"]).toBe("H");
  });

  it("not on a joker, not after an 8, never the last card; with two players, play again", () => {
    const onJoker = table(
      { discard: ["9H", "JK1"], "hand:bo": ["JK2", "3H", "KC"] },
      { suit: "H" },
      jokers,
    );
    expect(playCodes(onJoker, "bo")).toEqual(["3H"]);
    const afterEight = table(
      { discard: ["8C"], "hand:bo": ["JK1", "3H", "KC"] },
      { suit: "H" },
      jokers,
    );
    expect(playCodes(afterEight, "bo")).toEqual(["3H"]);
    const last = table({ discard: ["9H"], "hand:bo": ["JK1"] }, {}, jokers);
    expect(playCodes(last, "bo")).toEqual([]);
    let two = table({ discard: ["9H"], "hand:bo": ["JK1", "2C", "3C"] }, { players: 2 }, jokers);
    two = act(two, playStep(two, "bo", ["JK1"])).state;
    expect(two.turn).toBe("bo");
    expect(two.direction).toBe(1);
  });
});

describe("R-VA-GOOUT", () => {
  it("you go out by playing your last ordinary cards; the deal is scored", () => {
    const s = table({
      discard: ["9H"],
      "hand:bo": ["5H"],
      "hand:anna": ["8S", "AC"],
      "hand:cia": ["KD", "2C"],
    });
    const r = act(s, playStep(s, "bo", ["5H"]));
    expect(r.events.some((e) => e.type === "wentOut" && e["player"] === "bo")).toBe(true);
    expect(total(r.state, "anna")).toBe(40);
    expect(total(r.state, "cia")).toBe(15);
    expect(total(r.state, "bo")).toBe(0);
    expect(r.state.round).toBe(2);
  });
});

describe("R-VA-LAPPEN", () => {
  it("a play leaving one card is listed with and without the call", () => {
    const s = table({ discard: ["9H"], "hand:bo": ["5H", "KC"] });
    expect(playCodes(s, "bo").sort()).toEqual(["5H", "5H!"]);
  });

  it("forgetting it: no going out on the next turn; then it is over", () => {
    let s = table(
      {
        discard: ["9H"],
        "hand:bo": ["5H", "6H"],
        "hand:cia": ["2S", "3S"],
        "hand:anna": ["2C", "3C"],
      },
      { stock: ["4S", "4C", "4D", "5S", "5C", "5D", "6S", "6C", "6D"] },
    );
    const r = act(s, playStep(s, "bo", ["5H"]));
    expect(r.events.some((e) => e.type === "forgot")).toBe(true);
    s = r.state;
    s = act(s, step("cia", "draw")).state;
    s = act(s, step("cia", "draw")).state;
    s = act(s, step("cia", "draw")).state;
    s = act(s, step("cia", "pass")).state;
    s = act(s, step("anna", "draw")).state;
    s = act(s, step("anna", "draw")).state;
    s = act(s, step("anna", "draw")).state;
    s = act(s, step("anna", "pass")).state;
    // bo's 6H fits, but it would be going out.
    expect(s.turn).toBe("bo");
    expect(playCodes(s, "bo")).toEqual([]);
    s = act(s, step("bo", "draw")).state;
    s = act(s, step("bo", "draw")).state;
    s = act(s, step("bo", "draw")).state;
    s = act(s, step("bo", "pass")).state;
    expect(s.players["bo"]?.data["noGoOut"]).toBeNull();
  });

  it("saying it: going out next turn is fine; others see it", () => {
    let s = table({ discard: ["9H"], "hand:bo": ["5H", "6H"] });
    const r = act(s, playStep(s, "bo", ["5H"], { call: true }));
    expect(r.events.some((e) => e.type === "called" && e["call"] === "lappen")).toBe(true);
    s = r.state;
    expect((viewFor(s, "cia", registry).extras["called"] as Record<string, boolean>)["bo"]).toBe(
      true,
    );
  });

  it("`lappenPenalty: drawThree`: forgetting costs three cards at once", () => {
    const s = table(
      { discard: ["9H"], "hand:bo": ["5H", "6H"] },
      {},
      { lappenPenalty: "drawThree" },
    );
    const after = act(s, playStep(s, "bo", ["5H"])).state;
    expect(handOf(after, "bo")).toHaveLength(4);
  });

  it("`varning`: a call at three cards too", () => {
    const s = table(
      { discard: ["9H"], "hand:bo": ["5H", "KC", "QC", "JC"] },
      {},
      { varning: true },
    );
    expect(playCodes(s, "bo").sort()).toEqual(["5H", "5H!"]);
    const r = act(s, playStep(s, "bo", ["5H"], { call: true }));
    expect(r.events.some((e) => e.type === "called" && e["call"] === "varning")).toBe(true);
  });
});

describe("R-VA-SCORE", () => {
  it("owner's values and pagat's", () => {
    const cards = ["8S", "AS", "10S", "KS", "5S", "JK1"].map(parseCard);
    expect(cards.map((f) => points(f, "owner"))).toEqual([25, 15, 10, 10, 5, 25]);
    expect(cards.map((f) => points(f, "pagat"))).toEqual([10, 5, 1, 1, 1, 10]);
  });
});

describe("R-VA-END and R-VA-RANKING", () => {
  it("100 or more is out; the last one under 100 wins", () => {
    const s = table({
      discard: ["9H"],
      "hand:bo": ["5H"],
      "hand:anna": ["8S", "8C"],
      "hand:cia": ["2C"],
    });
    (s.players["anna"] as { score: number }).score = 60;
    (s.players["cia"] as { score: number }).score = 90;
    const after = act(s, playStep(s, "bo", ["5H"])).state;
    expect(after.players["anna"]?.eliminated).not.toBeNull();
    expect(after.players["cia"]?.eliminated).toBeNull();
    expect(after.status).toBe("playing");
    expect(after.round).toBe(2);
    // The next deal skips anna.
    for (const p of ["bo", "cia"]) expect(handOf(after, p)).toHaveLength(7);
    expect(handOf(after, "anna")).toHaveLength(0);
  });

  it("when the last players all reach 100 together, the lowest total wins", () => {
    let s = table({ discard: ["9H"], "hand:bo": ["5H"], "hand:anna": ["8S"], "hand:cia": ["2C"] });
    (s.players["anna"] as { score: number }).score = 90;
    (s.players["cia"] as { score: number }).score = 99;
    Object.assign(s.players["bo"] as object, { score: 120, eliminated: 3 });
    (s.players["bo"] as { data: Record<string, Json> }).data["outRound"] = 0;
    // bo is out of the game; let cia go out instead.
    s = { ...s, turn: "cia" } as GameState;
    s = rig(
      s,
      { discard: ["9C"], "hand:cia": ["5C"], "hand:anna": ["8S"], "hand:bo": [] },
      { turn: "cia" },
    );
    s.data["suit"] = null;
    const after = act(s, playStep(s, "cia", ["5C"])).state;
    expect(after.status).toBe("finished");
    expect(after.ranking?.[0]).toEqual(["cia"]);
    expect(after.ranking?.at(-1)).toEqual(["bo"]);
  });

  it("if everyone left reaches 100 in the same deal, the lowest total among them wins", () => {
    // Only a stuck deal (R-VA-STUCK) scores everyone: cia ends on 100, anna far above.
    let s = rig(
      newGame(3),
      { discard: ["9H"], "hand:cia": ["2C"], "hand:bo": [] },
      { stockSize: 0, rest: "hand:anna", turn: "cia" },
    );
    s.data["suit"] = null;
    (s.players["anna"] as { score: number }).score = 90;
    (s.players["cia"] as { score: number }).score = 95;
    Object.assign(s.players["bo"] as object, { score: 120, eliminated: 3 });
    (s.players["bo"] as { data: Record<string, Json> }).data["outRound"] = 0;
    s = act(s, step("cia", "pass")).state;
    const r = act(s, step("anna", "pass"));
    expect(r.events.some((e) => e.type === "stuck")).toBe(true);
    const after = r.state;
    expect(total(after, "cia")).toBe(100);
    expect(after.status).toBe("finished");
    expect(after.players["cia"]?.eliminated).toBeNull();
    expect(after.ranking).toEqual([["cia"], ["anna"], ["bo"]]);
  });

  it("`gameEnd: fiveDeals`: the lowest total after five deals", () => {
    let s = newGame(3, { gameEnd: "fiveDeals" });
    s = playOut(s, 3);
    expect(s.status).toBe("finished");
    expect(s.results).toHaveLength(5);
    const totals = s.ranking?.map((g) => total(s, g[0] as string)) ?? [];
    expect([...totals].sort((a, b) => a - b)).toEqual(totals);
  });
});

describe("R-VA-VIS", () => {
  it("hands are private; the discard shows its top; the suit, calls and direction are public", () => {
    const s = newGame(3);
    const v = viewFor(s, "cia", registry);
    expect(v.zones["hand:bo"]?.cards.every((c) => c === null || c.face === null)).toBe(true);
    expect(v.zones["hand:cia"]?.cards.every((c) => c !== null && c.face !== null)).toBe(true);
    const discard = v.zones["discard"]?.cards ?? [];
    expect(discard.at(-1)?.face).not.toBeNull();
    expect(v.extras).toMatchObject({ phase: "play", direction: 1, draws: 0 });
    expect(typeof v.extras["suit"]).toBe("string");
  });
});

describe("whole games", () => {
  const mixes: Record<string, Json>[] = [
    {},
    { jokers: true, varning: true, lappenPenalty: "drawThree" },
    // Pagat's values (1 a card) go with a fixed number of deals: to 100 they take very long.
    {
      multiPlay: false,
      voluntaryDraw: false,
      firstCardSpecial: "none",
      scoring: "pagat",
      gameEnd: "fiveDeals",
    },
    { decks: "two", jokers: true, gameEnd: "fiveDeals" },
  ];
  for (const players of [2, 3, 5, 6, 8])
    for (const [i, rules] of mixes.entries())
      it(`${players} players, mix ${i}: the game ends, cards are conserved`, () => {
        for (const seed of [1]) {
          const s = playOut(newGame(players, rules, `sim-${players}-${i}-${seed}`), seed);
          expect(s.status).toBe("finished");
          expect(cardProblems(s)).toEqual([]);
          expect(s.ranking?.flat().sort()).toEqual([...s.seatOrder].sort());
        }
      });
});
