import { asFace, cardName } from "@cards/cardlib";
import {
  type Action,
  type ActionDescriptor,
  applyAction,
  createGame,
  type GameSetup,
  type GameState,
  type Json,
  legalActions,
  type PlayerId,
  type Prompt,
  viewFor,
} from "@cards/engine";
import { describe, expect, it, vi } from "vitest";

// These tests play whole games: give them time (a busy CI machine is slow).
vi.setConfig({ testTimeout: 60_000 });

import { findStep, isMove, randomAction, randomAnswer, stepAction } from "./answers";
import { createHollywoodBot } from "./hollywood";
import { createRandomBot } from "./random";
import { simRegistry } from "./sim";
import { botRng, pick } from "./types";

const registry = simRegistry();
const setup = (houseRules: Record<string, Json> = {}): GameSetup => ({
  game: "hollywood",
  players: ["a", "b", "c", "d"].map((id) => ({ id, name: id })),
  dealer: "a",
  options: { houseRules },
});

const codeOf = (s: GameState, id: string) =>
  cardName(asFace(s.cards[id]?.face))
    .replace("♠", "S")
    .replace("♥", "H")
    .replace("♦", "D")
    .replace("♣", "C")
    .replace(/^Joker.*/, "JK");

/**
 * Stack a fresh game: b (first to play) gets these cards, the discard pile
 * gets `discard` (its last card on top), the stock's top cards are
 * `stockTop` (first = top); everything else stays where it was.
 */
function stacked(
  hand: string[],
  discard: string[],
  houseRules: Record<string, Json> = {},
  stockTop: string[] = [],
): GameState {
  const s = JSON.parse(
    JSON.stringify(createGame(setup(houseRules), registry, "bots")),
  ) as GameState;
  const all = Object.keys(s.cards);
  const taken = new Set<string>();
  const take = (code: string) => {
    const id = all.find((x) => !taken.has(x) && codeOf(s, x) === code);
    if (!id) throw new Error(`no ${code}`);
    taken.add(id);
    return id;
  };
  const handIds = hand.map(take);
  const discardIds = discard.map(take);
  const topIds = stockTop.map(take);
  for (const z of Object.values(s.zones)) z.cards = z.cards.filter((id) => !taken.has(id));
  const bh = s.zones["hand:b"];
  const d = s.zones["discard"];
  const stock = s.zones["stock"];
  if (!bh || !d || !stock) throw new Error("zones");
  // Keep b's hand size: what b had goes to the stock.
  stock.cards.push(...bh.cards);
  bh.cards = handIds;
  stock.cards.push(...d.cards);
  d.cards = discardIds;
  stock.cards.push(...[...topIds].reverse());
  s.where = {};
  for (const z of Object.values(s.zones)) for (const id of z.cards) s.where[id] = z.id;
  return s;
}

function decide(kind: "easy" | "normal", s: GameState, p: PlayerId): Action | null {
  return createHollywoodBot(kind, "t").decide({
    view: viewFor(s, p, registry),
    player: p,
    actions: legalActions(s, p, registry),
  });
}

function act(s: GameState, a: Action | null): GameState {
  if (!a) throw new Error("no action");
  const r = applyAction(s, a, registry);
  if (!r.ok) throw new Error(`${r.error.code} ${r.error.message}`);
  return r.state;
}

const SETS_NEARLY = ["7H", "7S", "9C", "9D", "9H", "2C", "4D", "6S", "KH", "QD"];

describe("answers", () => {
  const prompt = (spec: object): Prompt =>
    ({ id: "p1", step: "s", topic: "t", data: null, ...spec }) as Prompt;

  it("random answers are valid for every prompt kind", () => {
    const rng = botRng("answers");
    for (let i = 0; i < 50; i++) {
      expect([0, 1, 2]).toContain(
        randomAnswer(rng, prompt({ kind: "chooseOne", options: ["x", "y", "z"] })),
      );
      const n = randomAnswer(rng, prompt({ kind: "chooseNumber", min: 2, max: 4 })) as number;
      expect(n >= 2 && n <= 4).toBe(true);
      expect(typeof randomAnswer(rng, prompt({ kind: "confirm" }))).toBe("boolean");
      const cards = randomAnswer(
        rng,
        prompt({ kind: "chooseCards", cards: ["a", "b", "c"], min: 1, max: 2 }),
      ) as string[];
      expect(
        cards.length >= 1 && cards.length <= 2 && cards.every((c) => ["a", "b", "c"].includes(c)),
      ).toBe(true);
      expect(["z1", "z2"]).toContain(
        randomAnswer(rng, prompt({ kind: "chooseZone", zones: ["z1", "z2"] })),
      );
    }
    expect(randomAnswer(rng, prompt({ kind: "chooseZone", zones: [] }))).toBeNull();
  });

  it("builds actions from every descriptor kind", () => {
    const rng = botRng("build");
    const view = viewFor(createGame(setup(), registry, "x"), "b", registry);
    const descriptors: ActionDescriptor[] = [
      { type: "step", name: "go", payloads: [5] },
      { type: "step", name: "free", hint: { x: 1 } },
      { type: "commit", payloads: ["c"] },
      { type: "commit", hint: "h" },
      { type: "answerPrompt", prompt: prompt({ kind: "confirm" }) },
      { type: "react", reaction: "r1", options: ["buy"] },
      { type: "arrange", zones: ["hand:b"] },
      { type: "arrange", zones: [] },
      { type: "closeReaction", reaction: "r1" },
    ];
    const out = descriptors.map((d) => randomAction(rng, "b", d, view));
    expect(out[0]).toEqual({ type: "step", player: "b", name: "go", payload: 5 });
    expect(out[1]).toEqual({ type: "step", player: "b", name: "free", payload: { x: 1 } });
    expect(out[2]).toEqual({ type: "commit", player: "b", payload: "c" });
    expect(out[3]).toEqual({ type: "commit", player: "b", payload: "h" });
    expect(out[4]).toMatchObject({ type: "answerPrompt", player: "b", prompt: "p1" });
    expect(out[5]).toEqual({ type: "react", player: "b", reaction: "r1", answer: "buy" });
    const arranged = out[6] as Action & { type: "arrange" };
    expect([...arranged.order].sort()).toEqual(
      view.zones["hand:b"]?.cards.map((c) => c?.id).sort() as string[],
    );
    expect(out[7]).toBeNull();
    expect(out[8]).toBeNull();
    expect(descriptors.map(isMove)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(isMove({ type: "step", name: "free" })).toBe(false);
    expect(isMove({ type: "step", name: "none", payloads: [] })).toBe(false);
    expect(stepAction("b", "x")).toEqual({ type: "step", player: "b", name: "x" });
    expect(findStep(descriptors, "free")?.hint).toEqual({ x: 1 });
    expect(findStep(descriptors, "nope")).toBeUndefined();
    expect(pick(rng, [])).toBeUndefined();
  });
});

describe("RandomBot", () => {
  it("only makes legal moves and finishes a game", () => {
    let s = createGame(setup({ jokerSwap: true }), registry, "random");
    const bots = Object.fromEntries(s.seatOrder.map((p) => [p, createRandomBot(p)]));
    const rng = botRng("order");
    for (let n = 0; n < 20_000 && s.status === "playing"; n++) {
      const actors = s.seatOrder.filter((p) => legalActions(s, p, registry).some(isMove));
      const p = pick(rng, actors) as string;
      const a = bots[p]?.decide({
        view: viewFor(s, p, registry),
        player: p,
        actions: legalActions(s, p, registry),
      });
      s = act(s, a ?? null);
    }
    expect(s.status).toBe("finished");
  });

  it("sorts its hand when that is all it can do, and returns null with nothing to do", () => {
    const bot = createRandomBot("x");
    const s = createGame(setup(), registry, "x");
    const view = viewFor(s, "c", registry);
    expect(bot.decide({ view, player: "c", actions: legalActions(s, "c", registry) })?.type).toBe(
      "arrange",
    );
    expect(bot.decide({ view, player: "c", actions: [] })).toBeNull();
  });
});

describe("HollywoodBot", () => {
  it.each(["easy", "normal"] as const)(
    "%s: takes a discard that completes a set, then lays down",
    (kind) => {
      let s = stacked(SETS_NEARLY, ["7D"]);
      const draw = decide(kind, s, "b");
      expect(draw).toEqual({ type: "step", player: "b", name: "takeDiscard", payload: null });
      s = act(s, draw);
      const meld = decide(kind, s, "b");
      expect(meld).toMatchObject({ type: "step", name: "meld" });
      s = act(s, meld);
      expect(s.players["b"]?.data["melded"]).toBe(true);
      const next = decide(kind, s, "b");
      expect(next).toMatchObject({ type: "step", name: "discard" });
    },
  );

  it("normal: draws from the stock when the discard doesn't help, and throws a spare card", () => {
    let s = stacked(SETS_NEARLY, ["3S"], {}, ["8C"]);
    const draw = decide("normal", s, "b");
    expect(draw).toMatchObject({ name: "drawStock" });
    s = act(s, draw);
    // Nobody buys (they're asked first); close the question.
    s = act(s, { type: "closeReaction", player: "@host", reaction: s.reaction?.id ?? "" });
    const discard = decide("normal", s, "b") as Action & { type: "step" };
    expect(discard.name).toBe("discard");
    const thrown = codeOf(s, discard.payload as string);
    expect(["7H", "7S", "9C", "9D", "9H"]).not.toContain(thrown);
  });

  it("normal: buys a card it needs while its hand is small, never one it can't use", () => {
    // c holds the near-sets; b draws from the stock with a 7♦ on the discard.
    const s0 = stacked(["2C", "4D", "6S", "8H", "10C", "QD", "KH", "3S", "5H", "9S"], ["7D"]);
    const s = JSON.parse(JSON.stringify(s0)) as GameState;
    const c = s.zones["hand:c"];
    const b = s.zones["hand:b"];
    if (!c || !b) throw new Error("zones");
    // Swap hands so c has the useful cards.
    [c.cards, b.cards] = [b.cards, c.cards];
    for (const id of c.cards) s.where[id] = "hand:c";
    for (const id of b.cards) s.where[id] = "hand:b";
    const asked = act(s, { type: "step", player: "b", name: "drawStock", payload: null });
    expect(asked.reaction?.invited).toContain("c");
    const want = (hand: string[]) => {
      const t = JSON.parse(JSON.stringify(asked)) as GameState;
      const z = t.zones["hand:c"];
      if (!z) throw new Error("zone");
      // Rebuild c's hand from codes, taking cards from the stock.
      const stock = t.zones["stock"];
      if (!stock) throw new Error("stock");
      stock.cards.push(...z.cards);
      z.cards = [];
      for (const code of hand) {
        const i = stock.cards.findIndex((id) => codeOf(t, id) === code);
        z.cards.push(...stock.cards.splice(i, 1));
      }
      t.where = {};
      for (const zz of Object.values(t.zones)) for (const id of zz.cards) t.where[id] = zz.id;
      return (decide("normal", t, "c") as Action & { type: "react" }).answer;
    };
    expect(want(SETS_NEARLY)).toBe("buy");
    expect(want(["2C", "4D", "6S", "8H", "10C", "QD", "KH", "3S", "5H", "9S"])).toBe("pass");
    expect(want([...SETS_NEARLY, "AS", "AD", "JC"])).toBe("pass");
  });

  /** b takes the Q♣ and lays down 7♥ 7♠ joker and 10♣ 10♦ 10♥, keeping 7♦ 10♠ A♠ Q♣. */
  const laidDown = (houseRules: Record<string, Json> = {}) => {
    let s = stacked(["7H", "7S", "JK", "10C", "10D", "10H", "7D", "10S", "AS"], ["QC"], houseRules);
    s = act(s, { type: "step", player: "b", name: "takeDiscard", payload: null });
    const ids = (codes: string[]) => {
      const used = new Set<string>();
      return codes.map((code) => {
        const id = s.zones["hand:b"]?.cards.find(
          (x) => !used.has(x) && codeOf(s, x) === code,
        ) as string;
        used.add(id);
        return id;
      });
    };
    const melds = [{ cards: ids(["7H", "7S", "JK"]) }, { cards: ids(["10C", "10D", "10H"]) }];
    return act(s, { type: "step", player: "b", name: "meld", payload: { melds } as Json });
  };

  it.each(["easy", "normal"] as const)("%s: lays off the most expensive card first", (kind) => {
    const s = laidDown();
    const a = decide(kind, s, "b") as Action & { type: "step" };
    expect(a.name).toBe("layOff");
    expect(codeOf(s, (a.payload as { card: string }).card)).toBe("10S");
  });

  it("normal swaps a joker back when allowed; easy doesn't", () => {
    const s = laidDown({ jokerSwap: true, layOffSameTurn: false });
    const a = decide("normal", s, "b") as Action & { type: "step" };
    expect(a.name).toBe("swapJoker");
    expect(codeOf(s, (a.payload as { card: string }).card)).toBe("7D");
    expect((decide("easy", s, "b") as Action & { type: "step" }).name).toBe("discard");
  });

  it("after laying down it throws its most expensive card, never a joker it can keep", () => {
    const s = laidDown({ layOffSameTurn: false });
    const a = decide("normal", s, "b") as Action & { type: "step" };
    expect(a.name).toBe("discard");
    expect(codeOf(s, a.payload as string)).toBe("AS");
  });

  it("ends the turn when it may not throw its last card", () => {
    let s = stacked(["7H", "7S", "7D", "9C", "9D", "9H"], ["5C"], { goOutByDiscard: false });
    s = act(s, { type: "step", player: "b", name: "takeDiscard", payload: null });
    s = act(s, decide("normal", s, "b"));
    expect(s.players["b"]?.data["melded"]).toBe(true);
    expect(decide("normal", s, "b")).toEqual({
      type: "step",
      player: "b",
      name: "endTurn",
      payload: null,
    });
  });
});
