/** The Skitgubbe table model against real games (engine, module, bots). */
import { createBot } from "@cards/bots";
import {
  type Action,
  applyAction,
  createGame,
  type GameState,
  type Json,
  legalActions,
  type PlayerId,
  viewFor,
} from "@cards/engine";
import { describe, expect, it } from "vitest";
import { REGISTRY } from "../../games";
import { playable, playFor, rankOfValue, sortedOrder, swapFor, tableOf, toggleCard } from "./model";

const PLAYERS = ["p1", "p2", "p3"].map((id) => ({ id, name: id.toUpperCase() }));
const newGame = (houseRules: Record<string, Json> = {}, seed = "ui") =>
  createGame(
    { game: "skitgubbe", players: PLAYERS, dealer: "p3", options: { houseRules } },
    REGISTRY,
    seed,
  );
const table = (s: GameState, p: PlayerId) =>
  tableOf(viewFor(s, p, REGISTRY), p, legalActions(s, p, REGISTRY));
const act = (s: GameState, a: Action): GameState => {
  const r = applyAction(s, a, REGISTRY);
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
};
const ready = (s: GameState) =>
  PLAYERS.reduce((x, p) => act(x, { type: "step", player: p.id, name: "ready", payload: null }), s);

describe("Skitgubbe table model", () => {
  it("before the start: the swap phase, own hand and table cards, others' counts only", () => {
    const t = table(newGame(), "p1");
    expect(t.phase).toBe("swap");
    expect(t.turn).toBeNull();
    expect(t.hand).toHaveLength(3);
    expect(t.can.ready).toBe(true);
    expect(t.can.swap).toHaveLength(9);
    expect(t.can.plays).toHaveLength(0);
    const p2 = t.seats.find((s) => s.id === "p2");
    expect(p2).toMatchObject({ hand: 3, dealer: false, place: null });
    expect(p2?.up).toHaveLength(3);
    expect(p2?.down).toBe(3);
    expect(t.seats.find((s) => s.id === "p3")?.dealer).toBe(true);
    expect(t.pile).toHaveLength(1);
    expect(t.pile[0]).not.toBeNull();
    expect(t.stock).toBe(52 - 27 - 1);
  });

  it("swapFor picks the listed swap for one hand card and one face-up card", () => {
    const s = newGame();
    const t = table(s, "p1");
    const [h] = t.hand;
    const [u] = t.seats.find((x) => x.id === "p1")?.up ?? [];
    expect(swapFor(t, new Set([h?.id ?? ""]))).toBeNull();
    const pair = swapFor(t, new Set([h?.id ?? "", u?.id ?? ""]));
    expect(pair).toEqual([h?.id, u?.id]);
    const after = table(
      act(s, { type: "step", player: "p1", name: "swap", payload: pair as unknown as Json }),
      "p1",
    );
    expect(after.hand.map((c) => c.id)).toContain(u?.id);
  });

  it("in play: whose turn it is, what may be played, and what must be beaten", () => {
    const s = ready(newGame());
    const first = s.turn as PlayerId;
    expect(first).toBe("p1"); // Left of the dealer.
    const t = table(s, first);
    expect(t.phase).toBe("play");
    expect(t.myTurn).toBe(true);
    expect(t.mustBeat).toBeGreaterThanOrEqual(0);
    expect(table(s, "p2").myTurn).toBe(false);
    expect(table(s, "p2").can.plays).toHaveLength(0);
    for (const play of t.can.plays) for (const id of play) expect(playable(t).has(id)).toBe(true);
  });

  it("toggleCard groups cards of one rank and starts over on another rank; playFor matches exactly", () => {
    // Play bot moves until someone holds two cards of one rank on their turn.
    let s = ready(newGame({}, "pairs"));
    const bots = Object.fromEntries(
      PLAYERS.map((p) => [p.id, createBot("skitgubbe", "normal", p.id)]),
    );
    for (let i = 0; i < 400 && s.status === "playing"; i++) {
      const p = s.turn as PlayerId;
      const t = table(s, p);
      const pair = t.can.plays.find((x) => x.length === 2);
      if (pair) {
        const [a, b] = pair as [string, string];
        let sel = toggleCard(t, new Set(), a);
        sel = toggleCard(t, sel, b);
        expect([...sel].sort()).toEqual([a, b].sort());
        expect(playFor(t, sel)).toEqual(pair);
        expect([...toggleCard(t, sel, a)]).toEqual([b]);
        const rankOf = (id: string) => {
          const face = t.hand.find((h) => h.id === id)?.face;
          return face && "rank" in face ? face.rank : null;
        };
        const other = t.hand.find((c) => rankOf(c.id) !== rankOf(a));
        if (other) expect([...toggleCard(t, sel, other.id)]).toEqual([other.id]);
        expect(playFor(t, new Set())).toBeNull();
        return;
      }
      const move = bots[p]?.decide({
        view: viewFor(s, p, REGISTRY),
        player: p,
        actions: legalActions(s, p, REGISTRY),
      });
      if (!move) break;
      s = act(s, move);
    }
    throw new Error("no pair came up");
  });

  it("at the end: the finishing places and the skitgubbe", () => {
    let s = ready(newGame({}, "end"));
    const bots = Object.fromEntries(
      PLAYERS.map((p) => [p.id, createBot("skitgubbe", "normal", p.id)]),
    );
    for (let i = 0; i < 3000 && s.status === "playing"; i++) {
      const p = s.turn as PlayerId;
      const move = bots[p]?.decide({
        view: viewFor(s, p, REGISTRY),
        player: p,
        actions: legalActions(s, p, REGISTRY),
      });
      if (!move) break;
      s = act(s, move);
    }
    const t = table(s, "p1");
    expect(t.finished).toBe(true);
    expect(t.turn).toBeNull();
    const places = t.seats.map((x) => x.place).sort();
    expect(places).toEqual([1, 2, 3]);
    expect(t.seats.find((x) => x.place === 3)?.id).toBe(t.skitgubbe);
  });

  it("sorts low to high as the game counts: 2 first, ace above king, 10s last", () => {
    const cards = (["10H", "AS", "2C", "KD", "5H"] as const).map((code, i) => {
      const rank = { A: 1, K: 13 }[code[0] as "A" | "K"] ?? Number.parseInt(code, 10);
      const suit = ({ H: "hearts", S: "spades", C: "clubs", D: "diamonds" } as const)[
        code.at(-1) as "H"
      ];
      return { id: `c${i}`, face: { rank, suit } } as never;
    });
    expect(sortedOrder(cards)).toEqual(["c2", "c4", "c3", "c1", "c0"]);
    expect(rankOfValue(14)).toBe(1);
    expect(rankOfValue(9)).toBe(9);
  });
});
