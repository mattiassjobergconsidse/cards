/**
 * 31: tests named after the rule IDs in docs/rules/trettioett/RULES_SPEC.md.
 */
import { type NaturalFace, parseCard } from "@cards/cardlib";
import { createGame, type GameState, legalActions, viewFor } from "@cards/engine";
import { describe, expect, it } from "vitest";
import {
  BEST,
  bestThree,
  cardValue,
  handValue,
  losses,
  TRETTIOETT,
  trettioett,
  tripleValue,
} from ".";
import {
  act,
  actionNames,
  codesOf,
  ctxOf,
  idOf,
  NAMES,
  newGame,
  playOut,
  refused,
  registry,
  rig,
  step,
  turn,
} from "./__tests__/harness";

const faces = (...codes: string[]) => codes.map((c) => parseCard(c) as NaturalFace);
const lives = (s: GameState) =>
  Object.fromEntries(s.seatOrder.map((p) => [p, s.players[p]?.score]));
const lastDeal = (s: GameState) => s.data["lastDeal"] as Record<string, unknown>;

/** Three hands: anna 8, bo 10, cia 25 (31 with the ace of hearts). */
const PLAIN = { anna: ["2H", "4S", "8D"], bo: ["7C", "QD", "3S"], cia: ["KH", "QH", "5H"] };

describe("R-TT-SETUP", () => {
  it("2 to 8 players, one pack, 3 points each", () => {
    expect(trettioett.players).toEqual({ min: 2, max: 8 });
    const s = newGame(4);
    expect(Object.keys(s.cards)).toHaveLength(52);
    expect(Object.values(lives(s))).toEqual([3, 3, 3, 3]);
    expect(Object.values(lives(newGame(2, { lives: 5 })))).toEqual([5, 5]);
  });
});

describe("R-TT-DEAL", () => {
  it("three cards each, one up on the discard pile, the rest is the stock", () => {
    const s = newGame(4);
    for (const p of s.seatOrder) expect(s.zones[`hand:${p}`]?.cards).toHaveLength(3);
    expect(s.zones["discard"]?.cards).toHaveLength(1);
    expect(s.zones["stock"]?.cards).toHaveLength(52 - 12 - 1);
    expect(s.step?.id).toBe("play");
    expect(s.turn).toBe("bo");
  });

  it("everyone sees the top of the discard pile but not the stock or other hands", () => {
    const v = viewFor(newGame(3), "bo", registry);
    expect(v.zones["discard"]?.cards[0]?.face).not.toBeNull();
    expect(v.zones["stock"]?.cards[0]).toBeNull();
    expect(v.zones["hand:anna"]?.cards.every((c) => c === null)).toBe(true);
    expect(v.zones["hand:bo"]?.cards.every((c) => c?.face)).toBe(true);
  });
});

describe("R-TT-VALUE", () => {
  it("cards count ace 11, pictures 10, the rest their number", () => {
    expect(faces("AS", "KS", "QS", "JS", "10S", "9S", "2S").map(cardValue)).toEqual([
      11, 10, 10, 10, 10, 9, 2,
    ]);
  });

  it("a hand is its best suit; 31 is the best", () => {
    expect(handValue(faces("AS", "KS", "QS"), 30)).toBe(BEST);
    expect(handValue(faces("AS", "KH", "9H"), 30)).toBe(19);
    expect(handValue(faces("2S", "3H", "4D"), 30)).toBe(4);
  });

  it("three of a kind is 30, nothing special, or 30½ (threeOfAKind)", () => {
    const kings = faces("KS", "KH", "KD");
    expect(handValue(kings, tripleValue("thirty"))).toBe(30);
    expect(handValue(kings, tripleValue("none"))).toBe(10);
    expect(handValue(kings, tripleValue("thirtyHalf"))).toBe(30.5);
    // Three of a kind needs exactly three cards.
    expect(handValue(faces("KS", "KH"), 30)).toBe(10);
  });

  it("the best three of four cards", () => {
    expect(bestThree(faces("AS", "KS", "2H", "QS"), 30)).toBe(31);
    expect(bestThree(faces("AS", "KS", "QS"), 30)).toBe(31);
  });
});

describe("R-TT-TURN", () => {
  it("take from the stock or the discard pile, then throw one card", () => {
    let s = rig(newGame(3), PLAIN, { turn: "bo", discard: ["6D"], stock: ["9C", "4C"] });
    expect(actionNames(s, "bo")).toEqual(["draw", "knock"]);
    expect(actionNames(s, "cia")).toEqual([]);
    expect(refused(s, step("bo", "discard", idOf(s, "hand:bo", "3S")))).toBe("ACTION_NOT_ALLOWED");
    s = act(s, step("bo", "draw", "stock")).state;
    expect(codesOf(s, "hand:bo")).toContain("9C");
    expect(actionNames(s, "bo")).toEqual(["discard"]);
    expect(refused(s, step("bo", "draw", "stock"))).toBe("ACTION_NOT_ALLOWED");
    expect(refused(s, step("bo", "knock"))).toBe("ACTION_NOT_ALLOWED");
    s = act(s, step("bo", "discard", idOf(s, "hand:bo", "3S"))).state;
    expect(codesOf(s, "discard")).toEqual(["6D", "3S"]);
    expect(s.turn).toBe("cia");
  });

  it("the card taken from the discard pile can't go straight back", () => {
    let s = rig(newGame(3), PLAIN, { turn: "bo", discard: ["6D"] });
    s = act(s, step("bo", "draw", "discard")).state;
    const options = legalActions(s, "bo", registry)[0];
    expect(options?.type === "step" && options.payloads).toHaveLength(3);
    expect(refused(s, step("bo", "discard", idOf(s, "hand:bo", "6D")))).toBe("INVALID_PAYLOAD");
  });

  it("refuses unknown sources, cards and actions", () => {
    const s = rig(newGame(3), PLAIN, { turn: "bo" });
    expect(refused(s, step("bo", "draw", "table"))).toBe("INVALID_PAYLOAD");
    expect(refused(s, step("bo", "shout"))).toBe("ACTION_NOT_ALLOWED");
    const d = act(s, step("bo", "draw", "stock")).state;
    expect(refused(d, step("bo", "discard", idOf(d, "hand:cia", "KH")))).toBe("INVALID_PAYLOAD");
  });
});

describe("R-TT-KNOCK", () => {
  it("after a knock, everyone else has one more turn, then the hands are shown", () => {
    let s = rig(newGame(3), PLAIN, { turn: "cia", discard: ["6D"], stock: ["2C", "3C", "4C"] });
    s = act(s, step("cia", "knock")).state;
    expect(s.data["knocker"]).toBe("cia");
    expect(s.turn).toBe("anna");
    expect(actionNames(s, "anna")).toEqual(["draw"]);
    s = turn(s, "anna", "stock", "2C").state;
    expect(s.turn).toBe("bo");
    const r = turn(s, "bo", "stock", "3C");
    s = r.state;
    // anna 12 is lowest: she loses 1.
    expect(lastDeal(s)).toMatchObject({
      reason: "knock",
      knocker: "cia",
      lost: { anna: -1, bo: 0, cia: 0 },
    });
    expect(lives(s)).toEqual({ anna: 2, bo: 3, cia: 3 });
    expect(s.round).toBe(2);
  });

  it("knockMinimum 21: a weaker hand can't knock", () => {
    const s = rig(newGame(3, { knockMinimum: 21 }), PLAIN, { turn: "bo" });
    expect(actionNames(s, "bo")).toEqual(["draw"]);
    expect(refused(s, step("bo", "knock"))).toBe("ACTION_NOT_ALLOWED");
    const c = rig(newGame(3, { knockMinimum: 21 }), PLAIN, { turn: "cia" });
    expect(actionNames(c, "cia")).toEqual(["draw", "knock"]);
  });
});

describe("R-TT-SHOW", () => {
  const knockAndShow = (hands: Record<string, string[]>, houseRules = {}) => {
    let s = rig(newGame(3, houseRules), hands, {
      turn: "anna",
      discard: ["2D"],
      stock: ["2C", "3C"],
    });
    s = act(s, step("anna", "knock")).state;
    s = turn(s, "bo", "stock", "2C").state;
    return turn(s, "cia", "stock", "3C").state;
  };

  it("a knocker lowest alone loses 2 (knockerPenalty)", () => {
    expect(lastDeal(knockAndShow(PLAIN))["lost"]).toEqual({ anna: -2, bo: 0, cia: 0 });
    expect(lastDeal(knockAndShow(PLAIN, { knockerPenalty: 1 }))["lost"]).toEqual({
      anna: -1,
      bo: 0,
      cia: 0,
    });
  });

  it("a knocker with 1 point who loses 2 is out, even on the brink", () => {
    let s = rig(newGame(3), PLAIN, { turn: "anna", discard: ["2D"], stock: ["2C", "3C"] });
    (s.players["anna"] as { score: number }).score = 1;
    s = act(s, step("anna", "knock")).state;
    s = turn(s, "bo", "stock", "2C").state;
    s = turn(s, "cia", "stock", "3C").state;
    expect(s.players["anna"]?.eliminated).not.toBeNull();
    expect(lives(s)).toEqual({ anna: 0, bo: 3, cia: 3 });
  });

  it("a knocker tied for lowest is safe, or loses with the others (knockerTie)", () => {
    // anna and bo both 8.
    const tie = { anna: ["7H", "4S", "8D"], bo: ["8C", "4D", "3S"], cia: ["KH", "5H", "9H"] };
    expect(lastDeal(knockAndShow(tie))["lost"]).toEqual({ anna: 0, bo: -1, cia: 0 });
    expect(lastDeal(knockAndShow(tie, { knockerTie: "loses" }))["lost"]).toEqual({
      anna: -1,
      bo: -1,
      cia: 0,
    });
  });

  it("losses: the lowest of the players still in", () => {
    const s = rig(newGame(3), PLAIN, { turn: "bo" });
    expect(losses(ctxOf(s))).toEqual({ anna: 1, bo: 0, cia: 0 });
  });
});

describe("R-TT-STOCK", () => {
  it("the last stock card gives everyone else one more turn, then the showdown", () => {
    let s = rig(newGame(3), PLAIN, { turn: "bo", discard: ["6D"], stock: ["2C"] });
    s = turn(s, "bo", "stock", "2C").state;
    expect(s.zones["stock"]?.cards).toHaveLength(0);
    expect(s.turn).toBe("cia");
    expect(actionNames(s, "cia")).toEqual(["draw"]);
    expect(refused(s, step("cia", "draw", "stock"))).toBe("INVALID_PAYLOAD");
    s = turn(s, "cia", "discard", "5H").state;
    s = turn(s, "anna", "discard", "2H").state;
    expect(lastDeal(s)).toMatchObject({ reason: "stockOut", knocker: null });
  });
});

describe("R-TT-31", () => {
  it("making 31 ends the deal: everyone else loses a point", () => {
    let s = rig(newGame(3), PLAIN, { turn: "cia", discard: ["AH"] });
    const r = turn(s, "cia", "discard", "5H");
    s = r.state;
    expect(r.events.some((e) => e.type === "thirtyOne")).toBe(true);
    expect(lastDeal(s)).toMatchObject({ reason: "made31", thirtyOne: ["cia"] });
    expect(lives(s)).toEqual({ anna: 2, bo: 2, cia: 3 });
  });

  it("after a knock the knocker loses one like everyone else", () => {
    let s = rig(newGame(3), PLAIN, { turn: "bo", discard: ["AH"], stock: ["2C"] });
    s = act(s, step("bo", "knock")).state;
    s = turn(s, "cia", "discard", "5H").state;
    expect(lastDeal(s)).toMatchObject({ reason: "made31", knocker: "bo" });
    expect(lives(s)).toEqual({ anna: 2, bo: 2, cia: 3 });
  });

  it("31 in the dealt hand ends the deal before anyone plays", () => {
    let found: GameState | null = null;
    for (let i = 0; i < 3000 && !found; i++) {
      const s = newGame(8, {}, `d31-${i}`);
      if (s.round === 2) found = s;
    }
    expect(found).not.toBeNull();
    const deal = lastDeal(found as GameState);
    expect(deal["reason"]).toBe("dealt31");
    const winners = deal["thirtyOne"] as string[];
    for (const p of NAMES) expect(found?.players[p]?.score).toBe(winners.includes(p) ? 3 : 2);
  });

  it("two players dealt 31: neither loses", () => {
    const s = rig(newGame(3), PLAIN, { turn: "bo" });
    s.data["ended"] = { reason: "dealt31", players: ["anna", "bo"] };
    expect(losses(ctxOf(s))).toEqual({ anna: 0, bo: 0, cia: 1 });
  });
});

describe("R-TT-BRINK", () => {
  it("with no points left you are on the brink, and out at the next loss", () => {
    let s = rig(newGame(3, { lives: 3 }), PLAIN, { turn: "cia", discard: ["AH"] });
    for (const p of ["anna", "bo"])
      (s.players[p] as { score: number }).score = p === "anna" ? 1 : 0;
    s = turn(s, "cia", "discard", "5H").state;
    // anna 1 → 0 (on the brink); bo 0 → out.
    expect(lives(s)).toMatchObject({ anna: 0, cia: 3 });
    expect(s.players["bo"]?.eliminated).not.toBeNull();
    expect(s.players["anna"]?.eliminated).toBeNull();
    const v = viewFor(s, "anna", registry);
    expect((v.extras as Record<string, Record<string, boolean>>)["brink"]?.["anna"]).toBe(true);
  });

  it("brink off: out as soon as the points run out", () => {
    let s = rig(newGame(3, { brink: false }), PLAIN, { turn: "cia", discard: ["AH"] });
    (s.players["anna"] as { score: number }).score = 1;
    s = turn(s, "cia", "discard", "5H").state;
    expect(s.players["anna"]?.eliminated).not.toBeNull();
    expect(s.players["bo"]?.eliminated).toBeNull();
  });

  it("a deal that would put everyone still in out is played again", () => {
    const hands = { anna: ["8H", "4S", "2D"], bo: ["8C", "3D", "2S"] };
    let s = rig(newGame(2), hands, { turn: "bo", discard: ["6D"], stock: ["7S"] });
    for (const p of ["anna", "bo"]) (s.players[p] as { score: number }).score = 0;
    // The stock runs out; anna takes the 7 back and both end on 8: both would be out.
    s = turn(s, "bo", "stock", "7S").state;
    s = turn(s, "anna", "discard", "4S").state;
    expect(lastDeal(s)).toMatchObject({ replay: true, out: [], lost: { anna: 0, bo: 0 } });
    expect(s.status).toBe("playing");
    expect(lives(s)).toEqual({ anna: 0, bo: 0 });
  });
});

describe("R-TT-END", () => {
  it("the last player in wins; the others by when they went out", () => {
    const s = playOut(newGame(4), 7);
    expect(s.status).toBe("finished");
    const ranking = s.ranking as string[][];
    expect(ranking[0]).toHaveLength(1);
    const winner = ranking[0]?.[0] as string;
    expect(s.players[winner]?.eliminated).toBeNull();
    const ctx = ctxOf(s);
    const rounds = ranking
      .slice(1)
      .map((g) => ctx.playerData(g[0] as string, "outRound") as number);
    expect(rounds).toEqual([...rounds].sort((a, b) => b - a));
    for (const g of ranking.slice(1))
      for (const p of g)
        expect(ctx.playerData(p, "outRound")).toBe(ctx.playerData(g[0] as string, "outRound"));
  });

  it("whole games end for 2 to 8 players and every house rule", () => {
    for (let n = 2; n <= 8; n++) {
      const s = playOut(
        newGame(
          n,
          {
            knockerPenalty: 1,
            knockerTie: "loses",
            threeOfAKind: "thirtyHalf",
            brink: false,
            knockMinimum: 21,
            lives: 5,
          },
          `end-${n}`,
        ),
        n,
      );
      expect(s.status, `${n}`).toBe("finished");
      expect(playOut(newGame(n, {}, `def-${n}`), n + 1).status).toBe("finished");
    }
  });

  it("shows the pot, the start points and the three-of-a-kind value", () => {
    const v = viewFor(newGame(4, { threeOfAKind: "none" }), "anna", registry);
    expect(v.extras).toMatchObject({
      lives: 3,
      pot: 12,
      triple: 0,
      phase: "play",
      turnPhase: "draw",
    });
  });

  it("is a registered game", () => {
    expect(
      createGame(
        {
          game: TRETTIOETT,
          players: [
            { id: "a", name: "a" },
            { id: "b", name: "b" },
          ],
        },
        registry,
        "x",
      ).status,
    ).toBe("playing");
  });
});
