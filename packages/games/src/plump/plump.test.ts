/**
 * Plump: tests named after the rule IDs in docs/rules/plump/RULES_SPEC.md.
 */
import { type GameState, legalActions, viewFor } from "@cards/engine";
import { describe, expect, it } from "vitest";
import { dealSizes, plump, scoreFor } from ".";
import {
  act,
  bidInTurn,
  bidsFor,
  codesOf,
  idOf,
  newGame,
  playOut,
  refused,
  registry,
  rig,
  step,
} from "./__tests__/harness";

const extras = (s: GameState, p = "anna") =>
  viewFor(s, p, registry).extras as Record<string, unknown>;

describe("R-PL-SETUP", () => {
  it("2 to 8 players, one pack", () => {
    expect(plump.players).toEqual({ min: 2, max: 8 });
    expect(Object.keys(newGame(3).cards)).toHaveLength(52);
  });
});

describe("R-PL-DEALS", () => {
  it("the score sheet: 10 down to 1, four 1-card deals, back up to 10 (sequence)", () => {
    expect(dealSizes(4, "sheet")).toEqual([
      10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(dealSizes(4, "sheet")).toHaveLength(22);
    expect(dealSizes(4, "down")).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(dealSizes(4, "downUp")).toHaveLength(19);
  });

  it("more than 5 players start lower", () => {
    expect(dealSizes(6, "down")[0]).toBe(8);
    expect(dealSizes(7, "down")[0]).toBe(7);
    expect(dealSizes(8, "down")[0]).toBe(6);
  });
});

describe("R-PL-DEAL", () => {
  it("10 cards each in the first deal; the player left of the dealer bids first", () => {
    const s = newGame(3);
    for (const p of s.seatOrder) expect(s.zones[`hand:${p}`]?.cards).toHaveLength(10);
    expect(s.step?.id).toBe("bid");
    expect(s.turn).toBe("bo");
    expect(extras(s)).toMatchObject({ cards: 10, deals: 22, phase: "bid" });
  });
});

describe("R-PL-BID and R-PL-UNEVEN", () => {
  it("bids from 0 to the cards in hand; the dealer can't make them add up", () => {
    let s = newGame(3);
    expect(bidsFor(s, "bo")).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(bidsFor(s, "cia")).toEqual([]);
    s = act(s, step("bo", "bid", 5)).state;
    s = act(s, step("cia", "bid", 5)).state;
    expect(bidsFor(s, "anna")).not.toContain(0);
    expect(extras(s)["forbidden"]).toBe(0);
    expect(refused(s, step("anna", "bid", 0))).toBe("INVALID_PAYLOAD");
    expect(refused(s, step("anna", "shout", 1))).toBe("ACTION_NOT_ALLOWED");
    s = act(s, step("anna", "bid", 1)).state;
    expect(extras(s, "bo")["bids"]).toEqual({ bo: 5, cia: 5, anna: 1 });
    expect(s.step?.id).toBe("play");
  });

  it("no number is forbidden when the others already bid more than the tricks", () => {
    let s = newGame(3);
    s = act(s, step("bo", "bid", 8)).state;
    s = act(s, step("cia", "bid", 7)).state;
    expect(s.turn).toBe("anna");
    expect(bidsFor(s, "anna")).toHaveLength(11);
  });
});

describe("R-PL-BIDALL", () => {
  it("everyone bids at once; on an even total the dealer changes", () => {
    let s = newGame(3, { bidding: "simultaneous" });
    expect(s.step?.id).toBe("bidAll");
    s = act(s, { type: "commit", player: "bo", payload: 5 }).state;
    s = act(s, { type: "commit", player: "cia", payload: 3 }).state;
    // Unseen until all have bid.
    expect(extras(s, "cia")["bids"]).toEqual({});
    s = act(s, { type: "commit", player: "anna", payload: 2 }).state;
    expect(s.step?.id).toBe("adjust");
    expect(s.turn).toBe("anna");
    expect(bidsFor(s, "anna")).not.toContain(2);
    s = act(s, step("anna", "bid", 4)).state;
    expect(s.step?.id).toBe("play");
    expect(extras(s)["bids"]).toEqual({ bo: 5, cia: 3, anna: 4 });
  });

  it("an uneven total goes straight to the tricks", () => {
    let s = newGame(3, { bidding: "simultaneous" });
    for (const [p, b] of [
      ["bo", 1],
      ["cia", 1],
      ["anna", 1],
    ] as const)
      s = act(s, { type: "commit", player: p, payload: b }).state;
    expect(s.step?.id).toBe("play");
  });

  it("refuses a wrong adjust", () => {
    let s = newGame(3, { bidding: "simultaneous" });
    for (const [p, b] of [
      ["bo", 5],
      ["cia", 3],
      ["anna", 2],
    ] as const)
      s = act(s, { type: "commit", player: p, payload: b }).state;
    expect(refused(s, step("anna", "bid", 2))).toBe("INVALID_PAYLOAD");
    expect(refused(s, step("anna", "pass", 2))).toBe("ACTION_NOT_ALLOWED");
  });
});

describe("R-PL-LEAD", () => {
  it("the highest bidder leads; on a tie the first to the dealer's left", () => {
    expect(bidInTurn(newGame(3), { bo: 2, cia: 4, anna: 1 }).turn).toBe("cia");
    expect(bidInTurn(newGame(3), { bo: 4, cia: 4, anna: 1 }).turn).toBe("bo");
  });

  it("firstLead leftOfDealer", () => {
    expect(
      bidInTurn(newGame(3, { firstLead: "leftOfDealer" }), { bo: 0, cia: 4, anna: 1 }).turn,
    ).toBe("bo");
  });
});

describe("R-PL-FOLLOW", () => {
  const hands = { bo: ["AS", "2H"], cia: ["KS", "3D"], anna: ["4C", "5C"] };
  const bids = { bo: 1, cia: 0, anna: 0 };

  it("follow suit if you can, otherwise anything; the highest of the led suit wins", () => {
    let s = rig(newGame(3), { ...hands, bo: ["AS"] }, { turn: "cia", bids, plays: [["bo", "2H"]] });
    expect(legalActions(s, "cia", registry)[0]).toMatchObject({ name: "play" });
    // cia has no heart: anything goes.
    s = act(s, step("cia", "play", idOf(s, "hand:cia", "KS"))).state;
    expect(refused(s, step("anna", "play", "nope"))).toBe("INVALID_PAYLOAD");
    const r = act(s, step("anna", "play", idOf(s, "hand:anna", "5C")));
    s = r.state;
    expect(r.events.find((e) => e.type === "trickWon")?.["player"]).toBe("bo");
    expect(extras(s)["tricks"]).toEqual({ anna: 0, bo: 1, cia: 0 });
    expect(s.turn).toBe("bo");
    expect(extras(s)["lastTrick"]).toMatchObject({ winner: "bo" });
  });

  it("must follow when able", () => {
    const s = rig(
      newGame(3),
      { ...hands, bo: ["2H"] },
      { turn: "cia", bids, plays: [["bo", "AS"]] },
    );
    expect(refused(s, step("cia", "play", idOf(s, "hand:cia", "3D")))).toBe("INVALID_PAYLOAD");
    expect(refused(s, step("cia", "fold"))).toBe("ACTION_NOT_ALLOWED");
  });

  it("the last trick ends the deal and scores it", () => {
    let s = rig(newGame(3), { bo: ["AS"], cia: ["KS"], anna: ["4C"] }, { turn: "bo", bids });
    s = act(s, step("bo", "play", idOf(s, "hand:bo", "AS"))).state;
    s = act(s, step("cia", "play", idOf(s, "hand:cia", "KS"))).state;
    s = act(s, step("anna", "play", idOf(s, "hand:anna", "4C"))).state;
    expect(s.round).toBe(2);
    expect(extras(s)["lastDeal"]).toMatchObject({
      bids,
      tricks: { bo: 1, cia: 0, anna: 0 },
      points: { bo: 11, cia: 10, anna: 10 },
      plumps: [],
    });
  });
});

describe("R-PL-SCORE", () => {
  it("10 + tricks for an exact bid, a plump otherwise; zero scores 10 or 5", () => {
    expect(scoreFor(5, 5, 10)).toBe(15);
    expect(scoreFor(0, 0, 10)).toBe(10);
    expect(scoreFor(0, 0, 5)).toBe(5);
    expect(scoreFor(2, 3, 10)).toBe(0);
  });

  it("plumps are counted", () => {
    let s = rig(
      newGame(3),
      { bo: ["AS"], cia: ["KS"], anna: ["4C"] },
      {
        turn: "bo",
        bids: { bo: 0, cia: 1, anna: 0 },
      },
    );
    for (const [p, c] of [
      ["bo", "AS"],
      ["cia", "KS"],
      ["anna", "4C"],
    ] as const)
      s = act(s, step(p, "play", idOf(s, `hand:${p}`, c))).state;
    expect(extras(s)["plumps"]).toEqual({ anna: 0, bo: 1, cia: 1 });
    expect(extras(s)["lastDeal"]).toMatchObject({ plumps: ["bo", "cia"] });
    expect(s.results.at(-1)?.points).toEqual({ anna: 10, bo: 0, cia: 0 });
  });
});

describe("R-PL-ONE", () => {
  const reach = (houseRules: Record<string, string>) => {
    let s = newGame(3, { sequence: "down", ...houseRules }, "one");
    for (let i = 0; i < 400 && s.round < 10; i++) {
      const who = s.turn as string;
      const a = legalActions(s, who, registry)[0];
      if (a?.type !== "step") throw new Error("stuck");
      s = act(s, step(who, a.name, (a.payloads ?? [])[0] ?? null)).state;
    }
    return s;
  };

  it("forehead: you see the others' cards, not your own", () => {
    const s = reach({});
    expect(extras(s)["cards"]).toBe(1);
    const v = viewFor(s, "bo", registry);
    expect(v.zones["hand:bo"]?.cards[0]?.face ?? null).toBeNull();
    expect(v.zones["hand:cia"]?.cards[0]?.face).not.toBeNull();
    expect(extras(s)["oneCard"]).toBe("others");
    expect(bidsFor(s, "bo")).toEqual([0, 1]);
  });

  it("blind: nobody sees any card; normal: your own only", () => {
    const b = viewFor(reach({ oneCardRound: "blind" }), "bo", registry);
    expect(b.zones["hand:bo"]?.cards[0]?.face ?? null).toBeNull();
    expect(b.zones["hand:cia"]?.cards[0]?.face ?? null).toBeNull();
    const n = viewFor(reach({ oneCardRound: "normal" }), "bo", registry);
    expect(n.zones["hand:bo"]?.cards[0]?.face).not.toBeNull();
    expect(n.zones["hand:cia"]?.cards[0]?.face ?? null).toBeNull();
  });

  it("the next bigger deal is private again", () => {
    const s = playOut(newGame(2, { sequence: "downUp" }, "vis"), 3);
    expect(s.status).toBe("finished");
    expect(s.zones["hand:anna"]?.visibility).toBe("owner");
  });
});

describe("R-PL-END", () => {
  it("whole games end after the last deal; the highest total first, ties share", () => {
    for (let n = 2; n <= 8; n++) {
      const s = playOut(newGame(n, {}, `end-${n}`), n);
      expect(s.status, `${n}`).toBe("finished");
      expect(s.results).toHaveLength(dealSizes(n, "sheet").length);
      const ranking = s.ranking as string[][];
      const score = (p: string) => s.players[p]?.score ?? 0;
      const firsts = ranking.map((g) => score(g[0] as string));
      expect(firsts).toEqual([...firsts].sort((a, b) => b - a));
      for (const g of ranking) for (const p of g) expect(score(p)).toBe(score(g[0] as string));
    }
  });

  it("every house rule plays to the end", () => {
    const s = playOut(
      newGame(4, {
        sequence: "downUp",
        bidding: "simultaneous",
        firstLead: "leftOfDealer",
        zeroBidScore: 5,
        oneCardRound: "blind",
      }),
      9,
    );
    expect(s.status).toBe("finished");
    expect(s.results).toHaveLength(19);
  });

  it("shows the deal and the plays", () => {
    const s = bidInTurn(newGame(3), { bo: 2, cia: 4, anna: 1 });
    const c = act(s, step("cia", "play", s.zones["hand:cia"]?.cards[0] as string)).state;
    expect(extras(c)["plays"]).toHaveLength(1);
    expect(codesOf(c, "trick")).toHaveLength(1);
    expect(extras(c)["trickNo"]).toBe(1);
  });
});
