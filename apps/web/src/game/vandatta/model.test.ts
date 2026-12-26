/** The Vändåtta table model against real games (engine, module, bots). */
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
import { callDue, penalty, playable, playsFor, sortedOrder, tableOf } from "./model";

const PLAYERS = ["p1", "p2", "p3"].map((id) => ({ id, name: id.toUpperCase() }));
const newGame = (houseRules: Record<string, Json> = {}, seed = "ui") =>
  createGame(
    { game: "vandatta", players: PLAYERS, dealer: "p3", options: { houseRules } },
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
const bots = Object.fromEntries(PLAYERS.map((p) => [p.id, createBot("vandatta", "normal", p.id)]));
const botMove = (s: GameState) => {
  const p = s.turn as PlayerId;
  return bots[p]?.decide({
    view: viewFor(s, p, REGISTRY),
    player: p,
    actions: legalActions(s, p, REGISTRY),
  });
};

describe("Vändåtta table model", () => {
  it("at the start: own hand, others' counts, the top card and the suit, whose turn", () => {
    const s = newGame();
    const t = table(s, "p1");
    expect(t.hand).toHaveLength(7);
    expect(t.turn).toBe("p1"); // Left of the dealer.
    expect(t.myTurn).toBe(true);
    expect(t.seats.map((x) => x.count)).toEqual([7, 7, 7]);
    expect(t.seats.find((x) => x.id === "p3")?.dealer).toBe(true);
    expect(t.top).not.toBeNull();
    expect(t.suit).toMatch(/^[SHDC]$/);
    expect(t.direction).toBe(1);
    expect(t.stock).toBe(52 - 21 - 1);
    expect(table(s, "p2").myTurn).toBe(false);
    expect(table(s, "p2").can.plays).toHaveLength(0);
    for (const play of t.can.plays)
      for (const id of play.cards) expect(playable(t).has(id)).toBe(true);
  });

  it("playsFor: the chosen cards in tapped order; an 8 gives one play per suit; the call variant", () => {
    let s = newGame({}, "plays");
    for (let i = 0; i < 2000 && s.status === "playing"; i++) {
      const t = table(s, s.turn as PlayerId);
      const multi = t.can.plays.find((p) => p.cards.length === 2 && !p.call && p.suit === null);
      const eight = t.can.plays.find((p) => p.suit !== null);
      const called = t.can.plays.find((p) => p.call);
      if (multi) {
        const [a, b] = multi.cards as [string, string];
        expect(playsFor(t, [a, b], false)[0]?.cards).toEqual([a, b]);
        expect(playsFor(t, [b], false).every((p) => p.cards.length === 1)).toBe(true);
      }
      if (eight) {
        const options = playsFor(t, eight.cards, false);
        expect(new Set(options.map((o) => o.suit)).size).toBe(options.length);
        expect(options.length).toBeGreaterThan(1);
      }
      if (called) {
        expect(playsFor(t, called.cards, true)[0]?.call).toBe(true);
        expect(callDue(t, called)).toBe("lappen");
      }
      if (multi && eight && called) return;
      const move = botMove(s);
      if (!move) break;
      s = act(s, move);
    }
    // Not every game shows all three; the parts seen were checked.
  });

  it("after a deal: the summary with every hand and its points; at the end the ranking", () => {
    let s = newGame({ gameEnd: "fiveDeals" }, "end");
    let summaryChecked = false;
    for (let i = 0; i < 10000 && s.status === "playing"; i++) {
      const move = botMove(s);
      if (!move) break;
      s = act(s, move);
      const t = table(s, "p1");
      if (!summaryChecked && t.lastDeal) {
        summaryChecked = true;
        expect(t.lastDeal.round).toBe(1);
        const sum = t.lastDeal.players.map((p) => p.cards.reduce((a, c) => a + c.penalty, 0));
        expect(sum).toEqual(t.lastDeal.players.map((p) => p.points));
      }
    }
    const t = table(s, "p1");
    expect(t.finished).toBe(true);
    expect(t.deals).toBe(5);
    expect(viewFor(s, "p1", REGISTRY).ranking?.flat().sort()).toEqual(["p1", "p2", "p3"]);
    expect(summaryChecked).toBe(true);
  });

  it("penalties and hand sorting", () => {
    const f = (rank: number, suit = "H") => ({ rank, suit }) as never;
    expect([8, 1, 10, 13, 5].map((r) => penalty(f(r), "owner"))).toEqual([25, 15, 10, 10, 5]);
    expect(penalty({ joker: 1, color: "red" }, "pagat")).toBe(10);
    const cards = [f(8, "S"), f(5, "C"), f(1, "S"), f(3, "S")].map((face, i) => ({
      id: `c${i}`,
      face,
    }));
    expect(sortedOrder(cards)).toEqual(["c3", "c2", "c1", "c0"]);
  });
});
