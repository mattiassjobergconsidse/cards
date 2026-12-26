/** The Plump table model against real games (engine, module, bots). */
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
import { lastDealOf, ledSuit, sortedOrder, tableOf } from "./model";

const PLAYERS = ["p1", "p2", "p3"].map((id) => ({ id, name: id.toUpperCase() }));
const newGame = (houseRules: Record<string, Json> = {}, seed = "ui") =>
  createGame(
    { game: "plump", players: PLAYERS, dealer: "p3", options: { houseRules } },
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
const bots = Object.fromEntries(PLAYERS.map((p) => [p.id, createBot("plump", "normal", p.id)]));
const botMove = (s: GameState): Action => {
  if (s.step?.id === "bidAll") {
    const p = s.seatOrder.find((q) =>
      legalActions(s, q, REGISTRY).some((a) => a.type === "commit"),
    ) as PlayerId;
    return bots[p]?.decide({
      view: viewFor(s, p, REGISTRY),
      player: p,
      actions: legalActions(s, p, REGISTRY),
    }) as Action;
  }
  const p = s.turn as PlayerId;
  return bots[p]?.decide({
    view: viewFor(s, p, REGISTRY),
    player: p,
    actions: legalActions(s, p, REGISTRY),
  }) as Action;
};

describe("Plump table model", () => {
  it("at the start: 10 cards, the bids I may make, the deal count", () => {
    const s = newGame();
    const t = table(s, "p1");
    expect(t.hand).toHaveLength(10);
    expect(t.cards).toBe(10);
    expect(t.deals).toBe(22);
    expect(t.myTurn).toBe(true);
    expect(t.can.bids).toHaveLength(11);
    expect(t.seats.every((x) => x.bid === null)).toBe(true);
    expect(sortedOrder(t.hand)).toHaveLength(10);
  });

  it("the last bidder sees the forbidden number", () => {
    let s = newGame();
    s = act(s, { type: "step", player: "p1", name: "bid", payload: 5 });
    s = act(s, { type: "step", player: "p2", name: "bid", payload: 3 });
    const t = table(s, "p3");
    expect(t.forbidden).toBe(2);
    expect(t.can.bids).not.toContain(2);
    expect(t.seats.find((x) => x.id === "p1")?.bid).toBe(5);
  });

  it("in play: the trick, the led suit, the cards I may play", () => {
    let s = newGame();
    for (const [p, b] of [
      ["p1", 1],
      ["p2", 1],
      ["p3", 1],
    ] as const)
      s = act(s, { type: "step", player: p, name: "bid", payload: b });
    const leader = s.turn as PlayerId;
    const card = legalActions(s, leader, REGISTRY)[0];
    s = act(s, {
      type: "step",
      player: leader,
      name: "play",
      payload: (card?.type === "step" ? card.payloads?.[0] : null) as Json,
    });
    const t = table(s, "p1");
    expect(t.trick).toHaveLength(1);
    expect(ledSuit(t)).not.toBeNull();
  });

  it("everyone at once: commit bids, then wait", () => {
    let s = newGame({ bidding: "simultaneous" });
    expect(table(s, "p2").can.commit).toHaveLength(11);
    s = act(s, { type: "commit", player: "p2", payload: 3 });
    expect(table(s, "p2").can.commit).toEqual([]);
    expect(table(s, "p2").phase).toBe("bidAll");
  });

  it("the forehead deal: others' cards shown, mine hidden", () => {
    let s = newGame({ sequence: "down" }, "fh");
    for (let i = 0; i < 5000 && s.round < 10; i++) s = act(s, botMove(s));
    while (s.step?.id === "bid") s = act(s, botMove(s));
    const p = s.turn as PlayerId;
    const t = table(s, p);
    expect(t.oneCard).toBe("others");
    expect(t.hand).toEqual([]);
    expect(t.hidden).toHaveLength(1);
    expect(t.seats.filter((x) => x.id !== p).every((x) => x.shown.length === 1)).toBe(true);
  });

  it("a deal summary and a whole game", () => {
    let s = newGame({ sequence: "down" }, "whole");
    for (let i = 0; i < 1000 && s.round === 1; i++) s = act(s, botMove(s));
    const d = lastDealOf(viewFor(s, "p1", REGISTRY));
    expect(d?.cards).toBe(10);
    expect(Object.keys(d?.bids ?? {})).toHaveLength(3);
    for (let i = 0; i < 20000 && s.status === "playing"; i++) s = act(s, botMove(s));
    expect(table(s, "p1").finished).toBe(true);
    expect(tableOf(viewFor(s, "p1", REGISTRY), null, []).hand).toEqual([]);
  });
});
