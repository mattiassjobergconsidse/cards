/** Skitgubbe (Vändtia): every rule in docs/rules/skitgubbe/RULES_SPEC.md, by ID. */
import { cardProblems, type GameState, legalActions, viewFor } from "@cards/engine";
import { describe, expect, it } from "vitest";
import {
  act,
  codesOf,
  idsIn,
  names,
  newGame,
  playOut,
  refused,
  registry,
  rig,
  step,
} from "./__tests__/harness";

/** Three players, Bo (left of the dealer Anna) to play; table cards out of the way by default. */
function table(
  zones: Record<string, string[] | number>,
  opts: Parameters<typeof rig>[2] = {},
  houseRules: Record<string, unknown> = { swapBeforeStart: false },
): GameState {
  const base = newGame(3, houseRules as never);
  // Everyone keeps a face-up and a face-down card (any), unless a test says otherwise.
  const filler: Record<string, number> = {
    "up:anna": 1,
    "up:bo": 1,
    "up:cia": 1,
    "down:anna": 1,
    "down:bo": 1,
    "down:cia": 1,
  };
  return rig(base, { ...filler, ...zones }, { turn: "bo", ...opts });
}

describe("setup (R-SG-SETUP, R-SG-VIS)", () => {
  it("9 cards each: 3 face down, 3 face up, 3 in hand; one card starts the pile", () => {
    const s = newGame(4);
    for (const p of s.seatOrder) {
      expect(s.zones[`hand:${p}`]?.cards).toHaveLength(3);
      expect(s.zones[`up:${p}`]?.cards).toHaveLength(3);
      expect(s.zones[`down:${p}`]?.cards).toHaveLength(3);
    }
    expect(s.zones["pile"]?.cards).toHaveLength(1);
    expect(s.zones["stock"]?.cards).toHaveLength(52 - 36 - 1);
    expect(s.turn).toBe("bo");
    expect(cardProblems(s)).toEqual([]);
  });

  it("nobody sees face-down cards, not even their owner; hands only by their owner", () => {
    const s = newGame(3);
    const mine = viewFor(s, "bo", registry);
    const theirs = viewFor(s, "anna", registry);
    const faces = (v: typeof mine, z: string) =>
      v.zones[z]?.cards.map((c) => c?.face ?? null) ?? [];
    expect(faces(mine, "down:bo").every((f) => f === null)).toBe(true);
    expect(faces(mine, "hand:bo").every((f) => f !== null)).toBe(true);
    expect(faces(theirs, "hand:bo").every((f) => f === null)).toBe(true);
    expect(faces(theirs, "up:bo").every((f) => f !== null)).toBe(true);
  });
});

describe("swapping before the start (R-SG-SWAP)", () => {
  it("each player swaps hand and face-up cards, then the game starts when all are ready", () => {
    let s = newGame(2, {});
    expect(s.step?.id).toBe("swap");
    const h = s.zones["hand:anna"]?.cards[0] as string;
    const u = s.zones["up:anna"]?.cards[0] as string;
    s = act(s, step("anna", "swap", [h, u])).state;
    expect(s.zones["up:anna"]?.cards).toContain(h);
    expect(s.zones["hand:anna"]?.cards).toContain(u);
    s = act(s, step("anna", "ready")).state;
    expect(names(s, "anna")).toEqual([]);
    expect(s.step?.id).toBe("swap");
    s = act(s, step("bo", "ready")).state;
    expect(s.step?.id).toBe("play");
  });
});

describe("playing (R-SG-PLAY, R-SG-RANK, R-SG-DRAW)", () => {
  it("equal or higher, several of one rank at once; then draw back up to three", () => {
    let s = table({ pile: ["7C"], "hand:bo": ["7S", "7D", "5H"] }, { stock: ["KS", "2C"] });
    expect(refused(s, step("bo", "play", idsIn(s, "hand:bo", ["5H"])))).toBe("INVALID_PAYLOAD");
    expect(refused(s, step("bo", "play", idsIn(s, "hand:bo", ["7S", "5H"])))).toBe(
      "INVALID_PAYLOAD",
    );
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["7S", "7D"]))).state;
    expect(codesOf(s, "pile")).toEqual(["7C", "7S", "7D"]);
    expect(codesOf(s, "hand:bo").sort()).toEqual(["2C", "5H", "KS"]);
    expect(s.turn).toBe("cia");
  });

  it("J beats 9, the ace is highest; a 3 doesn't go on a king", () => {
    const s = table({ pile: ["KC"], "hand:bo": ["3S", "AH", "JD"] }, { stock: ["4C"] });
    const plays = legalActions(s, "bo", registry).find(
      (a) => a.type === "step" && a.name === "play",
    );
    const options = plays?.type === "step" ? (plays.payloads ?? []) : [];
    expect(options).toEqual([idsIn(s, "hand:bo", ["AH"])]);
  });

  it("you hold more than three? you don't draw", () => {
    let s = table({ pile: ["3C"], "hand:bo": ["4S", "5S", "6S", "7S"] }, { stock: ["KS"] });
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["4S"]))).state;
    expect(s.zones["hand:bo"]?.cards).toHaveLength(3);
    expect(codesOf(s, "stock")).toContain("KS");
  });
});

describe("special cards (R-SG-TEN, R-SG-TWO, R-SG-FOUR, R-SG-AGAIN)", () => {
  it("a 10 goes on anything and burns the pile; the same player plays again", () => {
    let s = table({ pile: ["AC", "KD"], "hand:bo": ["10S", "4H", "5H"] }, { stock: ["6C"] });
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["10S"]))).state;
    expect(codesOf(s, "pile")).toEqual([]);
    expect(codesOf(s, "burned")).toEqual(expect.arrayContaining(["AC", "KD", "10S"]));
    expect(s.turn).toBe("bo");
    expect(names(s, "bo")).toEqual(["play"]); // Must play: no pick-up, no chance.
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["4H"]))).state;
    expect(s.turn).toBe("cia");
  });

  it("a 2 goes on anything and the next player may play anything on it", () => {
    let s = table(
      { pile: ["AC"], "hand:bo": ["2S", "8H", "9H"], "hand:cia": ["3D", "4D", "5D"] },
      { stock: ["6C", "7C"] },
    );
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["2S"]))).state;
    expect(s.turn).toBe("cia");
    s = act(s, step("cia", "play", idsIn(s, "hand:cia", ["3D"]))).state;
    expect(codesOf(s, "pile")).toEqual(["AC", "2S", "3D"]);
  });

  it("`twoPlayAgain`: after a 2 the same player plays again", () => {
    let s = table(
      { pile: ["AC"], "hand:bo": ["2S", "8H", "9H"] },
      { stock: ["6C"] },
      { swapBeforeStart: false, twoPlayAgain: true },
    );
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["2S"]))).state;
    expect(s.turn).toBe("bo");
  });

  it("four of a rank in a row on the pile burns it, across players; the fourth's player plays again", () => {
    let s = table(
      { pile: ["8C", "8D"], "hand:bo": ["8S", "4H", "5H"], "hand:cia": ["8H", "JD", "QD"] },
      { stock: ["6C", "7C", "9C"] },
    );
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["8S"]))).state;
    expect(s.turn).toBe("cia");
    s = act(s, step("cia", "play", idsIn(s, "hand:cia", ["8H"]))).state;
    expect(codesOf(s, "pile")).toEqual([]);
    expect(s.turn).toBe("cia");
  });
});

describe("when you can't play (R-SG-CHANCE, R-SG-PICKUP, R-SG-AFTERPICKUP)", () => {
  it("a chance card that fits is played and the turn passes", () => {
    let s = table({ pile: ["QC"], "hand:bo": ["3S", "4H", "5H"] }, { stock: ["KD"] });
    expect(names(s, "bo").sort()).toEqual(["chance", "pickUp"]);
    s = act(s, step("bo", "chance")).state;
    expect(codesOf(s, "pile")).toEqual(["QC", "KD"]);
    expect(s.turn).toBe("cia");
  });

  it("a chance card that doesn't fit: the pile and the card go to your hand, the turn passes", () => {
    let s = table({ pile: ["QC", "KS"], "hand:bo": ["3S", "4H", "5H"] }, { stock: ["6D"] });
    s = act(s, step("bo", "chance")).state;
    expect(codesOf(s, "hand:bo").sort()).toEqual(["3S", "4H", "5H", "6D", "KS", "QC"].sort());
    expect(codesOf(s, "pile")).toEqual([]);
    expect(s.turn).toBe("cia");
  });

  it("a chance 10 burns and the player plays again", () => {
    let s = table({ pile: ["QC"], "hand:bo": ["3S", "4H", "5H"] }, { stock: ["10D"] });
    s = act(s, step("bo", "chance")).state;
    expect(codesOf(s, "pile")).toEqual([]);
    expect(s.turn).toBe("bo");
  });

  it("with an empty stock there's no chance: take the pile", () => {
    const s = table({ pile: ["QC"], "hand:bo": ["3S", "4H", "5H"] }, { stockSize: 0 });
    expect(names(s, "bo")).toEqual(["pickUp"]);
  });

  it("`goOutRestriction` (SG-23): after it once made you take the pile, it no longer applies to you", () => {
    let s = table(
      { pile: ["3C"], "hand:bo": ["2S"], "up:bo": [], "down:bo": [], "hand:cia": ["5H", "6H"] },
      { stockSize: 0 },
      { swapBeforeStart: false, goOutRestriction: "twoTen" },
    );
    expect(names(s, "bo")).toEqual(["pickUp"]);
    s = act(s, step("bo", "pickUp")).state;
    expect(s.players["bo"]?.data["goOutFreed"]).toBe(true);
    // Later, with the 2 as bo's last card again, it may go.
    s = rig(
      s,
      { pile: ["6H"], "hand:bo": ["2S"], "hand:cia": ["5H"] },
      { stockSize: 0, turn: "bo" },
    );
    expect(names(s, "bo")).toEqual(["play", "pickUp"]);
  });

  it("`goOutRestriction`: forbidden cards may go when taking the pile isn't allowed either", () => {
    // bo plays a 2 with `twoPlayAgain` and must play again; a 10 is all that is left.
    let s = table(
      { pile: ["3C"], "hand:bo": ["2S"], "up:bo": ["10C"], "down:bo": [] },
      { stockSize: 0 },
      { swapBeforeStart: false, goOutRestriction: "twoTen", twoPlayAgain: true },
    );
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["2S"]))).state;
    expect(s.turn).toBe("bo");
    expect(names(s, "bo")).toEqual(["play"]);
    s = act(s, step("bo", "play", idsIn(s, "up:bo", ["10C"]))).state;
    expect(s.players["bo"]?.finished).not.toBeNull();
  });

  it("you may take the pile even when you could play (`voluntaryPickUp`); with it off, only when stuck", () => {
    expect(names(table({ pile: ["3C"], "hand:bo": ["5S", "6H", "7H"] }), "bo").sort()).toEqual([
      "pickUp",
      "play",
    ]);
    const off = table(
      { pile: ["3C"], "hand:bo": ["5S", "6H", "7H"] },
      {},
      { swapBeforeStart: false, voluntaryPickUp: false },
    );
    expect(names(off, "bo")).toEqual(["play"]);
  });
});

describe("table cards (R-SG-SOURCES, R-SG-BLIND)", () => {
  it("with hand and stock empty you play face-up cards, then face-down ones blind", () => {
    let s = table(
      { pile: ["4C"], "up:bo": ["6S", "6D"], "down:bo": ["KS", "3H"] },
      { stockSize: 0 },
    );
    expect(names(s, "bo")).toContain("play");
    s = act(s, step("bo", "play", idsIn(s, "up:bo", ["6S", "6D"]))).state;
    s = rig(
      s,
      {
        pile: ["5C"],
        "down:bo": ["KS", "3H"],
        "hand:cia": ["AS"],
        "hand:anna": ["AD"],
        "up:cia": 1,
        "up:anna": 1,
      },
      { stockSize: 0, turn: "bo" },
    );
    expect(names(s, "bo")).toEqual(["playBlind", "pickUp"]);
    s = act(s, step("bo", "playBlind", idsIn(s, "down:bo", ["KS"])[0])).state;
    expect(codesOf(s, "pile")).toEqual(["5C", "KS"]);
    expect(s.turn).toBe("cia");
  });

  it("a blind card that doesn't fit: the pile and that card go to your hand", () => {
    let s = table({ pile: ["QC"], "up:bo": [], "down:bo": ["3H", "KS"] }, { stockSize: 0 });
    s = act(s, step("bo", "playBlind", idsIn(s, "down:bo", ["3H"])[0])).state;
    expect(codesOf(s, "hand:bo").sort()).toEqual(["3H", "QC"]);
    expect(s.turn).toBe("cia");
  });

  it("hand and face-up cards are never played together (unless `mixHandAndTable`)", () => {
    const zones = { pile: ["4C"], "hand:bo": ["6H"], "up:bo": ["6S"] };
    const plays = (s: GameState) =>
      legalActions(s, "bo", registry).flatMap((a) =>
        a.type === "step" && a.name === "play" ? (a.payloads ?? []) : [],
      );
    expect(plays(table(zones, { stockSize: 0 })).every((p) => (p as string[]).length === 1)).toBe(
      true,
    );
    const mixed = table(zones, { stockSize: 0 }, { swapBeforeStart: false, mixHandAndTable: true });
    expect(plays(mixed).some((p) => (p as string[]).length === 2)).toBe(true);
  });

  it("`turnUp`: the face-down card under a played face-up card turns face up", () => {
    const base = newGame(3, { swapBeforeStart: false, downCards: "turnUp" });
    let s = rig(
      base,
      { pile: ["4C"], "up:bo": ["6S"], "down:bo": ["KH"], "up:cia": 1, "up:anna": 1 },
      { stockSize: 0, turn: "bo" },
    );
    const u = idsIn(s, "up:bo", ["6S"]);
    const d = idsIn(s, "down:bo", ["KH"]);
    s = {
      ...s,
      players: { ...s.players, bo: { ...s.players["bo"], data: { slots: [[u[0], d[0]]] } } },
    } as GameState;
    s = act(s, step("bo", "play", u)).state;
    expect(codesOf(s, "up:bo")).toEqual(["KH"]);
    expect(codesOf(s, "down:bo")).toEqual([]);
  });
});

describe("the start, glass sevens and going out (R-SG-START, R-SG-SEVEN, R-SG-GOOUT)", () => {
  it("a starting 10 is just a card ranked 10; with `firstCardEffects` it burns at once", () => {
    const plain = table({ pile: ["10C"], "hand:bo": ["9S", "JD", "4H"] });
    const plays = legalActions(plain, "bo", registry).find(
      (a) => a.type === "step" && a.name === "play",
    );
    expect(plays?.type === "step" ? plays.payloads?.length : 0).toBe(1); // Only the jack.
    // Deal again with the rule on, seed by seed until a 10 is turned.
    for (let i = 0; i < 200; i++) {
      const s = newGame(2, { swapBeforeStart: false, firstCardEffects: true }, `ten-${i}`);
      if (codesOf(s, "burned").some((c) => c.startsWith("10"))) {
        expect(codesOf(s, "pile")).toEqual([]);
        return;
      }
    }
    throw new Error("no game turned a 10");
  });

  it("`sevenSpecial`: a 7 is glass: it goes on anything, and the next player beats the card under it", () => {
    const options = (sevens: boolean) => {
      const s = table(
        { pile: ["KC", "7D"], "hand:bo": ["8S", "AS", "7H"] },
        {},
        { swapBeforeStart: false, sevenSpecial: sevens },
      );
      const plays = legalActions(s, "bo", registry).find(
        (a) => a.type === "step" && a.name === "play",
      );
      return plays?.type === "step" ? (plays.payloads ?? []) : [];
    };
    // Glass: the king counts, so the ace beats it; the other 7 goes on anything.
    expect(options(true)).toHaveLength(2);
    // Plain: the top 7 counts, so the 8, the ace and the 7 all go.
    expect(options(false)).toHaveLength(3);
  });

  it("`goOutRestriction`: you may not finish on a 2 or a 10", () => {
    const s = table(
      { pile: ["3C"], "hand:bo": ["2S"], "up:bo": [], "down:bo": [] },
      { stockSize: 0 },
      { swapBeforeStart: false, goOutRestriction: "twoTen" },
    );
    expect(names(s, "bo")).toEqual(["pickUp"]);
  });

  it("`lowestCard`: no turned card; the holder of the lowest ordinary card starts", () => {
    const s = newGame(3, { swapBeforeStart: false, firstPlay: "lowestCard" });
    expect(s.zones["pile"]?.cards).toHaveLength(0);
    const lowest = (p: string) =>
      Math.min(
        ...codesOf(s, `hand:${p}`)
          .map((c) => c.slice(0, -1))
          .filter((r) => r !== "2" && r !== "10")
          .map((r) => ({ J: 11, Q: 12, K: 13, A: 14 })[r] ?? Number(r)),
        99,
      );
    const best = Math.min(...s.seatOrder.map(lowest));
    expect(lowest(s.turn as string)).toBe(best);
  });
});

describe("the end (R-SG-END, R-SG-RANKING)", () => {
  it("players finish one by one; the last one holding cards is the skitgubbe", () => {
    let s = table(
      {
        pile: ["3C"],
        "hand:bo": ["KS"],
        "up:bo": [],
        "down:bo": [],
        "hand:cia": ["AS"],
        "up:cia": [],
        "down:cia": [],
      },
      { stockSize: 0 },
    );
    s = act(s, step("bo", "play", idsIn(s, "hand:bo", ["KS"]))).state;
    expect(s.players["bo"]?.finished).toBe(1);
    expect(s.turn).toBe("cia");
    s = act(s, step("cia", "play", idsIn(s, "hand:cia", ["AS"]))).state;
    expect(s.status).toBe("finished");
    expect(s.ranking).toEqual([["bo"], ["cia"], ["anna"]]);
    expect(viewFor(s, "anna", registry).extras["skitgubbe"]).toBe("anna");
  });

  it("random players finish whole games, 2–4 players, every house rule mix; cards are never lost", () => {
    const mixes: Record<string, unknown>[] = [
      {},
      { swapBeforeStart: false, twoPlayAgain: true, sevenSpecial: true },
      { voluntaryPickUp: false, mixHandAndTable: true, pileVisible: "top" },
      {
        goOutRestriction: "twoTenAce",
        downCards: "turnUp",
        firstPlay: "lowestCard",
        firstCardEffects: true,
      },
    ];
    for (let n = 2; n <= 4; n++)
      for (const [i, rules] of mixes.entries())
        for (let seed = 0; seed < 6; seed++) {
          let s = newGame(n, rules as never, `sim-${n}-${i}-${seed}`);
          // Swap phase: everyone ready.
          if (s.step?.id === "swap")
            for (const p of s.seatOrder) s = act(s, step(p, "ready")).state;
          s = playOut(s, seed + 1, 20_000);
          expect(s.status, JSON.stringify(rules)).toBe("finished");
          expect(cardProblems(s)).toEqual([]);
          expect(s.ranking?.flat().sort()).toEqual([...s.seatOrder].sort());
        }
  });
});
