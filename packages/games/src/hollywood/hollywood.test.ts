/**
 * Hollywood rules (docs/rules/hollywood/RULES_SPEC.md), one describe per rule
 * ID, plus every house rule in its default and alternative values.
 *
 * Default table: 4 players anna, bo, cia, dan; anna deals, so bo plays first
 * and the turn goes bo → cia → dan → anna.
 */
import { asFace, isJoker } from "@cards/cardlib";
import {
  type Action,
  cardProblems,
  createGame,
  type GameState,
  gameOf,
  HOST,
  type Json,
  readContext,
  replay,
  viewFor,
} from "@cards/engine";
import { describe, expect, it } from "vitest";
import { hand, hollywood, MAX_REFILLS } from ".";
import {
  act,
  codesOf,
  hintOf,
  idIn,
  idsIn,
  meldOf,
  newGame,
  payloadsOf,
  playGreedy,
  refused,
  registry,
  rig,
  setupOf,
  step,
  stepNames,
} from "./__tests__/harness";
import { HOUSE_RULES } from "./data/houseRules";

type Layout = Parameters<typeof rig>[1];
const table = (layout: Layout, rules: Record<string, Json> = {}, players = 4) =>
  rig(newGame(players, "t", rules), layout);
const run = (s: GameState, ...actions: Action[]) => actions.reduce((x, a) => act(x, a).state, s);
const take = (p = "bo") => step(p, "takeDiscard");
const close = (s: GameState) =>
  act(s, { type: "closeReaction", player: HOST, reaction: s.reaction?.id ?? "" }).state;
const answer = (s: GameState, p: string, a: string): GameState =>
  act(s, { type: "react", player: p, reaction: s.reaction?.id ?? "", answer: a }).state;
const discard = (s: GameState, p: string, code: string) =>
  step(p, "discard", idIn(s, hand(p), code));
const melded = (s: GameState, p: string) => s.players[p]?.data["melded"] === true;
const meldZones = (s: GameState) => Object.keys(s.zones).filter((z) => z.startsWith("meld:"));
const ext = (s: GameState) => viewFor(s, "spectator", registry).extras as Record<string, Json>;
const allCards = (s: GameState) => Object.keys(s.cards).length;

/** bo holds two sets of three in round 1 (plus fillers); the discard is Q♣. */
const SETS = ["7H", "7S", "7D", "9C", "9D", "9H", "2C", "4D", "6S", "KH"];

describe("R-HW-SETUP", () => {
  it.each([4, 5, 6])(
    "%i players: two decks plus one joker per player, 10 cards each, one card turned",
    (n) => {
      const s = newGame(n, "setup");
      expect(allCards(s)).toBe(104 + n);
      expect(Object.values(s.cards).filter((c) => isJoker(asFace(c.face)))).toHaveLength(n);
      for (const p of s.seatOrder) expect(s.zones[hand(p)]?.cards).toHaveLength(10);
      expect(s.zones["discard"]?.cards).toHaveLength(1);
      expect(s.zones["stock"]?.cards).toHaveLength(104 + n - 10 * n - 1);
      expect(cardProblems(s)).toEqual([]);
    },
  );

  it.each([4, 5, 6])("house rule jokers = %i (HW-1)", (j) => {
    const s = newGame(5, "setup", { jokers: j });
    expect(allCards(s)).toBe(104 + j);
  });

  it("only the owner sees a hand; the stock is hidden; only the discard's top shows", () => {
    const s = newGame(4, "view");
    const v = viewFor(s, "cia", registry);
    expect(v.zones[hand("cia")]?.cards.every((c) => c !== null)).toBe(true);
    expect(v.zones[hand("bo")]?.cards.every((c) => c === null)).toBe(true);
    expect(v.zones["stock"]?.cards.every((c) => c === null)).toBe(true);
    const s2 = table({ discard: ["2C", "3C", "4C"] });
    expect(viewFor(s2, "cia", registry).zones["discard"]?.cards.map((c) => c !== null)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("house rule discardVisible = all shows the whole pile (HW-25)", () => {
    const s = table({ discard: ["2C", "3C", "4C"] }, { discardVisible: "all" });
    expect(viewFor(s, "cia", registry).zones["discard"]?.cards.every((c) => c !== null)).toBe(true);
  });

  it("4–6 players only (a smaller or bigger table is refused)", () => {
    expect(() => newGame(3, "x")).toThrow(/4–6 players/);
    const seven = {
      ...setupOf(6),
      players: ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id, name: id })),
    };
    expect(() => createGame({ ...seven, dealer: "a" }, registry, "x")).toThrow(/4–6 players/);
  });
});

describe("R-HW-DEALER", () => {
  it("the player left of the dealer starts; the deal moves left each round", () => {
    const s = newGame(4, "dealer");
    expect(s.dealer).toBe("anna");
    expect(s.turn).toBe("bo");
    // Play until round 2 starts.
    let g = s;
    for (let seed = 0; g.round === 1; seed++) g = playGreedy(g, `d${seed}`, 1).state;
    expect(g.round).toBe(2);
    expect(g.dealer).toBe("bo");
    expect(g.turn).toBe("cia");
  });
});

describe("R-HW-DRAW", () => {
  it("a turn starts by taking the discard or drawing from the stock, nothing else", () => {
    const s = table({ hands: { bo: SETS } });
    expect(stepNames(s, "bo")).toEqual(["takeDiscard", "drawStock"]);
    expect(stepNames(s, "cia")).toEqual([]);
    expect(refused(s, discard(s, "bo", "KH"))).toBe("ACTION_NOT_ALLOWED");
    expect(refused(s, step("cia", "takeDiscard"))).toBe("NOT_YOUR_TURN");
  });

  it("taking the discard puts it in hand", () => {
    const s = run(table({ hands: { bo: SETS }, discard: ["QC"] }), take());
    expect(codesOf(s, hand("bo"))).toContain("QC");
    expect(s.zones["discard"]?.cards).toEqual([]);
    expect(ext(s)["phase"]).toBe("play");
  });

  it("drawing from the stock takes its top card once nobody buys", () => {
    let s = table({ hands: { bo: SETS }, discard: ["QC"], stock: ["3C"] });
    s = run(s, step("bo", "drawStock"));
    expect(s.reaction?.topic).toBe("buy");
    s = close(s);
    expect(codesOf(s, hand("bo"))).toContain("3C");
    expect(codesOf(s, "discard")).toEqual(["QC"]);
  });
});

describe("R-HW-BUY", () => {
  // bo takes the discard and throws the 2♣; cia then draws from the stock.
  const contested = (rules: Record<string, Json> = {}) => {
    const s = table({ hands: { bo: SETS }, discard: ["QC"], stock: ["3C", "8C", "5S"] }, rules);
    return run(s, take(), discard(s, "bo", "2C"), step("cia", "drawStock"));
  };

  it("everyone but the player in turn and the one who threw the card is asked (HW-13)", () => {
    const s = contested();
    expect(s.reaction?.from).toBe("cia");
    expect([...(s.reaction?.invited ?? [])].sort()).toEqual(["anna", "dan"]);
  });

  it("example 4: the player in turn draws first, then the nearest buyer takes the card plus a penalty card (HW-10)", () => {
    let s = contested();
    s = answer(s, "anna", "buy");
    s = answer(s, "dan", "buy");
    expect(codesOf(s, hand("cia"))).toContain("3C");
    expect(codesOf(s, hand("dan"))).toEqual(expect.arrayContaining(["2C", "8C"]));
    expect(codesOf(s, hand("dan"))).toHaveLength(12);
    expect(codesOf(s, hand("anna"))).toHaveLength(10);
    expect((ext(s)["buys"] as Record<string, number>)["dan"]).toBe(1);
    expect(s.turn).toBe("cia");
  });

  it("a buy needs a penalty card: with none left, nobody buys and the card stays", () => {
    // One stock card (cia draws it); the discard pile is bo's 2♣ on one other card; dan holds the rest.
    const s = table({
      hands: { bo: SETS },
      discard: ["QD", "QC"],
      stock: ["3C"],
      stockSize: 1,
      rest: hand("dan"),
    });
    let t = run(s, take(), discard(s, "bo", "2C"), step("cia", "drawStock"));
    t = answer(answer(t, "anna", "buy"), "dan", "pass");
    expect(codesOf(t, hand("cia"))).toContain("3C");
    expect(codesOf(t, "discard").at(-1)).toBe("2C");
    expect(codesOf(t, hand("anna"))).toHaveLength(10);
    expect((ext(t)["buys"] as Record<string, number>)["anna"]).toBe(0);
  });

  it("a single buyer gets it even if farther away", () => {
    let s = contested();
    s = answer(s, "anna", "buy");
    s = answer(s, "dan", "pass");
    expect(codesOf(s, hand("anna"))).toEqual(expect.arrayContaining(["2C", "8C"]));
  });

  it("the host closing the question counts unanswered players as passing", () => {
    const s = close(contested());
    expect(codesOf(s, hand("cia"))).toContain("3C");
    expect(codesOf(s, "discard")).toEqual(["2C"]);
  });

  it("house rule maxBuysPerRound: unlimited by default, else a limit per player (HW-11)", () => {
    const twice = (rules: Record<string, Json>) => {
      let s = contested(rules);
      s = answer(answer(s, "anna", "pass"), "dan", "buy");
      // cia throws a card; dan draws from the stock: anna and bo may buy (cia threw it).
      s = run(s, discard(s, "cia", codesOf(s, hand("cia"))[0] as string), step("dan", "drawStock"));
      s = answer(answer(s, "anna", "pass"), "bo", "pass");
      // dan throws; anna draws: bo and cia are asked, dan threw it. Then bo throws; cia draws.
      s = run(
        s,
        discard(s, "dan", codesOf(s, hand("dan"))[0] as string),
        step("anna", "drawStock"),
      );
      s = close(s);
      s = run(
        s,
        discard(s, "anna", codesOf(s, hand("anna"))[0] as string),
        step("bo", "drawStock"),
      );
      return s;
    };
    expect(twice({}).reaction?.invited).toContain("dan");
    expect(twice({ maxBuysPerRound: 1 }).reaction?.invited).not.toContain("dan");
  });

  it("house rule buyAfterMeld: players who have laid down may buy by default, not otherwise (HW-12)", () => {
    const withMelded = (rules: Record<string, Json>) => {
      const s = table({ hands: { bo: SETS }, discard: ["QC"] }, rules);
      const d = s.players["dan"];
      if (d) d.data["melded"] = true;
      return run(s, step("bo", "drawStock"));
    };
    expect(withMelded({}).reaction?.invited).toContain("dan");
    expect(withMelded({ buyAfterMeld: false }).reaction?.invited).not.toContain("dan");
  });

  it("no question when nobody may buy", () => {
    const s = table(
      { hands: { bo: SETS }, discard: ["QC"], stock: ["3C"] },
      { buyAfterMeld: false },
    );
    for (const p of ["cia", "dan", "anna"]) {
      const x = s.players[p];
      if (x) x.data["melded"] = true;
    }
    const after = run(s, step("bo", "drawStock"));
    expect(after.reaction).toBeNull();
    expect(codesOf(after, hand("bo"))).toContain("3C");
  });

  it("no question, and only the stock to draw from, when the discard pile is empty", () => {
    const s = table({ hands: { bo: SETS }, discard: [], stock: ["3C"] });
    expect(stepNames(s, "bo")).toEqual(["drawStock"]);
    const after = run(s, step("bo", "drawStock"));
    expect(after.reaction).toBeNull();
    expect(codesOf(after, hand("bo"))).toContain("3C");
  });
});

describe("R-HW-MELD", () => {
  const ready = (rules: Record<string, Json> = {}, h = SETS, round?: number) =>
    run(table({ hands: { bo: h }, discard: ["QC"], ...(round ? { round } : {}) }, rules), take());

  it("the contract can be laid down after drawing; the hint holds a solution", () => {
    const s = ready();
    expect(stepNames(s, "bo")).toContain("meld");
    const hint = hintOf(s, "bo", "meld");
    expect(hint).toBeTruthy();
    const after = run(s, step("bo", "meld", hint ?? null));
    expect(melded(after, "bo")).toBe(true);
    expect(meldZones(after)).toHaveLength(2);
  });

  it("laid-down melds are public zones owned by the player, with their layout", () => {
    const s = ready();
    const after = act(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    const z = after.state.zones["meld:1"];
    expect(z?.owner).toBe("bo");
    expect(z?.visibility).toBe("public");
    expect(((z?.data["layout"] ?? {}) as { kind: string }).kind).toBe("set");
    expect(after.events.some((e) => e.type === "melded")).toBe(true);
    expect(codesOf(after.state, hand("bo"))).toHaveLength(5);
    expect((ext(after.state)["melded"] as Record<string, boolean>)["bo"]).toBe(true);
  });

  it("not offered when the hand can't make the contract, nor before drawing", () => {
    const s = table({ hands: { bo: SETS }, discard: ["QC"] });
    expect(stepNames(s, "bo")).not.toContain("meld");
    const weak = ready({}, ["2C", "4D", "6S", "8H", "10C", "QD", "KH", "3S", "5H", "9C"]);
    expect(stepNames(weak, "bo")).not.toContain("meld");
  });

  it("melds that don't match the contract are refused (round 2: a set and a run of four)", () => {
    const h = ["7H", "7S", "7D", "9C", "9D", "9H", "4C", "5C", "6C", "7C"];
    const s = ready({}, h, 2);
    expect(
      refused(
        s,
        step(
          "bo",
          "meld",
          meldOf(s, "bo", [
            ["7H", "7S", "7D"],
            ["9C", "9D", "9H"],
          ]),
        ),
      ),
    ).toBe("CONTRACT_NOT_MET");
    const ok = step(
      "bo",
      "meld",
      meldOf(s, "bo", [
        ["7H", "7S", "7D"],
        ["4C", "5C", "6C", "7C"],
      ]),
    );
    expect(melded(run(s, ok), "bo")).toBe(true);
  });

  it("round 3: the two runs must be in different suits", () => {
    const h = ["2C", "3C", "4C", "5C", "7C", "8C", "9C", "10C", "KH", "KS"];
    const s = ready({}, h, 3);
    expect(
      refused(
        s,
        step(
          "bo",
          "meld",
          meldOf(s, "bo", [
            ["2C", "3C", "4C", "5C"],
            ["7C", "8C", "9C", "10C"],
          ]),
        ),
      ),
    ).toBe("ACTION_NOT_ALLOWED");
    const h2 = ["2C", "3C", "4C", "5C", "7H", "8H", "9H", "10H", "KH", "KS"];
    const s2 = ready({}, h2, 3);
    expect(
      melded(
        run(
          s2,
          step(
            "bo",
            "meld",
            meldOf(s2, "bo", [
              ["2C", "3C", "4C", "5C"],
              ["7H", "8H", "9H", "10H"],
            ]),
          ),
        ),
        "bo",
      ),
    ).toBe(true);
  });

  it("house rule contractMeldsMayBeLonger: on by default (HW-6)", () => {
    const h = ["7H", "7S", "7D", "7C", "9C", "9D", "9H", "2C", "4D", "6S"];
    const four = (s: GameState) =>
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D", "7C"],
          ["9C", "9D", "9H"],
        ]),
      );
    const s = ready({}, h);
    expect(melded(run(s, four(s)), "bo")).toBe(true);
    const t = ready({ contractMeldsMayBeLonger: false }, h);
    expect(refused(t, four(t))).toBe("CONTRACT_NOT_MET");
  });

  it("the hint obeys contractMeldsMayBeLonger = false (bots send it as it is)", () => {
    const h = ["7H", "7S", "7D", "7C", "9C", "9D", "9H", "9S", "JK", "4D"];
    for (const round of [1, 2, 4]) {
      const s = ready({ contractMeldsMayBeLonger: false }, h, round);
      const hint = hintOf(s, "bo", "meld");
      if (hint !== undefined) expect(melded(run(s, step("bo", "meld", hint)), "bo")).toBe(true);
    }
  });

  it("house rule extraMeldsAtFirstMeld: off by default (HW-7)", () => {
    const h = ["7H", "7S", "7D", "9C", "9D", "9H", "KC", "KD", "KH", "2C"];
    const three = (s: GameState) =>
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
          ["KC", "KD", "KH"],
        ]),
      );
    const s = ready({}, h);
    expect(refused(s, three(s))).toBe("CONTRACT_NOT_MET");
    const t = ready({ extraMeldsAtFirstMeld: true }, h);
    expect(meldZones(run(t, three(t)))).toHaveLength(3);
  });

  it("bad payloads are refused: unknown cards, a card twice, not a meld, wrong shape", () => {
    const s = ready();
    const [a, b, c] = idsIn(s, hand("bo"), ["7H", "7S", "7D"]) as [string, string, string];
    const other = idIn(s, hand("cia"), codesOf(s, hand("cia"))[0] as string);
    const bad: Json[] = [
      null,
      { melds: "x" },
      { melds: [7] },
      { melds: [{ cards: [] }] },
      { melds: [{ cards: [a, b, other] }, { cards: [a, b, c] }] },
      { melds: [{ cards: [a, a, b] }] },
      { melds: [{ cards: [a, b, c] }, { cards: [a, b, c] }] },
      { melds: [{ cards: [a, b, 5] }] },
      { melds: [{ cards: [a, b, c], kind: "pair" }] },
      { melds: [{ cards: [a, b, c], kind: "run" }] },
      { melds: [{ cards: idsIn(s, hand("bo"), ["2C", "4D", "6S"]) }] },
    ];
    for (const payload of bad)
      expect(refused(s, step("bo", "meld", payload))).toBe("INVALID_PAYLOAD");
  });

  it("a meld with a joker that could mean two things needs its layout", () => {
    const s = ready({}, ["5H", "6H", "7H", "JK", "9C", "9D", "9H", "2C", "4D", "QS"], 2);
    const [five, six, seven, joker] = idsIn(s, hand("bo"), ["5H", "6H", "7H", "JK"]) as [
      string,
      string,
      string,
      string,
    ];
    const nines = idsIn(s, hand("bo"), ["9C", "9D", "9H"]);
    // 5♥ 6♥ 7♥ + joker: the joker could be 4♥ or 8♥.
    const cardsOnly = { cards: [five, six, seven, joker] as Json[] };
    expect(refused(s, step("bo", "meld", { melds: [{ cards: nines }, cardsOnly] }))).toBe(
      "INVALID_PAYLOAD",
    );
    const layout = {
      kind: "run",
      suit: "H",
      start: 5,
      cards: [
        { id: five, joker: false, rank: 5, suit: "H" },
        { id: six, joker: false, rank: 6, suit: "H" },
        { id: seven, joker: false, rank: 7, suit: "H" },
        { id: joker, joker: true, rank: 8, suit: "H" },
      ],
    };
    const after = run(s, step("bo", "meld", { melds: [{ cards: nines, kind: "set" }, layout] }));
    expect(melded(after, "bo")).toBe(true);
    expect(((after.zones["meld:2"]?.data["layout"] ?? {}) as { start: number }).start).toBe(5);
    // A layout that lies about a card, or lacks its fields, is refused.
    const lie = { ...layout, cards: layout.cards.map((c, i) => (i === 0 ? { ...c, rank: 4 } : c)) };
    expect(refused(s, step("bo", "meld", { melds: [{ cards: nines }, lie] }))).toBe(
      "INVALID_PAYLOAD",
    );
    const { start: _, ...noStart } = layout;
    expect(refused(s, step("bo", "meld", { melds: [{ cards: nines }, noStart] }))).toBe(
      "INVALID_PAYLOAD",
    );
  });
});

describe("R-HW-LAYOFF", () => {
  // bo lays down 7s and 9s; then cia, holding a 7 and a 9, lays down 4s and Ks.
  const twoMelded = (rules: Record<string, Json> = {}) => {
    let s = table(
      {
        hands: {
          bo: SETS,
          cia: ["4C", "4D", "4H", "KC", "KD", "KS", "7C", "9S", "2D", "3D"],
        },
        discard: ["QC"],
        stock: ["8D", "JC"],
      },
      rules,
    );
    s = run(
      s,
      take(),
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    s = run(s, discard(s, "bo", "KH"));
    s = run(s, step("cia", "takeDiscard"));
    s = run(
      s,
      step(
        "cia",
        "meld",
        meldOf(s, "cia", [
          ["4C", "4D", "4H"],
          ["KC", "KD", "KS"],
        ]),
      ),
    );
    return s;
  };

  it("after laying down, cards can be added to anyone's melds, in the same turn by default", () => {
    const s = twoMelded();
    const options = payloadsOf(s, "cia", "layOff") as { card: string; zone: string }[];
    const zones = new Set(options.map((o) => o.zone));
    expect(zones).toEqual(new Set(["meld:1", "meld:2", "meld:4"]));
    const seven = idIn(s, hand("cia"), "7C");
    const after = act(s, step("cia", "layOff", { card: seven, zone: "meld:1", end: "set" }));
    expect(after.state.zones["meld:1"]?.cards).toContain(seven);
    expect(
      ((after.state.zones["meld:1"]?.data["layout"] ?? {}) as { cards: unknown[] }).cards,
    ).toHaveLength(4);
    expect(after.events.some((e) => e.type === "laidOff")).toBe(true);
  });

  it("not before laying down your own contract", () => {
    const s = table({ hands: { bo: SETS }, discard: ["QC"] });
    expect(stepNames(run(s, take()), "bo")).not.toContain("layOff");
  });

  it("house rule layOffSameTurn = false: only from the next turn (HW-8)", () => {
    const s = twoMelded({ layOffSameTurn: false });
    expect(stepNames(s, "cia")).not.toContain("layOff");
  });

  it("runs grow at either end", () => {
    const h = ["4C", "5C", "6C", "7C", "9C", "9D", "9H", "3C", "8C", "2D"];
    let s = run(table({ hands: { bo: h }, discard: ["QC"], round: 2 }), take());
    s = run(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["9C", "9D", "9H"],
          ["4C", "5C", "6C", "7C"],
        ]),
      ),
    );
    const zone =
      meldZones(s).find(
        (z) => ((s.zones[z]?.data["layout"] ?? {}) as { kind: string }).kind === "run",
      ) ?? "";
    const three = idIn(s, hand("bo"), "3C");
    const eight = idIn(s, hand("bo"), "8C");
    s = run(
      s,
      step("bo", "layOff", { card: three, zone, end: "low" }),
      step("bo", "layOff", { card: eight, zone, end: "high" }),
    );
    expect(codesOf(s, zone)).toEqual(["3C", "4C", "5C", "6C", "7C", "8C"]);
    expect(((s.zones[zone]?.data["layout"] ?? {}) as { start: number }).start).toBe(3);
  });

  it("a card that doesn't fit is refused", () => {
    const s = twoMelded();
    const two = idIn(s, hand("cia"), "2D");
    expect(refused(s, step("cia", "layOff", { card: two, zone: "meld:1", end: "set" }))).toBe(
      "INVALID_PAYLOAD",
    );
  });
});

describe("R-HW-JOKER", () => {
  const meldWith = (
    h: string[],
    melds: string[][],
    rules: Record<string, Json> = {},
    round = 1,
  ) => {
    const s = run(table({ hands: { bo: h }, discard: ["QC"], round }, rules), take());
    return { s, action: step("bo", "meld", meldOf(s, "bo", melds)) };
  };

  it("house rule maxJokersPerSet: one by default, two allowed (HW-15)", () => {
    const h = ["7H", "7S", "JK", "JK", "9C", "9D", "9H", "2C", "4D", "6S"];
    const m = [
      ["7H", "7S", "JK", "JK"],
      ["9C", "9D", "9H"],
    ];
    const a = meldWith(h, m);
    expect(refused(a.s, a.action)).toBe("INVALID_PAYLOAD");
    const b = meldWith(h, m, { maxJokersPerSet: 2 });
    expect(melded(run(b.s, b.action), "bo")).toBe(true);
  });

  it("jokers in a run may not touch; house rule maxJokersPerRun limits them (0 = no limit) (HW-16)", () => {
    // A♥ JK 3♥ JK can only be A-2-3-4.
    const h = ["AH", "JK", "3H", "JK", "9C", "9D", "9H", "2C", "4D", "6S"];
    const m = [
      ["9C", "9D", "9H"],
      ["AH", "JK", "3H", "JK"],
    ];
    const a = meldWith(h, m, {}, 2);
    expect(melded(run(a.s, a.action), "bo")).toBe(true);
    const b = meldWith(h, m, { maxJokersPerRun: 1 }, 2);
    expect(refused(b.s, b.action)).toBe("ACTION_NOT_ALLOWED");
    const adjacent = ["AH", "JK", "JK", "4H", "9C", "9D", "9H", "2C", "4D", "6S"];
    const c = meldWith(
      adjacent,
      [
        ["9C", "9D", "9H"],
        ["AH", "JK", "JK", "4H"],
      ],
      {},
      2,
    );
    expect(refused(c.s, c.action)).toBe("ACTION_NOT_ALLOWED");
  });

  it("house rule minNaturalCards: two natural cards by default, one allowed (HW-21)", () => {
    const h = ["7H", "JK", "JK", "9C", "9D", "9H", "2C", "4D", "6S", "8S"];
    const payload = (s: GameState) => {
      const [seven, j1, j2, ...nines] = idsIn(s, hand("bo"), ["7H", "JK", "JK", "9C", "9D", "9H"]);
      return step("bo", "meld", {
        melds: [{ cards: [seven, j1, j2] as Json[], kind: "set" }, { cards: nines }],
      });
    };
    const a = run(table({ hands: { bo: h }, discard: ["QC"] }, { maxJokersPerSet: 2 }), take());
    expect(refused(a, payload(a))).toBe("ACTION_NOT_ALLOWED");
    const b = run(
      table({ hands: { bo: h }, discard: ["QC"] }, { maxJokersPerSet: 2, minNaturalCards: 1 }),
      take(),
    );
    expect(melded(run(b, payload(b)), "bo")).toBe(true);
  });

  it("house rule jokerSwap: off by default; on, the card that a joker stands for takes its place (HW-19)", () => {
    const build = (rules: Record<string, Json>) => {
      const h = ["7H", "7S", "JK", "9C", "9D", "9H", "7D", "2C", "4D", "6S"];
      let s = run(table({ hands: { bo: h }, discard: ["QC"] }, rules), take());
      s = run(
        s,
        step(
          "bo",
          "meld",
          meldOf(s, "bo", [
            ["7H", "7S", "JK"],
            ["9C", "9D", "9H"],
          ]),
        ),
      );
      return s;
    };
    expect(stepNames(build({}), "bo")).not.toContain("swapJoker");
    const s = build({ jokerSwap: true });
    const options = payloadsOf(s, "bo", "swapJoker") as { card: string; zone: string }[];
    expect(options).toHaveLength(1);
    const after = act(s, step("bo", "swapJoker", options[0] as Json));
    expect(codesOf(after.state, "meld:1").sort()).toEqual(["7D", "7H", "7S"]);
    expect(codesOf(after.state, hand("bo"))).toContain(
      "JK1".slice(0, 0) + codesOf(after.state, hand("bo")).find((c) => c.startsWith("JK")),
    );
    expect(
      after.state.zones[hand("bo")]?.cards.some((id) =>
        isJoker(asFace(after.state.cards[id]?.face)),
      ),
    ).toBe(true);
    expect(after.events.some((e) => e.type === "jokerSwapped")).toBe(true);
    expect(
      refused(s, step("bo", "swapJoker", { card: idIn(s, hand("bo"), "2C"), zone: "meld:1" })),
    ).toBe("INVALID_PAYLOAD");
  });
});

describe("jokerSwap with duplicatesInSets = false", () => {
  it("a set can't take a second card of a suit it already has", () => {
    const h = ["7H", "7S", "JK", "9C", "9D", "9H", "7D", "7H", "4D", "6S"];
    let s = run(
      table({ hands: { bo: h }, discard: ["QC"] }, { jokerSwap: true, duplicatesInSets: false }),
      take(),
    );
    const [a, b, j, ...nines] = idsIn(s, hand("bo"), [
      "7H",
      "7S",
      "JK",
      "9C",
      "9D",
      "9H",
    ]) as string[];
    s = run(
      s,
      step("bo", "meld", {
        melds: [{ cards: [a, b, j] as Json[], kind: "set" }, { cards: nines }],
      }),
    );
    const options = payloadsOf(s, "bo", "swapJoker") as { card: string }[];
    expect(
      options.map((o) => codesOf(s, hand("bo"))[s.zones[hand("bo")]?.cards.indexOf(o.card) ?? -1]),
    ).toEqual(["7D"]);
  });
});

describe("R-HW-ACE and R-HW-DUPES", () => {
  const r2 = (run4: string[], rules: Record<string, Json> = {}) => {
    const h = [...run4, "9C", "9D", "9H", "2D", "5S", "6S"];
    const s = run(
      table({ hands: { bo: h }, discard: ["QC" === run4[0] ? "QD" : "8D"], round: 2 }, rules),
      take(),
    );
    return { s, action: step("bo", "meld", meldOf(s, "bo", [["9C", "9D", "9H"], run4])) };
  };

  it("an ace is low or high, but runs don't go round the corner unless runWrap (HW-18)", () => {
    for (const ok of [
      ["AC", "2C", "3C", "4C"],
      ["JC", "QC", "KC", "AC"],
    ]) {
      const x = r2(ok);
      expect(melded(run(x.s, x.action), "bo")).toBe(true);
    }
    const wrap = ["KC", "AC", "2C", "3C"];
    const a = r2(wrap);
    expect(refused(a.s, a.action)).toBe("ACTION_NOT_ALLOWED");
    const b = r2(wrap, { runWrap: true });
    expect(melded(run(b.s, b.action), "bo")).toBe(true);
  });

  it("house rule duplicatesInSets: a set may hold two cards of one suit by default (HW-17)", () => {
    const h = ["7H", "7H", "7S", "9C", "9D", "9H", "2C", "4D", "6S", "KH"];
    const m = [
      ["7H", "7H", "7S"],
      ["9C", "9D", "9H"],
    ];
    const s = run(table({ hands: { bo: h }, discard: ["QC"] }), take());
    expect(melded(run(s, step("bo", "meld", meldOf(s, "bo", m))), "bo")).toBe(true);
    const t = run(
      table({ hands: { bo: h }, discard: ["QC"] }, { duplicatesInSets: false }),
      take(),
    );
    expect(refused(t, step("bo", "meld", meldOf(t, "bo", m)))).toBe("ACTION_NOT_ALLOWED");
  });
});

describe("R-HW-DISCARD", () => {
  it("a turn ends with a discard; the turn passes left", () => {
    const s = run(table({ hands: { bo: SETS }, discard: ["QC"] }), take());
    const after = act(s, discard(s, "bo", "KH"));
    expect(after.state.turn).toBe("cia");
    expect(codesOf(after.state, "discard")).toEqual(["KH"]);
    expect(ext(after.state)["lastDiscarder"]).toBe("bo");
  });

  it("house rule rediscardTaken: the card just taken can't be thrown back by default (HW-14)", () => {
    const s = run(table({ hands: { bo: SETS }, discard: ["QC"] }), take());
    const q = idIn(s, hand("bo"), "QC");
    expect(payloadsOf(s, "bo", "discard")).not.toContain(q);
    expect(refused(s, step("bo", "discard", q))).toBe("INVALID_PAYLOAD");
    const t = run(
      table({ hands: { bo: SETS }, discard: ["QC"] }, { rediscardTaken: true }),
      take(),
    );
    expect(payloadsOf(t, "bo", "discard")).toContain(idIn(t, hand("bo"), "QC"));
  });

  it("…unless it is the last card in hand", () => {
    let s = run(
      table({ hands: { bo: ["7H", "7S", "7D", "9C", "9D", "9H"] }, discard: ["QC"] }),
      take(),
    );
    s = run(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    expect(payloadsOf(s, "bo", "discard")).toEqual([idIn(s, hand("bo"), "QC")]);
  });
});

describe("R-HW-OUT", () => {
  it("house rule goOutByDiscard: throwing the last card goes out by default (HW-4)", () => {
    // bo has 7♥7♠7♦ 9♣9♦9♥ and takes the 5♣: meld, then the 5♣ is the only card and may go.
    let s = run(
      table({ hands: { bo: ["7H", "7S", "7D", "9C", "9D", "9H"] }, discard: ["5C"] }),
      take(),
    );
    s = run(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    const out = act(s, discard(s, "bo", "5C"));
    expect(out.events.some((e) => e.type === "wentOut" && e["player"] === "bo")).toBe(true);
    expect(out.state.round).toBe(2);
    expect(out.state.results[0]?.points["bo"]).toBe(0);
    expect(cardProblems(out.state)).toEqual([]);
  });

  it("goOutByDiscard = false: the last card can't be thrown; the turn ends with it kept", () => {
    let s = run(
      table(
        { hands: { bo: ["7H", "7S", "7D", "9C", "9D", "9H"] }, discard: ["5C"] },
        { goOutByDiscard: false },
      ),
      take(),
    );
    s = run(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    expect(stepNames(s, "bo")).not.toContain("discard");
    expect(stepNames(s, "bo")).toContain("endTurn");
    const after = run(s, step("bo", "endTurn"));
    expect(after.turn).toBe("cia");
    expect(codesOf(after, hand("bo"))).toEqual(["5C"]);
  });

  it("laying off the last card goes out too", () => {
    let s = run(
      table({ hands: { bo: ["7H", "7S", "7D", "9C", "9D", "9H"] }, discard: ["7C"] }),
      take(),
    );
    s = run(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    const seven = idIn(s, hand("bo"), "7C");
    const out = act(s, step("bo", "layOff", { card: seven, zone: "meld:1", end: "set" }));
    expect(out.events.some((e) => e.type === "wentOut")).toBe(true);
  });

  it("laying down the whole hand goes out at once", () => {
    let s = run(table({ hands: { bo: ["7H", "7S", "9C", "9D", "9H"] }, discard: ["7D"] }), take());
    const out = act(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    expect(out.events.some((e) => e.type === "wentOut")).toBe(true);
    s = out.state;
    expect(s.round).toBe(2);
  });
});

describe("R-HW-R6", () => {
  // Round 6: set + set + run of four, whole hand.
  const r6 = ["7H", "7S", "7D", "9C", "9D", "9H", "4C", "5C", "6C"];

  it("the melds must use the whole hand: going out with no discard (HW-5)", () => {
    const s = run(table({ hands: { bo: r6 }, discard: ["7C"], round: 6 }), take());
    // 7♣ makes a run 4-7♣ or a fourth 7: either way the whole hand is used.
    expect(stepNames(s, "bo")).toContain("meld");
    const out = act(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
          ["4C", "5C", "6C", "7C"],
        ]),
      ),
    );
    expect(out.events.some((e) => e.type === "wentOut")).toBe(true);
    expect(out.state.status).toBe("finished");
  });

  it("a partial meld is refused, and extra melds don't count in round 6", () => {
    const h = [...r6, "KC", "KD"];
    const s = run(
      table({ hands: { bo: h }, discard: ["7C"], round: 6 }, { extraMeldsAtFirstMeld: true }),
      take(),
    );
    expect(stepNames(s, "bo")).not.toContain("meld");
    expect(
      refused(
        s,
        step(
          "bo",
          "meld",
          meldOf(s, "bo", [
            ["7H", "7S", "7D"],
            ["9C", "9D", "9H"],
            ["4C", "5C", "6C", "7C"],
          ]),
        ),
      ),
    ).toBe("ACTION_NOT_ALLOWED");
  });

  it("melds that leave cards over are refused even when the whole hand could be used", () => {
    const h = [...r6, "8C"];
    const s = run(table({ hands: { bo: h }, discard: ["7C"], round: 6 }), take());
    expect(stepNames(s, "bo")).toContain("meld");
    const partial = meldOf(s, "bo", [
      ["7H", "7S", "7D"],
      ["9C", "9D", "9H"],
      ["4C", "5C", "6C", "7C"],
    ]);
    expect(refused(s, step("bo", "meld", partial))).toBe("CONTRACT_NOT_MET");
    const whole = meldOf(s, "bo", [
      ["7H", "7S", "7D"],
      ["9C", "9D", "9H"],
      ["4C", "5C", "6C", "7C", "8C"],
    ]);
    expect(act(s, step("bo", "meld", whole)).events.some((e) => e.type === "wentOut")).toBe(true);
  });

  it("house rule round6NoDiscard = false: the melds may leave one card to throw", () => {
    const h = [...r6, "KC"];
    const s = run(
      table({ hands: { bo: h }, discard: ["7C"], round: 6 }, { round6NoDiscard: false }),
      take(),
    );
    expect(stepNames(s, "bo")).toContain("meld");
    const after = run(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
          ["4C", "5C", "6C", "7C"],
        ]),
      ),
    );
    expect(codesOf(after, hand("bo"))).toEqual(["KC"]);
    const out = act(after, discard(after, "bo", "KC"));
    expect(out.events.some((e) => e.type === "wentOut")).toBe(true);
    // Two left over is still too many.
    const t = run(
      table({ hands: { bo: [...h, "KD"] }, discard: ["7C"], round: 6 }, { round6NoDiscard: false }),
      take(),
    );
    expect(
      refused(
        t,
        step(
          "bo",
          "meld",
          meldOf(t, "bo", [
            ["7H", "7S", "7D"],
            ["9C", "9D", "9H"],
            ["4C", "5C", "6C", "7C"],
          ]),
        ),
      ),
    ).toBe("ACTION_NOT_ALLOWED");
  });
});

describe("house rule newMeldsAfterContract (HW-9)", () => {
  it("off by default; on, more melds may be laid down later", () => {
    const h = ["7H", "7S", "7D", "9C", "9D", "9H", "KC", "KD", "KH", "2C"];
    const build = (rules: Record<string, Json>) => {
      const s = run(table({ hands: { bo: h }, discard: ["QC"] }, rules), take());
      return run(
        s,
        step(
          "bo",
          "meld",
          meldOf(s, "bo", [
            ["7H", "7S", "7D"],
            ["9C", "9D", "9H"],
          ]),
        ),
      );
    };
    expect(stepNames(build({}), "bo")).not.toContain("newMeld");
    const s = build({ newMeldsAfterContract: true });
    const ks = idsIn(s, hand("bo"), ["KC", "KD", "KH"]);
    const after = run(s, step("bo", "newMeld", { cards: ks }));
    expect(meldZones(after)).toHaveLength(3);
    expect(
      refused(s, step("bo", "newMeld", { cards: idsIn(s, hand("bo"), ["2C", "QC", "KC"]) })),
    ).toBe("INVALID_PAYLOAD");
  });
});

describe("R-HW-STOCK", () => {
  it("an empty stock is refilled from the discard pile, keeping its top card (HW-23)", () => {
    // One card in the stock; all the other free cards lie in the discard pile.
    const s = table({ hands: { bo: SETS }, stock: ["3C"], stockSize: 1 });
    let t = close(run(s, step("bo", "drawStock")));
    expect(t.zones["stock"]?.cards).toEqual([]);
    const kh = idIn(t, hand("bo"), "KH");
    t = run(t, step("bo", "discard", kh));
    const pile = t.zones["discard"]?.cards.length ?? 0;
    const after = act(run(t, step("cia", "drawStock")), {
      type: "closeReaction",
      player: HOST,
      reaction: run(t, step("cia", "drawStock")).reaction?.id ?? "",
    });
    expect(after.events.some((e) => e.type === "stockRefilled" && e["cards"] === pile - 1)).toBe(
      true,
    );
    expect(after.state.zones["discard"]?.cards).toEqual([kh]);
    expect(after.state.zones["stock"]?.cards).toHaveLength(pile - 2);
    expect(cardProblems(after.state)).toEqual([]);
  });

  it("if the stock can't give a card even then, the round ends and everyone scores", () => {
    // The stock is empty and the discard pile has one card; dan holds the rest.
    const s = table({ hands: { bo: SETS }, discard: ["QC"], stockSize: 0, rest: hand("dan") });
    const t = run(s, take());
    const out = act(t, discard(t, "bo", "KH"));
    expect(out.events.some((e) => e.type === "roundStuck")).toBe(true);
    expect(out.state.round).toBe(2);
    expect(Object.values(out.state.results[0]?.points ?? {}).every((p) => p > 0)).toBe(true);
  });

  it("the stock is rebuilt at most MAX_REFILLS times per round; then the round ends (HW-30)", () => {
    // The stock is empty and the discard pile holds three cards; dan holds the rest.
    const after = (used: number) => {
      const s = table({
        hands: { bo: SETS },
        discard: ["2D", "3D", "QC"],
        stockSize: 0,
        rest: hand("dan"),
      });
      expect(s.data["refills"]).toBe(0);
      s.data["refills"] = used;
      const t = run(s, take());
      return act(t, discard(t, "bo", "KH"));
    };
    const ok = after(MAX_REFILLS - 1);
    expect(ok.events.some((e) => e.type === "roundStuck")).toBe(false);
    const refilled = run(close(run(ok.state, step("cia", "drawStock"))));
    expect(refilled.data["refills"]).toBe(MAX_REFILLS);
    expect(after(MAX_REFILLS).events.some((e) => e.type === "roundStuck")).toBe(true);
  });

  it("house rule stockEmpty = endRound: the round ends as soon as the stock is empty", () => {
    const layout = { hands: { bo: SETS }, stock: ["3C"], stockSize: 1 };
    const play = (rules: Record<string, Json>) => {
      const t = close(run(table(layout, rules), step("bo", "drawStock")));
      return act(t, discard(t, "bo", "KH"));
    };
    expect(play({}).events.some((e) => e.type === "roundStuck")).toBe(false);
    const out = play({ stockEmpty: "endRound" });
    expect(out.events.some((e) => e.type === "roundStuck")).toBe(true);
    expect(out.state.round).toBe(2);
  });
});

describe("R-HW-SCORE", () => {
  const finish = (rules: Record<string, Json> = {}) => {
    const s = run(
      table(
        {
          hands: {
            bo: ["7H", "7S", "7D", "9C", "9D", "9H"],
            cia: ["AC", "2C", "9S", "10C", "JC", "QC", "KC", "JK", "3D", "4D"],
            dan: ["2S", "3S", "4S", "5S", "6S", "7C", "8C", "8S", "9H", "10D"],
            anna: ["AS", "AH", "AD", "KS", "KH", "KD", "QS", "QH", "QD", "JS"],
          },
          discard: ["5C"],
        },
        rules,
      ),
      take(),
    );
    const m = run(
      s,
      step(
        "bo",
        "meld",
        meldOf(s, "bo", [
          ["7H", "7S", "7D"],
          ["9C", "9D", "9H"],
        ]),
      ),
    );
    return act(m, discard(m, "bo", "5C")).state;
  };

  it("cards left in hand cost A 15, 2–9 5, 10–K 10, joker 25; going out costs nothing", () => {
    const s = finish();
    expect(s.results[0]?.points).toEqual({
      anna: 3 * 15 + 6 * 10 + 10,
      bo: 0,
      cia: 15 + 5 + 5 + 4 * 10 + 25 + 10,
      dan: 8 * 5 + 5 + 10 + 0,
    });
    expect(s.players["anna"]?.score).toBe(115);
  });

  it("the counted hands are shown to everyone, as faces only (view extra lastRound)", () => {
    const s = finish();
    for (const viewer of ["anna", "bo", "spectator"] as const) {
      const last = viewFor(s, viewer, registry).extras["lastRound"] as {
        round: number;
        wentOut: string | null;
        hands: Record<string, unknown[]>;
        points: Record<string, number>;
      };
      expect(last.round).toBe(1);
      expect(last.wentOut).toBe("bo");
      expect(last.points).toEqual(s.results[0]?.points);
      expect(last.hands["bo"]).toEqual([]);
      expect(last.hands["anna"]).toHaveLength(10);
      // No card IDs: they are reused by the next round's shuffle.
      expect(JSON.stringify(last)).not.toMatch(/"id"/);
    }
    expect(viewFor(newGame(), "anna", registry).extras["lastRound"]).toBeNull();
  });

  it("house rule goOutBonus: none by default; otherwise subtracted for going out (HW-28)", () => {
    expect(finish({ goOutBonus: 10 }).results[0]?.points["bo"]).toBe(-10);
    expect(finish({ goOutBonus: 10 }).players["bo"]?.score).toBe(-10);
  });
});

describe("R-HW-END", () => {
  const ranked = (
    scores: Record<string, number>,
    results: Record<string, number>[],
    rules: Record<string, Json> = {},
  ) => {
    const s = JSON.parse(JSON.stringify(newGame(4, "end", rules))) as GameState;
    for (const [p, v] of Object.entries(scores)) {
      const x = s.players[p];
      if (x) x.score = v;
    }
    s.results = results.map((points, i) => ({ round: i + 1, points }));
    return hollywood.ranking(readContext(s, gameOf(registry, "hollywood")));
  };

  it("lowest total wins; equal totals share a place", () => {
    expect(ranked({ anna: 50, bo: 20, cia: 50, dan: 80 }, [])).toEqual([
      ["bo"],
      ["anna", "cia"],
      ["dan"],
    ]);
  });

  it("house rule tieBreak = lastRounds: ties go to the better last round, then the one before (HW-27)", () => {
    const results = [
      { anna: 10, bo: 0, cia: 30, dan: 0 },
      { anna: 40, bo: 20, cia: 20, dan: 80 },
    ];
    expect(
      ranked({ anna: 50, bo: 20, cia: 50, dan: 80 }, results, { tieBreak: "lastRounds" }),
    ).toEqual([["bo"], ["cia"], ["anna"], ["dan"]]);
    const same = [{ anna: 10, bo: 0, cia: 10, dan: 0 }];
    expect(ranked({ anna: 10, bo: 0, cia: 10, dan: 0 }, same, { tieBreak: "lastRounds" })).toEqual([
      ["bo", "dan"],
      ["anna", "cia"],
    ]);
  });
});

describe("view extras", () => {
  it("show the round's contract, the phase, who has laid down and bought", () => {
    const s = newGame(4, "view");
    const e = ext(s);
    expect(e["contract"]).toEqual({
      round: 1,
      parts: [
        { kind: "set", min: 3 },
        { kind: "set", min: 3 },
      ],
      runsDistinctSuits: false,
      wholeHand: false,
    });
    expect(e["phase"]).toBe("draw");
    expect(e["melded"]).toEqual({ anna: false, bo: false, cia: false, dan: false });
    expect(e["buys"]).toEqual({ anna: 0, bo: 0, cia: 0, dan: 0 });
    expect(e["wentOut"]).toBeNull();
    const r6 = ext(table({ round: 6 }))["contract"] as Record<string, Json>;
    expect(r6["wholeHand"]).toBe(true);
    expect(ext(table({ round: 3 }))["contract"]).toMatchObject({ runsDistinctSuits: true });
  });
});

describe("whole games", () => {
  it.each([
    [4, "b"],
    [5, "a"],
    [6, "a"],
  ])(
    "%i players play all six rounds; cards are conserved; a replay gives the same game",
    (n, seed) => {
      const start = newGame(n, seed);
      const { state, log, events } = playGreedy(start, `m${seed}`, 6000);
      expect(state.status).toBe("finished");
      expect(state.results).toHaveLength(6);
      expect(events.filter((e) => e.type === "wentOut" || e.type === "roundStuck")).toHaveLength(6);
      for (const p of state.seatOrder)
        expect(state.players[p]?.score).toBe(
          state.results.reduce((sum, r) => sum + (r.points[p] ?? 0), 0),
        );
      expect(state.ranking?.flat().sort()).toEqual([...state.seatOrder].sort());
      expect(cardProblems(state)).toEqual([]);
      expect(allCards(state)).toBe(104 + n);
      const again = replay(
        {
          game: "hollywood",
          players: start.seatOrder.map((id) => ({ id, name: id })),
          dealer: "anna",
        },
        seed,
        log,
        registry,
      );
      expect(again).toEqual(state);
    },
  );

  it("invariants hold move by move: conservation, hidden hands, bounded hand sizes", () => {
    for (const seed of ["i1", "i2", "i3"]) {
      let s = newGame(5, seed, { maxBuysPerRound: 2, goOutBonus: 5, jokerSwap: true });
      for (let m = 0; m < 400 && s.status === "playing"; m++) {
        s = playGreedy(s, `${seed}-${m}`, 1).state;
        expect(cardProblems(s)).toEqual([]);
        const v = viewFor(s, "cia", registry);
        for (const p of s.seatOrder)
          if (p !== "cia") expect(v.zones[hand(p)]?.cards.every((c) => c === null)).toBe(true);
        for (const p of s.seatOrder)
          expect((ext(s)["buys"] as Record<string, number>)[p]).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe("house rules", () => {
  it("every key in HOUSE_RULES is tested above", () => {
    const tested = [
      "jokers",
      "goOutByDiscard",
      "round6NoDiscard",
      "contractMeldsMayBeLonger",
      "extraMeldsAtFirstMeld",
      "layOffSameTurn",
      "newMeldsAfterContract",
      "maxBuysPerRound",
      "buyAfterMeld",
      "rediscardTaken",
      "maxJokersPerSet",
      "maxJokersPerRun",
      "duplicatesInSets",
      "runWrap",
      "jokerSwap",
      "minNaturalCards",
      "stockEmpty",
      "discardVisible",
      "tieBreak",
      "goOutBonus",
    ];
    expect(HOUSE_RULES.map((r) => r.key).sort()).toEqual([...tested].sort());
  });
});
