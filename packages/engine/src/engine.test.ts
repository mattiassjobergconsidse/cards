import { describe, expect, it } from "vitest";
import { down, hand } from "./__tests__/miniCards";
import { act, newGame, registry, registryWith, setup } from "./__tests__/play";
import {
  applyAction,
  cardProblems,
  createGame,
  createGameWithEvents,
  isJsonValue,
  legalActions,
  replay,
} from "./engine";
import type { Action, GameState, Json } from "./types";
import { HOST } from "./types";

/** Play the pre-play steps: everyone bids 0, announces in turn, gets ready. */
function toPlay(state: GameState): GameState {
  let s = state;
  for (const p of s.seatOrder) s = act(s, { type: "commit", player: p, payload: 0 }).state;
  while (s.step?.id === "announce") {
    const p = s.step.involved[s.step.turn] as string;
    s = act(s, { type: "step", player: p, name: "announce", payload: null }).state;
  }
  for (const p of s.seatOrder)
    s = act(s, { type: "step", player: p, name: "ready", payload: null }).state;
  for (const p of s.seatOrder)
    s = act(s, { type: "commit", player: p, payload: s.zones[hand(p)]?.cards[0] as string }).state;
  expect(s.step?.id).toBe("play");
  return s;
}

const step = (player: string, name: string, payload: Json = null): Action => ({
  type: "step",
  player,
  name,
  payload,
});

describe("createGame", () => {
  it("deals from the dealer's left and starts with the first step that waits", () => {
    const { state, events } = createGameWithEvents(setup(3), registry, "deal");
    expect(cardProblems(state)).toEqual([]);
    for (const p of state.seatOrder) {
      expect(state.zones[hand(p)]?.cards).toHaveLength(3);
      expect(state.zones[down(p)]?.cards).toHaveLength(1);
    }
    expect(state.zones["discard"]?.cards).toHaveLength(1);
    expect(state.zones["stock"]?.cards).toHaveLength(24 - 15 - 1);
    expect(state.step?.id).toBe("bid");
    expect(events.map((e) => e.type)).toContain("gameStarted");
    // Dealt one at a time, starting left of the dealer (p1 → p2 first).
    const firstDeal = events.find((e) => e.type === "cardsMoved" && e["from"] === "stock");
    expect(firstDeal?.["to"]).toBe(hand("p2"));
  });

  it("is deterministic per seed and differs across seeds", () => {
    expect(newGame(3, "a")).toEqual(newGame(3, "a"));
    expect(newGame(3, "a").zones).not.toEqual(newGame(3, "b").zones);
  });

  it("picks a random dealer from the seed when none is given", () => {
    const s = createGame({ ...setup(4), dealer: undefined } as never, registry, "x");
    expect(s.seatOrder).toContain(s.dealer);
  });

  it("rejects invalid setups", () => {
    expect(() => createGame(setup(1), registry, "s")).toThrow(RangeError);
    expect(() => createGame(setup(5), registry, "s")).toThrow(RangeError);
    expect(() => createGame({ ...setup(2), game: "nope" }, registry, "s")).toThrow(/unknown game/);
    expect(() => createGame({ ...setup(2), dealer: "zz" }, registry, "s")).toThrow(/dealer/);
    const dup = {
      ...setup(2),
      players: [
        { id: "a", name: "A" },
        { id: "a", name: "B" },
      ],
    };
    expect(() => createGame(dup, registry, "s")).toThrow(/unique/);
    const host = {
      ...setup(2),
      players: [
        { id: HOST, name: "A" },
        { id: "b", name: "B" },
      ],
    };
    expect(() => createGame(host, registry, "s")).toThrow(/invalid player/);
    expect(() => createGame(setup(2, { handSize: 9 }), registry, "s")).toThrow(/not allowed/);
    expect(() => createGame(setup(2, { nope: 1 }), registry, "s")).toThrow(/unknown house rule/);
  });

  it("fills in house-rule defaults", () => {
    expect(newGame(2).options.houseRules).toEqual({ claimPenalty: true, handSize: 3 });
    expect(newGame(2, "s", { handSize: 2 }).zones[hand("p1")]?.cards).toHaveLength(2);
  });
});

describe("step kinds", () => {
  it("lockstep: commits are collected, then resolved together", () => {
    let s = newGame(3);
    expect(legalActions(s, "p1", registry)[0]).toEqual({ type: "commit", payloads: [0, 1] });
    s = act(s, { type: "commit", player: "p1", payload: 1 }).state;
    expect(s.step?.players["p1"]?.commit).toBe(1);
    const again = applyAction(s, { type: "commit", player: "p1", payload: 0 }, registry);
    expect(again.ok || again.error.code).toBe("ACTION_NOT_ALLOWED");
    const bad = applyAction(s, { type: "commit", player: "p2", payload: 7 }, registry);
    expect(bad.ok || bad.error.code).toBe("INVALID_PAYLOAD");
    s = act(s, { type: "commit", player: "p2", payload: 0 }).state;
    const { state, events } = act(s, { type: "commit", player: "p3", payload: 1 });
    expect(events.find((e) => e.type === "bidsRevealed")?.["bids"]).toEqual({
      p1: 1,
      p2: 0,
      p3: 1,
    });
    expect(state.step?.id).toBe("announce");
  });

  it("sequential: players act one at a time in turn order", () => {
    let s = newGame(3);
    for (const p of s.seatOrder) s = act(s, { type: "commit", player: p, payload: 0 }).state;
    expect(s.step?.involved).toEqual(["p2", "p3", "p1"]);
    const early = applyAction(s, step("p3", "announce"), registry);
    expect(early.ok || early.error.code).toBe("NOT_YOUR_TURN");
    expect(legalActions(s, "p3", registry)).toEqual([{ type: "arrange", zones: [hand("p3")] }]);
    s = act(s, step("p2", "announce")).state;
    s = act(s, step("p3", "announce")).state;
    s = act(s, step("p1", "announce")).state;
    expect(s.step?.id).toBe("ready");
  });

  it("simultaneous: any order; the step ends when all are done", () => {
    let s = newGame(2);
    for (const p of s.seatOrder) s = act(s, { type: "commit", player: p, payload: 0 }).state;
    s = act(s, step("p2", "announce")).state;
    s = act(s, step("p1", "announce")).state;
    s = act(s, step("p1", "ready")).state;
    const twice = applyAction(s, step("p1", "ready"), registry);
    expect(twice.ok || twice.error.code).toBe("ACTION_NOT_ALLOWED");
    s = act(s, step("p2", "ready")).state;
    expect(s.step?.id).toBe("swap");
  });

  it("turns: only the player in turn acts; unknown or unlisted actions are rejected", () => {
    const s = toPlay(newGame(3));
    expect(applyAction(s, step("p3", "takeDiscard"), registry)).toMatchObject({
      ok: false,
      error: { code: "NOT_YOUR_TURN" },
    });
    expect(applyAction(s, step("p2", "fly"), registry)).toMatchObject({
      ok: false,
      error: { code: "ACTION_NOT_ALLOWED" },
    });
    expect(applyAction(s, step("p2", "takeDiscard", 5), registry)).toMatchObject({
      ok: false,
      error: { code: "INVALID_PAYLOAD" },
    });
    const next = act(s, step("p2", "takeDiscard")).state;
    expect(next.zones[hand("p2")]?.cards).toHaveLength(4);
    expect(
      legalActions(next, "p2", registry).map((a) => (a.type === "step" ? a.name : a.type)),
    ).toEqual(["play", "discard", "flip", "playForehead", "arrange"]);
  });
});

describe("reactions", () => {
  it("others may claim; the nearest after the player in turn wins and pays a penalty card", () => {
    let s = toPlay(newGame(4)); // turn: p2; order after p2: p3, p4, p1
    const top = s.zones["discard"]?.cards.at(-1) as string;
    const r = act(s, step("p2", "drawStock"));
    s = r.state;
    expect(s.reaction?.invited).toEqual(["p1", "p3", "p4"]);
    expect(s.reaction?.data).toEqual({ card: top });
    // Nobody may take step actions while a reaction is open.
    expect(applyAction(s, step("p2", "play", "c1"), registry)).toMatchObject({
      ok: false,
      error: { code: "REACTION_OPEN" },
    });
    expect(legalActions(s, "p2", registry).map((a) => a.type)).toEqual(["arrange"]);
    const id = s.reaction?.id as string;
    s = act(s, { type: "react", player: "p1", reaction: id, answer: "claim" }).state;
    expect(
      applyAction(s, { type: "react", player: "p1", reaction: id, answer: "pass" }, registry),
    ).toMatchObject({ ok: false });
    expect(
      applyAction(s, { type: "react", player: "p2", reaction: id, answer: "claim" }, registry),
    ).toMatchObject({ ok: false });
    expect(
      applyAction(s, { type: "react", player: "p3", reaction: id, answer: "maybe" }, registry),
    ).toMatchObject({ ok: false, error: { code: "INVALID_ANSWER" } });
    s = act(s, { type: "react", player: "p4", reaction: id, answer: "claim" }).state;
    const last = act(s, { type: "react", player: "p3", reaction: id, answer: "pass" });
    s = last.state;
    expect(s.reaction).toBeNull();
    // p4 (2 seats after p2) beats p1 (3 seats after).
    expect(s.zones[hand("p4")]?.cards).toContain(top);
    expect(s.zones[hand("p4")]?.cards).toHaveLength(5); // + claimed + penalty
    expect(s.zones[hand("p2")]?.cards).toHaveLength(4);
    expect(last.events.find((e) => e.type === "reactionClosed")?.["answers"]).toEqual({
      p1: "claim",
      p3: "pass",
      p4: "claim",
    });
  });

  it("without the penalty house rule the claimer takes only the card", () => {
    let s = toPlay(newGame(2, "seed", { claimPenalty: false }));
    s = act(s, step("p2", "drawStock")).state;
    s = act(s, {
      type: "react",
      player: "p1",
      reaction: s.reaction?.id as string,
      answer: "claim",
    }).state;
    expect(s.zones[hand("p1")]?.cards).toHaveLength(4);
  });

  it("only the host can close a reaction; unanswered players pass", () => {
    let s = toPlay(newGame(3));
    s = act(s, step("p2", "drawStock")).state;
    const id = s.reaction?.id as string;
    expect(legalActions(s, HOST, registry)).toEqual([{ type: "closeReaction", reaction: id }]);
    expect(
      applyAction(s, { type: "closeReaction", player: "p1", reaction: id }, registry),
    ).toMatchObject({ ok: false, error: { code: "HOST_ONLY" } });
    expect(
      applyAction(s, { type: "closeReaction", player: HOST, reaction: "r999" }, registry),
    ).toMatchObject({ ok: false, error: { code: "NO_SUCH_REACTION" } });
    s = act(s, { type: "react", player: "p3", reaction: id, answer: "claim" }).state;
    const r = act(s, { type: "closeReaction", player: HOST, reaction: id });
    expect(r.events.find((e) => e.type === "reactionClosed")?.["answers"]).toEqual({
      p1: "pass",
      p3: "claim",
    });
    expect(r.state.reaction).toBeNull();
    expect(legalActions(r.state, HOST, registry)).toEqual([]);
  });
});

describe("prompts", () => {
  /** Rig p2's hand so the first card has the wanted rank. */
  function withCard(state: GameState, r: number): { state: GameState; card: string } {
    const card = Object.keys(state.cards).find(
      (c) =>
        (state.cards[c]?.face as { r: number } | undefined)?.r === r &&
        state.where[c] !== hand("p2"),
    ) as string;
    const from = state.where[card] as string;
    const s = JSON.parse(JSON.stringify(state)) as GameState;
    const src = s.zones[from];
    const dst = s.zones[hand("p2")];
    if (!src || !dst) throw new Error("zones");
    src.cards = src.cards.filter((c) => c !== card);
    dst.cards.push(card);
    s.where[card] = hand("p2");
    return { state: s, card };
  }

  it("a prompt blocks the player's own step actions until answered, then routes to the step", () => {
    const base = act(toPlay(newGame(3)), step("p2", "takeDiscard")).state;
    const { state, card } = withCard(base, 1);
    let s = act(state, step("p2", "play", card)).state;
    const prompt = s.players["p2"]?.prompts[0];
    expect(prompt).toMatchObject({ kind: "chooseOne", topic: "bonus", step: "play" });
    expect(legalActions(s, "p2", registry)[0]).toEqual({ type: "answerPrompt", prompt });
    expect(
      applyAction(s, step("p2", "discard", s.zones[hand("p2")]?.cards[0] as string), registry),
    ).toMatchObject({ ok: false, error: { code: "PROMPT_PENDING" } });
    expect(
      applyAction(s, { type: "answerPrompt", player: "p2", prompt: "q999", answer: 0 }, registry),
    ).toMatchObject({ ok: false, error: { code: "NO_SUCH_PROMPT" } });
    expect(
      applyAction(
        s,
        { type: "answerPrompt", player: "p2", prompt: prompt?.id as string, answer: 5 },
        registry,
      ),
    ).toMatchObject({ ok: false, error: { code: "INVALID_ANSWER" } });
    s = act(s, {
      type: "answerPrompt",
      player: "p2",
      prompt: prompt?.id as string,
      answer: 1,
    }).state;
    expect(s.players["p2"]?.score).toBe(2);
    expect(s.players["p2"]?.prompts).toEqual([]);
  });

  it("chooseCards: the chosen card goes to the next player", () => {
    const base = act(toPlay(newGame(3)), step("p2", "takeDiscard")).state;
    const { state, card } = withCard(base, 7);
    let s = act(state, step("p2", "play", card)).state;
    const prompt = s.players["p2"]?.prompts[0];
    expect(prompt?.kind).toBe("chooseCards");
    const give = s.zones[hand("p2")]?.cards[0] as string;
    s = act(s, {
      type: "answerPrompt",
      player: "p2",
      prompt: prompt?.id as string,
      answer: [give],
    }).state;
    expect(s.where[give]).toBe(hand("p3"));
  });
});

describe("arrange", () => {
  it("reorders your own hand, any time, and nothing else", () => {
    const s = newGame(3);
    const cards = [...(s.zones[hand("p3")]?.cards ?? [])];
    const order = [...cards].reverse();
    const r = act(s, { type: "arrange", player: "p3", zone: hand("p3"), order });
    expect(r.state.zones[hand("p3")]?.cards).toEqual(order);
    expect(r.events).toEqual([{ type: "arranged", zone: hand("p3"), only: ["p3"] }]);
    expect(
      applyAction(s, { type: "arrange", player: "p1", zone: hand("p3"), order }, registry),
    ).toMatchObject({ ok: false, error: { code: "ACTION_NOT_ALLOWED" } });
    expect(
      applyAction(
        s,
        { type: "arrange", player: "p3", zone: hand("p3"), order: cards.slice(1) },
        registry,
      ),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PAYLOAD" } });
    expect(
      applyAction(s, { type: "arrange", player: "p3", zone: "stock", order: [] }, registry),
    ).toMatchObject({ ok: false });
  });
});

describe("untrusted input", () => {
  it("rejects malformed actions with MALFORMED_ACTION and never throws", () => {
    const s = newGame(2);
    const junk: unknown[] = [
      null,
      42,
      [],
      {},
      { type: "step", player: 1 },
      { type: "step", player: "p1" },
      { type: "step", player: "p1", name: "x", payload: () => 1 },
      { type: "commit", player: "p1", payload: Number.NaN },
      { type: "answerPrompt", player: "p1", prompt: 3, answer: 1 },
      { type: "react", player: "p1", reaction: "r1", answer: undefined },
      { type: "arrange", player: "p1", zone: "x", order: [1] },
      { type: "closeReaction", player: HOST },
      { type: "closeReaction", player: HOST, reaction: "r1", answer: new Map() },
      { type: "step", player: "p1", name: "x", extra: 1 },
      Object.assign(Object.create({ inherited: true }), { type: "step", player: "p1", name: "x" }),
      { type: "teleport", player: "p1" },
    ];
    for (const a of junk) {
      const r = applyAction(s, a as Action, registry);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("MALFORMED_ACTION");
    }
  });

  it("rejects unknown players, prototype keys and moves after the end", () => {
    const s = newGame(2);
    for (const player of ["zz", "__proto__", "constructor"]) {
      expect(applyAction(s, { type: "commit", player, payload: 0 }, registry)).toMatchObject({
        ok: false,
        error: { code: "UNKNOWN_PLAYER" },
      });
      expect(legalActions(s, player, registry)).toEqual([]);
    }
    const done = { ...s, status: "finished" as const };
    expect(applyAction(done, { type: "commit", player: "p1", payload: 0 }, registry)).toMatchObject(
      { ok: false, error: { code: "GAME_FINISHED" } },
    );
    expect(legalActions(done, "p1", registry)).toEqual([]);
  });

  it("isJsonValue accepts plain JSON only", () => {
    expect(isJsonValue({ a: [1, "x", null, true] })).toBe(true);
    expect(isJsonValue(Object.create(null))).toBe(true);
    for (const v of [
      undefined,
      Number.POSITIVE_INFINITY,
      new Map(),
      () => 1,
      Symbol("s"),
      [[[[[[[[[[1]]]]]]]]]],
    ])
      expect(isJsonValue(v)).toBe(false);
  });

  it("a rejected action changes nothing", () => {
    const s = newGame(2);
    const before = JSON.stringify(s);
    applyAction(s, { type: "commit", player: "p1", payload: 9 }, registry);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe("replay", () => {
  it("rebuilds the same state from setup, seed and log, and reports a bad log", () => {
    let s = newGame(2, "r");
    const log: Action[] = [
      { type: "commit", player: "p1", payload: 1 },
      { type: "commit", player: "p2", payload: 0 },
    ];
    for (const a of log) s = act(s, a).state;
    expect(replay(setup(2), "r", log, registry)).toEqual(s);
    expect(() =>
      replay(setup(2), "r", [{ type: "commit", player: "p1", payload: 7 }], registry),
    ).toThrow(/action 0/);
  });
});

describe("cardProblems", () => {
  it("finds duplicated, orphaned and misfiled cards", () => {
    const s = JSON.parse(JSON.stringify(newGame(2))) as GameState;
    const stock = s.zones["stock"];
    if (!stock) throw new Error("stock");
    const c = stock.cards.pop() as string;
    expect(cardProblems(s).join()).toMatch(new RegExp(`${c} is in no zone`));
    s.zones["discard"]?.cards.push(c, c);
    expect(cardProblems(s).join()).toMatch(/two places/);
  });
});

describe("free-form lockstep commits", () => {
  /** Reach the swap step. */
  function toSwap(): GameState {
    let s = newGame(3);
    for (const p of s.seatOrder) s = act(s, { type: "commit", player: p, payload: 0 }).state;
    while (s.step?.id === "announce") {
      const p = s.step.involved[s.step.turn] as string;
      s = act(s, step(p, "announce")).state;
    }
    for (const p of s.seatOrder) s = act(s, step(p, "ready")).state;
    expect(s.step?.id).toBe("swap");
    return s;
  }

  it("offer a hint instead of a list, and the step validates the payload", () => {
    let s = toSwap();
    const mine = s.zones[hand("p1")]?.cards ?? [];
    expect(legalActions(s, "p1", registry)[0]).toEqual({ type: "commit", hint: [...mine] });
    const notMine = s.zones[hand("p2")]?.cards[0] as string;
    expect(
      applyAction(s, { type: "commit", player: "p1", payload: notMine }, registry),
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_PAYLOAD" },
    });
    // Each passes one card to the next player; commits stay hidden until resolved.
    const picks: Record<string, string> = {};
    for (const p of s.seatOrder) {
      picks[p] = s.zones[hand(p)]?.cards[0] as string;
      s = act(s, { type: "commit", player: p, payload: picks[p] as string }).state;
    }
    expect(s.where[picks["p1"] as string]).toBe(hand("p2"));
    expect(s.where[picks["p3"] as string]).toBe(hand("p1"));
    expect(s.step?.id).toBe("play");
  });

  it("a lockstep step without commitOptions or validateCommit is a programming error", () => {
    const s = toSwap();
    const broken = registryWith({
      id: "broken",
      game: "mini",
      replace: [{ id: "swap", order: 37, kind: "lockstep" }],
    });
    expect(() => applyAction(s, { type: "commit", player: "p1", payload: "x" }, broken)).toThrow(
      /neither/,
    );
    expect(legalActions(s, "p1", broken)[0]).toEqual({ type: "commit" });
  });

  it("rejects 'spectator' as a player ID", () => {
    const bad = {
      ...setup(2),
      players: [
        { id: "spectator", name: "S" },
        { id: "b", name: "B" },
      ],
    };
    expect(() => createGame(bad, registry, "s")).toThrow(/invalid player/);
  });
});
