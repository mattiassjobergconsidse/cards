/**
 * Byggkasino: tests named after the rule IDs in docs/rules/byggkasino/RULES_SPEC.md.
 */
import { type NaturalFace, parseCard } from "@cards/cardlib";
import { type GameState, gameOf, readContext, viewFor } from "@cards/engine";
import { describe, expect, it } from "vitest";
import { byggkasino, handValues, packScore, sidesOf, tableValue } from ".";
import {
  act,
  codesOf,
  move,
  moveCodes,
  newGame,
  playOut,
  refused,
  registry,
  rig,
  step,
} from "./__tests__/harness";

const f = (c: string) => parseCard(c) as NaturalFace;
const ctxOf = (s: GameState) => readContext(s, gameOf(registry, "byggkasino"));
const extras = (s: GameState, p = "anna") =>
  viewFor(s, p, registry).extras as Record<string, unknown>;
const takes = (s: GameState, p: string) => moveCodes(s, p).filter((m) => m.startsWith("take"));
const builds = (s: GameState, p: string) => moveCodes(s, p).filter((m) => m.startsWith("build"));

describe("R-BK-SETUP and R-BK-DEAL", () => {
  it("2 to 4 players; 4 cards each and 4 on the table; the dealer's left starts", () => {
    expect(byggkasino.players).toEqual({ min: 2, max: 4 });
    const s = newGame(2);
    expect(s.zones["hand:anna"]?.cards).toHaveLength(4);
    expect(s.zones["hand:bo"]?.cards).toHaveLength(4);
    expect(s.zones["table"]?.cards).toHaveLength(4);
    expect(s.zones["stock"]?.cards).toHaveLength(40);
    expect(s.turn).toBe("bo");
  });

  it("new hands when everyone is out of cards, no new table cards", () => {
    let s = rig(newGame(2), {
      hands: { bo: ["3H"], anna: ["4S"] },
      table: ["KC"],
      turn: "bo",
    });
    s = move(s, "bo", "lay 3H").state;
    const r = move(s, "anna", "lay 4S");
    expect(r.events.some((e) => e.type === "dealt")).toBe(true);
    expect(r.state.zones["hand:bo"]?.cards).toHaveLength(4);
    expect(r.state.zones["table"]?.cards).toHaveLength(3);
    expect(r.state.turn).toBe("bo");
  });
});

describe("R-BK-VALUE", () => {
  it("numbers, pictures 11–13, and the high values from the hand", () => {
    expect(tableValue(f("AS"), "numbers")).toBe(1);
    expect(tableValue(f("KS"), "numbers")).toBe(13);
    expect(tableValue(f("KS"), "pairOnly")).toBeNull();
    expect(handValues(f("AH"), "numbers")).toEqual([1, 14]);
    expect(handValues(f("2S"), "numbers")).toEqual([2, 15]);
    expect(handValues(f("2H"), "numbers")).toEqual([2]);
    expect(handValues(f("10D"), "numbers")).toEqual([10, 16]);
    expect(handValues(f("QH"), "pairOnly")).toEqual([]);
  });
});

describe("R-BK-TAKE", () => {
  it("a matching card, groups that add up, and several groups at once", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["9H"], anna: ["2C"] },
      table: ["4C", "5D", "9S", "3H"],
      turn: "bo",
    });
    expect(takes(s, "bo")).toEqual(["take 9H: 4C 5D", "take 9H: 4C 5D 9S", "take 9H: 9S"]);
  });

  it("each table card is used once", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["9H"], anna: ["2C"] },
      table: ["4C", "4H", "5D"],
      turn: "bo",
    });
    expect(takes(s, "bo")).toEqual(["take 9H: 4C 5D", "take 9H: 4H 5D"]);
  });

  it("the ace as 14, the 10 of diamonds as 16, the 2 of spades as 15", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["AH", "10D", "2S"], anna: ["2C"] },
      table: ["9C", "5H", "7D", "AS"],
      turn: "bo",
    });
    const t = takes(s, "bo");
    expect(t).toContain("take AH: 5H 9C");
    expect(t).toContain("take AH: AS");
    expect(t).toContain("take 10D: 7D 9C");
    expect(t).toContain("take 2S: 5H 9C AS");
    expect(t).not.toContain("take 2S: 7D 9C");
  });

  it("pictures are 11–13; with pairOnly they only take their rank", () => {
    const hands = { bo: ["QH"], anna: ["2C"] };
    const table = ["5C", "7D", "QS"];
    expect(takes(rig(newGame(2), { hands, table, turn: "bo" }), "bo")).toEqual([
      "take QH: 5C 7D",
      "take QH: 5C 7D QS",
      "take QH: QS",
    ]);
    const pair = rig(newGame(2, { courtValues: "pairOnly" }), { hands, table, turn: "bo" });
    expect(takes(pair, "bo")).toEqual(["take QH: QS"]);
    expect(builds(pair, "bo")).toEqual([]);
  });

  it("takes go to the pile; refuses what isn't listed", () => {
    let s = rig(newGame(2), {
      hands: { bo: ["9H", "2D"], anna: ["2C"] },
      table: ["4C", "5D", "3H"],
      turn: "bo",
    });
    expect(refused(s, step("bo", "take", { card: "x", items: [] }))).toBe("INVALID_PAYLOAD");
    expect(refused(s, step("bo", "jump"))).toBe("ACTION_NOT_ALLOWED");
    s = move(s, "bo", "take 9H: 4C 5D").state;
    expect(codesOf(s, "pile:bo").sort()).toEqual(["4C", "5D", "9H"]);
    expect(extras(s)["lastTaker"]).toBe("bo");
    expect(s.turn).toBe("anna");
  });
});

describe("R-BK-SWEEP", () => {
  it("clearing the table is a sweep", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["9H", "2D"], anna: ["2C"] },
      table: ["4C", "5D"],
      turn: "bo",
    });
    const r = move(s, "bo", "take 9H: 4C 5D");
    expect(r.events.some((e) => e.type === "sweep")).toBe(true);
    expect(extras(r.state)["sweeps"]).toEqual({ anna: 0, bo: 1 });
  });
});

describe("R-BK-BUILD", () => {
  it("build to a value you hold; anyone may take it", () => {
    let s = rig(newGame(2), {
      hands: { bo: ["3H", "7S", "KD"], anna: ["7C", "2C"] },
      table: ["4C", "QH"],
      turn: "bo",
    });
    expect(builds(s, "bo")).toEqual(["build 3H + 4C = 7"]);
    expect(refused(s, step("bo", "build", { card: "x", cards: [], onto: null, value: 7 }))).toBe(
      "INVALID_PAYLOAD",
    );
    s = move(s, "bo", "build 3H + 4C = 7").state;
    expect(extras(s)["builds"]).toEqual([{ id: "build:1", value: 7, owners: ["bo"] }]);
    expect(codesOf(s, "build:1")).toEqual(["4C", "3H"]);
    s = move(s, "anna", "take 7C: build:1").state;
    expect(extras(s)["builds"]).toEqual([]);
    expect(codesOf(s, "pile:anna").sort()).toEqual(["3H", "4C", "7C"]);
  });

  it("double builds: a card or cards adding up to the value; no raising", () => {
    let s = rig(newGame(2), {
      hands: { bo: ["7S", "2D", "7D"], anna: ["2C"] },
      table: ["5C"],
      builds: [{ cards: ["4H", "3C"], value: 7, owners: ["anna"] }],
      turn: "bo",
    });
    const b = builds(s, "bo");
    expect(b).toContain("build 2D + 5C on build:1 = 7");
    expect(b).toContain("build 7D on build:1 = 7");
    expect(b).toContain("build 2D + 5C = 7");
    expect(b.some((x) => x.endsWith("= 9"))).toBe(false);
    s = move(s, "bo", "build 2D + 5C on build:1 = 7").state;
    expect(extras(s)["builds"]).toEqual([{ id: "build:1", value: 7, owners: ["anna", "bo"] }]);
  });

  it("a different card for each of your builds: one 10 of diamonds can't keep a 10 and a 16", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["10D", "6C"], anna: ["2C"] },
      table: ["4D"],
      builds: [{ cards: ["9C", "7H"], value: 16, owners: ["bo"] }],
      turn: "bo",
    });
    expect(builds(s, "bo")).toEqual([]);
    expect(takes(s, "bo")).toEqual(["take 10D: build:1"]);
  });

  it("the high values build up to 16, taken by the right card", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["AH", "10D", "5S"], anna: ["2C"] },
      table: ["2H"],
      turn: "bo",
    });
    expect(builds(s, "bo")).toContain("build AH + 2H = 16");
  });
});

describe("R-BK-LAY", () => {
  it("laying out; not while you own a build; never the last card for your build", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["7S", "3D", "4H"], anna: ["2C"] },
      table: ["2H"],
      builds: [{ cards: ["4C", "3C"], value: 7, owners: ["bo"] }],
      turn: "bo",
    });
    const m = moveCodes(s, "bo");
    expect(m.some((x) => x.startsWith("lay"))).toBe(false);
    // The 7 may only take the build (with or without more).
    expect(m.filter((x) => x.startsWith("take 7S"))).toEqual(["take 7S: build:1"]);
    expect(refused(s, step("bo", "lay", s.zones["hand:bo"]?.cards[0] ?? ""))).toBe(
      "ACTION_NOT_ALLOWED",
    );
    const free = rig(newGame(2), {
      hands: { bo: ["7S"], anna: ["2C"] },
      table: ["KH"],
      turn: "bo",
    });
    expect(moveCodes(free, "bo")).toEqual(["lay 7S"]);
  });
});

describe("R-BK-LAST and R-BK-SCORE", () => {
  it("the last taker gets the rest and a point; the pack is scored", () => {
    let s = rig(newGame(2), {
      hands: { bo: ["3H"], anna: ["9C"] },
      table: ["2S", "4D"],
      piles: {
        bo: ["AS", "KS", "QS", "JS", "10D", "5C", "6C"],
        anna: ["AH", "AD", "2C", "3C"],
      },
      turn: "bo",
      stock: [],
    });
    s = move(s, "bo", "lay 3H").state;
    const r = move(s, "anna", "lay 9C");
    s = r.state;
    expect(s.round).toBe(2);
    const pack = (extras(s)["lastPack"] as { sides: { players: string[]; points: number }[] })
      .sides;
    // Nobody took in this stacked pack, so the rest goes to the dealer (anna).
    expect(pack.find((x) => x.players[0] === "anna")).toMatchObject({ last: true });
    expect(s.results.at(-1)?.points).toBeDefined();
  });

  it("what is left goes to the last taker", () => {
    let s = rig(newGame(2, { target: "onePack" }), {
      hands: { bo: ["3H"], anna: ["9C"] },
      table: ["2S", "4D"],
      turn: "bo",
      stock: [],
      lastTaker: "bo",
    });
    s = move(s, "bo", "lay 3H").state;
    s = move(s, "anna", "lay 9C").state;
    const pack = (
      extras(s)["lastPack"] as { sides: { players: string[]; cards: number; last: boolean }[] }
    ).sides;
    expect(pack.find((x) => x.players[0] === "bo")).toMatchObject({ cards: 4, last: true });
  });

  it("points: most cards 1, most spades 2, aces, the casinos, sweeps, the last take", () => {
    const s = rig(newGame(2), {
      hands: { bo: [], anna: [] },
      piles: {
        bo: ["AS", "KS", "QS", "10D", "5C", "6C"],
        anna: ["AH", "2S", "3C"],
      },
      turn: "bo",
      stock: [],
      lastTaker: "anna",
    });
    (s.players["bo"] as { data: Record<string, number> }).data["sweeps"] = 2;
    const [anna, bo] = packScore(ctxOf(s));
    expect(bo).toMatchObject({ cards: 6, spades: 3, aces: 1, bigCasino: true, sweeps: 2 });
    expect(bo?.points).toBe(1 + 2 + 1 + 2 + 2);
    expect(anna?.points).toBe(1 + 1 + 1);
    const one = rig(newGame(2, { spadesPoints: 1, lastPoint: 0 }), {
      hands: { bo: [], anna: [] },
      piles: { bo: ["AS", "KS"], anna: ["2S", "3S"] },
      turn: "bo",
      stock: [],
      lastTaker: "anna",
    });
    // Equal cards and spades: nobody gets those points.
    expect(packScore(ctxOf(one)).map((x) => x.points)).toEqual([1, 1]);
  });

  it("partners with 4 players pool their piles", () => {
    const s = newGame(4);
    expect(sidesOf(ctxOf(s))).toEqual([
      ["anna", "cia"],
      ["bo", "dan"],
    ]);
    expect(sidesOf(ctxOf(newGame(4, { partners: false })))).toHaveLength(4);
    expect(extras(s)["partners"]).toEqual([
      ["anna", "cia"],
      ["bo", "dan"],
    ]);
  });
});

describe("R-BK-END", () => {
  it("whole games end at 16 for 2–4 players; the highest first", () => {
    for (let n = 2; n <= 4; n++) {
      const s = playOut(newGame(n, {}, `end-${n}`), n);
      expect(s.status, `${n}`).toBe("finished");
      const top = (s.ranking?.[0] ?? [])[0] as string;
      expect(s.players[top]?.score).toBeGreaterThanOrEqual(16);
      for (const p of s.seatOrder)
        expect(s.players[p]?.score).toBeLessThanOrEqual(s.players[top]?.score ?? 0);
    }
  });

  it("one pack, 21, and every house rule", () => {
    const one = playOut(newGame(3, { target: "onePack" }), 2);
    expect(one.status).toBe("finished");
    expect(one.results).toHaveLength(1);
    const s = playOut(
      newGame(4, {
        courtValues: "pairOnly",
        lastPoint: 0,
        spadesPoints: 1,
        target: 21,
        partners: false,
      }),
      5,
    );
    expect(s.status).toBe("finished");
    expect(Math.max(...s.seatOrder.map((p) => s.players[p]?.score ?? 0))).toBeGreaterThanOrEqual(
      21,
    );
  });

  it("equal totals: most spades in the last pack, else another pack; partners share a place", () => {
    const s = JSON.parse(JSON.stringify(newGame(2))) as GameState;
    (s.players["anna"] as { score: number }).score = 17;
    (s.players["bo"] as { score: number }).score = 17;
    s.data["packSpades"] = { anna: 5, bo: 8 };
    expect(byggkasino.isGameOver?.(ctxOf(s))).toBe(true);
    expect(byggkasino.ranking?.(ctxOf(s))).toEqual([["bo"], ["anna"]]);
    s.data["packSpades"] = { anna: 6, bo: 6 };
    expect(byggkasino.isGameOver?.(ctxOf(s))).toBe(false);
    const p = playOut(newGame(4, {}, "teams"), 3);
    expect(p.ranking?.[0]).toHaveLength(2);
  });
});

describe("R-BK-VIS", () => {
  it("the table and builds are public, hands private, piles hidden", () => {
    const s = rig(newGame(2), {
      hands: { bo: ["7S", "3D"], anna: ["2C"] },
      table: ["2H"],
      builds: [{ cards: ["4C", "3C"], value: 7, owners: ["bo"] }],
      piles: { anna: ["9C"] },
      turn: "bo",
    });
    const v = viewFor(s, "anna", registry);
    expect(v.zones["build:1"]?.cards.every((c) => c?.face)).toBe(true);
    expect(v.zones["hand:bo"]?.cards.every((c) => c === null)).toBe(true);
    expect(v.zones["pile:anna"]?.count).toBe(1);
    expect(v.zones["pile:anna"]?.cards.every((c) => c === null)).toBe(true);
    void act;
  });
});
