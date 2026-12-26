/** Hjärter rules (docs/rules/hjarter/RULES_SPEC.md), one `describe` per rule ID. */
import { cardProblems, type GameState, type Json, legalActions, viewFor } from "@cards/engine";
import { describe, expect, it } from "vitest";
import { passDirection } from ".";
import {
  act,
  codesOf,
  idsIn,
  newGame,
  passAll,
  playCodes,
  playOut,
  playStep,
  refused,
  registry,
  rig,
} from "./__tests__/harness";

const handOf = (s: GameState, p: string) => codesOf(s, `hand:${p}`);
const total = (s: GameState, p: string) => s.players[p]?.score ?? 0;

describe("R-HJ-SETUP and R-HJ-DEAL", () => {
  it("4 players: 13 each; play waits for the passing first", () => {
    const s = newGame(4);
    for (const p of s.seatOrder) expect(handOf(s, p)).toHaveLength(13);
    expect(s.step?.id).toBe("pass");
  });

  it("3 players: the first to the dealer's left gets 18; 5 players: the first two get 11", () => {
    const three = newGame(3);
    expect(["bo", "cia", "anna"].map((p) => handOf(three, p).length)).toEqual([18, 17, 17]);
    const five = newGame(5);
    expect(["bo", "cia", "dan", "eva", "anna"].map((p) => handOf(five, p).length)).toEqual([
      11, 11, 10, 10, 10,
    ]);
  });

  it("pagat's way: the 2 of diamonds out with 3 players, the 2s of clubs and diamonds with 5", () => {
    const three = newGame(3, { threePlayer: "removeTwo" });
    for (const p of three.seatOrder) expect(handOf(three, p)).toHaveLength(17);
    expect(codesOf(three, "out")).toEqual(["2D"]);
    const five = newGame(5, { fivePlayer: "removeTwos" });
    for (const p of five.seatOrder) expect(handOf(five, p)).toHaveLength(10);
    expect(codesOf(five, "out").sort()).toEqual(["2C", "2D"]);
  });
});

describe("R-HJ-PASS", () => {
  it("everyone passes 3 hidden cards at once; with 4 players right, left, across, hold", () => {
    let s = newGame(4);
    expect(
      passDirection({ round: 1, seatOrder: s.seatOrder, houseRule: () => "owner" } as never),
    ).toBe("right");
    const given = idsIn(s, "hand:bo", handOf(s, "bo").slice(0, 3));
    s = act(s, { type: "commit", player: "bo", payload: given as unknown as Json }).state;
    // Not seen, not moved yet.
    expect(
      viewFor(s, "anna", registry).zones["hand:anna"]?.cards.some((c) => c && given.includes(c.id)),
    ).toBe(false);
    expect(refused(s, { type: "commit", player: "cia", payload: given as unknown as Json })).toBe(
      "INVALID_PAYLOAD",
    );
    s = passAll(s);
    // To the right: bo's cards went to anna (bo sits left of anna).
    for (const id of given) expect(s.where[id]).toBe("hand:anna");
    for (const p of s.seatOrder) expect(handOf(s, p)).toHaveLength(13);
    expect(s.step?.id).toBe("play");
    const dirs = [1, 2, 3, 4, 5].map((round) =>
      passDirection({ round, seatOrder: s.seatOrder, houseRule: () => "owner" } as never),
    );
    expect(dirs).toEqual(["right", "left", "across", "hold", "right"]);
    const pagat = [1, 2, 3, 4].map((round) =>
      passDirection({ round, seatOrder: s.seatOrder, houseRule: () => "pagat" } as never),
    );
    expect(pagat).toEqual(["left", "right", "across", "hold"]);
    const three = [1, 2, 3, 4].map((round) =>
      passDirection({ round, seatOrder: ["a", "b", "c"], houseRule: () => "owner" } as never),
    );
    expect(three).toEqual(["left", "right", "hold", "left"]);
  });
});

describe("R-HJ-LEAD", () => {
  it("the 2 of clubs leads the first trick; with pagat's 5 players the 3 of clubs", () => {
    const s = passAll(newGame(4));
    const holder = s.seatOrder.find((p) => handOf(s, p).includes("2C"));
    expect(s.turn).toBe(holder);
    expect(playCodes(s, holder as string)).toEqual(["2C"]);
    const five = passAll(newGame(5, { fivePlayer: "removeTwos" }));
    const h5 = five.seatOrder.find((p) => handOf(five, p).includes("3C")) as string;
    expect(five.turn).toBe(h5);
    expect(playCodes(five, h5).every((c) => c.split("+").includes("3C"))).toBe(true);
  });
});

describe("R-HJ-FOLLOW", () => {
  it("follow the led suit; with none of it, anything; the highest of the led suit takes the trick", () => {
    let s = rig(
      newGame(4),
      { bo: ["5S", "9H"], cia: ["KS", "2D"], dan: ["4D", "AH"], anna: ["AS", "3D"] },
      { turn: "cia", broken: true, plays: [["bo", ["7S"]]] },
    );
    expect(playCodes(s, "cia")).toEqual(["KS"]);
    s = act(s, playStep(s, "cia", ["KS"])).state;
    expect(playCodes(s, "dan")).toEqual(["4D", "AH"]);
    s = act(s, playStep(s, "dan", ["AH"])).state;
    const r = act(s, playStep(s, "anna", ["AS"]));
    expect(r.events.find((e) => e.type === "trickWon")).toMatchObject({
      player: "anna",
      points: 1,
    });
    expect(r.state.turn).toBe("anna");
    expect(codesOf(r.state, "taken:anna").sort()).toEqual(["7S", "AH", "AS", "KS"]);
  });
});

describe("R-HJ-FIRST", () => {
  it("no point cards in the first trick while there is another choice", () => {
    const s = rig(
      newGame(4),
      { bo: ["QS", "2H", "5D"], cia: ["3H", "4H"], dan: ["9C"], anna: ["8C"] },
      { turn: "bo", trickNo: 1, plays: [["anna", ["2C"]]] },
    );
    expect(playCodes(s, "bo")).toEqual(["5D"]);
    // Only point cards: one may go (HJ-2).
    expect(playCodes({ ...s, turn: "cia" }, "cia")).toEqual(["3H", "4H"]);
  });
});

describe("R-HJ-EXTRA", () => {
  it("a player with an extra card plays two at once in the first trick, following suit", () => {
    let s = rig(
      newGame(3),
      { bo: ["2C", "5C", "9D", "QS"], cia: ["3C", "KD", "4H"], anna: ["7D", "8D", "JC"] },
      { turn: "bo", trickNo: 1 },
    );
    (s.players["bo"] as { data: Record<string, Json> }).data["extra"] = 1;
    // The 2 of clubs and another club (none of the points).
    expect(playCodes(s, "bo")).toEqual(["2C+5C"]);
    s = act(s, playStep(s, "bo", ["5C", "2C"])).state;
    expect(codesOf(s, "trick")).toEqual(["2C", "5C"]);
    expect(playCodes(s, "cia")).toEqual(["3C"]);
  });

  it("with one card of the led suit: that one and any other (not a point card)", () => {
    const s = rig(
      newGame(3),
      { bo: ["9C", "QH", "6D", "AS"], cia: ["8D"], anna: ["7D"] },
      { turn: "bo", trickNo: 1, plays: [["anna", ["2C"]]] },
    );
    (s.players["bo"] as { data: Record<string, Json> }).data["extra"] = 1;
    expect(playCodes(s, "bo")).toEqual(["6D+9C", "9C+AS"]);
  });
});

describe("R-HJ-BREAK", () => {
  it("no heart lead before hearts are broken, unless only hearts are left; the queen any time", () => {
    const s = rig(
      newGame(4),
      { bo: ["5H", "QS", "3D"], cia: ["2S"], dan: ["2D"], anna: ["3S"] },
      { turn: "bo" },
    );
    expect(playCodes(s, "bo")).toEqual(["3D", "QS"]);
    const onlyHearts = rig(
      newGame(4),
      { bo: ["5H", "7H"], cia: ["2S"], dan: ["2D"], anna: ["3S"] },
      { turn: "bo" },
    );
    expect(playCodes(onlyHearts, "bo")).toEqual(["5H", "7H"]);
    const broken = rig(
      newGame(4),
      { bo: ["5H", "3D"], cia: ["2S"], dan: ["2D"], anna: ["3S"] },
      { turn: "bo", broken: true },
    );
    expect(playCodes(broken, "bo")).toEqual(["3D", "5H"]);
    const off = rig(
      newGame(4, { heartsBroken: false }),
      { bo: ["5H", "3D"], cia: ["2S"], dan: ["2D"], anna: ["3S"] },
      { turn: "bo" },
    );
    expect(playCodes(off, "bo")).toEqual(["3D", "5H"]);
  });

  it("playing a heart breaks hearts", () => {
    let s = rig(
      newGame(4),
      { bo: ["5S", "9D"], cia: ["8H", "2D"], dan: ["4D"], anna: ["3D"] },
      { turn: "bo" },
    );
    s = act(s, playStep(s, "bo", ["5S"])).state;
    const r = act(s, playStep(s, "cia", ["8H"]));
    expect(r.events.some((e) => e.type === "heartsBroken")).toBe(true);
    expect(r.state.data["broken"]).toBe(true);
  });
});

/** Finish a deal where bo takes the last trick holding `boTakes`, others take `rest`. */
function lastTrick(houseRules: Record<string, Json>, setup: (s: GameState) => void): GameState {
  let s = rig(
    newGame(4, houseRules),
    { bo: ["AD"], cia: ["2D"], dan: ["3D"], anna: ["4D"] },
    { turn: "bo", broken: true },
  );
  setup(s);
  for (const p of ["bo", "cia", "dan", "anna"]) s = act(s, playStep(s, p, handOf(s, p))).state;
  return s;
}

describe("R-HJ-SCORE and R-HJ-MOON", () => {
  it("each player scores the points they took", () => {
    const s = lastTrick({}, (t) => {
      (t.players["cia"] as { data: Record<string, Json> }).data["points"] = 13;
      (t.players["dan"] as { data: Record<string, Json> }).data["points"] = 9;
      (t.players["anna"] as { data: Record<string, Json> }).data["points"] = 4;
    });
    expect(["bo", "cia", "dan", "anna"].map((p) => total(s, p))).toEqual([0, 13, 9, 4]);
    expect(s.round).toBe(2);
  });

  it("all 26 to one player: 0 for them and 26 to the others; or −26 with `minus26`", () => {
    const moon = (t: GameState) => {
      (t.players["bo"] as { data: Record<string, Json> }).data["points"] = 26;
    };
    const s = lastTrick({}, moon);
    expect(["bo", "cia", "dan", "anna"].map((p) => total(s, p))).toEqual([0, 26, 26, 26]);
    const minus = lastTrick({ moon: "minus26" }, moon);
    expect(["bo", "cia", "dan", "anna"].map((p) => total(minus, p))).toEqual([-26, 0, 0, 0]);
  });
});

describe("R-HJ-END", () => {
  it("ends after the deal where someone reaches 100; lowest wins; ties share", () => {
    const s = lastTrick({}, (t) => {
      (t.players["cia"] as { score: number }).score = 95;
      (t.players["cia"] as { data: Record<string, Json> }).data["points"] = 6;
      (t.players["bo"] as { score: number }).score = 40;
      (t.players["dan"] as { score: number }).score = 40;
      (t.players["anna"] as { data: Record<string, Json> }).data["points"] = 20;
    });
    expect(s.status).toBe("finished");
    // anna ends on 20; bo and dan share second place on 40.
    expect(s.ranking).toEqual([["anna"], ["bo", "dan"], ["cia"]]);
  });

  it("`tieBreak: playOn`: a tie for lowest plays another deal", () => {
    const s = lastTrick({ tieBreak: "playOn" }, (t) => {
      (t.players["cia"] as { score: number }).score = 120;
      (t.players["cia"] as { data: Record<string, Json> }).data["points"] = 20;
      (t.players["bo"] as { score: number }).score = 40;
      (t.players["dan"] as { score: number }).score = 40;
      (t.players["anna"] as { score: number }).score = 50;
      (t.players["anna"] as { data: Record<string, Json> }).data["points"] = 6;
    });
    // bo and dan are tied lowest on 40.
    expect(s.status).toBe("playing");
  });
});

describe("R-HJ-VIS", () => {
  it("hands are private; the trick, points taken, hearts broken and passing direction are public", () => {
    const s = newGame(4);
    const v = viewFor(s, "cia", registry);
    expect(v.zones["hand:bo"]?.cards.every((c) => c === null || c.face === null)).toBe(true);
    expect(v.extras).toMatchObject({ phase: "pass", pass: "right", broken: false });
    expect(legalActions(s, "cia", registry).some((a) => a.type === "commit")).toBe(true);
  });
});

describe("whole games", () => {
  const mixes: Record<string, Json>[] = [
    {},
    { heartsBroken: false, passOrder: "pagat", moon: "minus26" },
    { threePlayer: "removeTwo", fivePlayer: "removeTwos", tieBreak: "playOn" },
  ];
  for (const players of [3, 4, 5])
    for (const [i, rules] of mixes.entries())
      it(`${players} players, mix ${i}: the game ends, cards are conserved`, () => {
        const s = playOut(newGame(players, rules, `sim-${players}-${i}`), i + 1);
        expect(s.status).toBe("finished");
        expect(cardProblems(s)).toEqual([]);
        expect(Math.max(...s.seatOrder.map((p) => total(s, p)))).toBeGreaterThanOrEqual(100);
        // Every deal hands out exactly 26 points (or a moon's 0/78, 0/104 …, or −26).
        for (const r of s.results) {
          const sum = Object.values(r.points).reduce((a, b) => a + b, 0);
          expect([26, -26, 26 * (players - 1)]).toContain(sum);
        }
      });
});
