import {
  type Action,
  applyAction,
  createGame,
  type GameState,
  type Json,
  viewFor,
} from "@cards/engine";
import { describe, expect, it, vi } from "vitest";

// These tests play whole games: give them time (a busy CI machine is slow).
vi.setConfig({ testTimeout: 60_000 });

import { checkTransition, jsonProblem, leaks } from "./invariants";
import { gameConfig, runGame, simRegistry } from "./sim";

const registry = simRegistry();

/** A Hollywood game at the first moment with melds on the table, and a fresh one. */
const played = (() => {
  const config = gameConfig("inv", 3, { bots: ["normal"] });
  const run = runGame(config, { checkInvariants: false, checkReplay: false });
  let state = createGame(config.setup, registry, config.seed);
  for (const action of run.log) {
    const r = applyAction(state, action, registry);
    if (!r.ok) throw new Error(r.error.message);
    state = r.state;
    if (Object.keys(state.zones).some((z) => z.startsWith("meld:"))) return { state };
  }
  throw new Error("nobody laid down");
})();
const fresh = createGame(gameConfig("inv", 1).setup, registry, "inv");
const copy = (s: GameState) => JSON.parse(JSON.stringify(s)) as GameState;
const check = (before: GameState, after: GameState) => checkTransition(before, after, [], registry);

describe("jsonProblem", () => {
  it("accepts plain JSON and names the first thing that isn't", () => {
    expect(jsonProblem({ a: [1, "x", null, true, { b: 2 }] })).toBeNull();
    expect(jsonProblem(Object.create(null))).toBeNull();
    expect(jsonProblem({ a: [1, Number.NaN] })).toBe("state.a[1]");
    expect(jsonProblem({ a: -0 })).toBe("state.a");
    expect(jsonProblem({ a: Number.POSITIVE_INFINITY })).toBe("state.a");
    expect(jsonProblem({ a: undefined })).toBe("state.a");
    expect(jsonProblem({ f: () => 1 })).toBe("state.f");
    expect(jsonProblem({ m: new Map() })).toBe("state.m");
    expect(jsonProblem([1, [2, [new Set()]]], "x")).toBe("x[1][1][0]");
  });
});

describe("checkTransition", () => {
  it("finds nothing wrong in real play", () => {
    expect(played.state.status).toBe("playing");
    expect(Object.keys(played.state.zones).some((z) => z.startsWith("meld:"))).toBe(true);
    expect(check(played.state, played.state)).toEqual([]);
    expect(check(fresh, fresh)).toEqual([]);
  });

  it("notices a card in two zones and state that isn't plain JSON", () => {
    const s = copy(fresh);
    const id = s.zones["stock"]?.cards[0] as string;
    s.zones["discard"]?.cards.push(id);
    expect(check(fresh, s).some((m) => m.startsWith("cards:"))).toBe(true);
    const t = copy(fresh);
    (t.data as Record<string, unknown>)["bad"] = Number.NaN;
    expect(check(fresh, t)).toContain("JSON round trip: state.data.bad is not plain JSON");
  });

  it("notices a view that shows hidden cards", () => {
    expect(leaks(played.state, registry)).toEqual([]);
    // A broken view that shows every card face up to everyone.
    const showAll: typeof viewFor = (state, viewer, reg) => {
      const v = viewFor(state, viewer, reg);
      const zones = Object.fromEntries(
        Object.values(v.zones).map((z) => [
          z.id,
          {
            ...z,
            cards: (state.zones[z.id]?.cards ?? []).map((id) => ({
              id,
              face: state.cards[id]?.face ?? null,
            })),
          },
        ]),
      );
      return { ...v, zones };
    };
    const out = leaks(played.state, registry, "b", showAll);
    expect(out).toContain("b sees card 0 of hand:a (owner)");
    expect(out.some((m) => m.includes("of stock (hidden)"))).toBe(true);
    expect(out.some((m) => m.includes("of hand:b"))).toBe(false);
  });

  it("notices the round going backwards and a finished game without a full ranking", () => {
    const later = { ...copy(fresh), round: 2 };
    expect(check(later, fresh)).toContain("round went backwards");
    const done = { ...copy(fresh), status: "finished" as const, ranking: [["a"]] };
    expect(check(fresh, done)).toContain("finished without a full ranking");
  });

  it("notices cards appearing or vanishing without a move event, and a zone removed while not empty", () => {
    const s = copy(fresh);
    const id = s.zones["stock"]?.cards.pop() as string;
    s.zones["discard"]?.cards.push(id);
    s.where[id] = "discard";
    const out = check(fresh, s);
    const n = fresh.zones["stock"]?.cards.length ?? 0;
    expect(out).toContain(`stock: ${n} → ${n - 1} cards, but the moves say 0`);
    expect(out).toContain("discard: 1 → 2 cards, but the moves say 0");
    const moved = checkTransition(
      fresh,
      s,
      [{ type: "cardsMoved", from: "stock", to: "discard", cards: [id] }],
      registry,
    );
    expect(moved.filter((m) => m.includes("moves say"))).toEqual([]);
    const t = copy(fresh);
    delete (t.zones as Record<string, unknown>)["discard"];
    expect(check(fresh, t).some((m) => m.startsWith("discard: 1 → 0"))).toBe(true);
  });

  it("notices a reaction left open after every answer, and a prompt of another step", () => {
    const s = copy(fresh);
    Object.assign(s, {
      reaction: {
        id: "r9",
        step: "play",
        topic: "buy",
        from: "a",
        invited: ["b"],
        options: ["buy"],
        answers: { b: "buy" },
        data: null,
      },
    });
    expect(check(fresh, s)).toContain("reaction r9 still open after every answer");
    const t = copy(fresh);
    t.players["a"]?.prompts.push({
      id: "p9",
      step: "deal",
      topic: "x",
      data: null,
      kind: "confirm",
    });
    expect(check(fresh, t)).toContain(`a has a prompt of step deal during ${fresh.step?.id}`);
  });

  describe("Hollywood", () => {
    const meld = () => Object.keys(played.state.zones).find((z) => z.startsWith("meld:")) as string;

    it("a meld that isn't valid, or whose layout and cards disagree", () => {
      const s = copy(played.state);
      const z = s.zones[meld()];
      if (!z) throw new Error("no meld");
      const moved = z.cards.pop() as string;
      s.zones["stock"]?.cards.push(moved);
      s.where[moved] = "stock";
      const out = check(played.state, s);
      expect(
        out.some((m) => m.includes("layout and cards disagree") || m.includes("not a valid meld")),
      ).toBe(true);
    });

    it("a meld owned by a player who hasn't laid down; un-melding within a round", () => {
      const s = copy(played.state);
      const owner = s.zones[meld()]?.owner as string;
      const p = s.players[owner];
      if (p) p.data["melded"] = false;
      const out = check(played.state, s);
      expect(out.some((m) => m.includes("who hasn't laid down"))).toBe(true);
      expect(out).toContain(`${owner} un-melded within a round`);
    });

    it("too many buys, and a score that doesn't match the round log", () => {
      const s = copy(played.state);
      Object.assign(s, {
        options: { ...s.options, houseRules: { ...s.options.houseRules, maxBuysPerRound: 1 } },
      });
      const p = s.players["a"];
      if (p) {
        p.data["buys"] = 2 as Json;
        p.score += 5;
      }
      const out = check(played.state, s);
      expect(out).toContain("a bought 2 times (limit 1)");
      expect(out.some((m) => m.startsWith("a: score"))).toBe(true);
    });

    it("laying off before laying down, and a score going down", () => {
      const s = copy(played.state);
      const unmelded = s.seatOrder.find((p) => s.players[p]?.data["melded"] !== true) as string;
      expect(checkTransition(s, s, [{ type: "laidOff", player: unmelded }], registry)).toContain(
        `${unmelded} laid off before laying down the contract`,
      );
      const t = copy(played.state);
      const p = t.players["a"];
      if (p) p.score -= 1;
      const before = copy(played.state);
      const q = before.players["a"];
      if (q) q.score = (p?.score ?? 0) + 1;
      expect(check(before, t)).toContain("a: score went down");
    });

    it("hand sizes that don't follow the action", () => {
      const s = copy(played.state);
      const turn = s.turn as string;
      const discard = (p: string): Action => ({
        type: "step",
        player: p,
        name: "discard",
        payload: "x",
      });
      // Nothing changed, but a discard should take a card from the hand.
      expect(checkTransition(s, s, [], registry, "spectator", discard(turn))).toContain(
        `${turn}'s hand changed by 0 after discard (expected -1)`,
      );
      expect(
        checkTransition(s, s, [], registry, "spectator", {
          type: "step",
          player: turn,
          name: "fly",
        }),
      ).toContain("unknown Hollywood action fly");
      // A buy question that closes: the player in turn +1, the buyer +2.
      const asked = {
        ...s,
        reaction: {
          id: "r1",
          step: "play",
          topic: "buy",
          from: turn,
          invited: [],
          options: [],
          answers: {},
          data: null,
        },
      };
      const closed = checkTransition(
        asked as GameState,
        s,
        [{ type: "reactionClosed" }, { type: "bought", player: "c" }],
        registry,
        "spectator",
        {
          type: "closeReaction",
          player: "@host",
          reaction: "r1",
        },
      );
      expect(closed).toContain(
        `${turn}'s hand changed by 0 after the buy question closed (expected 1)`,
      );
      expect(closed).toContain("c's hand changed by 0 after buying (expected 2)");
      expect(
        checkTransition(s, s, [], registry, "spectator", {
          type: "arrange",
          player: "a",
          zone: "hand:a",
          order: [],
        }),
      ).toEqual([]);
    });

    it("a game finished before six rounds", () => {
      const s = { ...copy(fresh), status: "finished" as const, ranking: [[...fresh.seatOrder]] };
      expect(check(fresh, s)).toContain("finished after 0 rounds");
    });
  });
});
