/** The 31 table model against real games (engine, module, bots). */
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
import { lastDealOf, sortedOrder, tableOf, valueText } from "./model";

const PLAYERS = ["p1", "p2", "p3"].map((id) => ({ id, name: id.toUpperCase() }));
const newGame = (houseRules: Record<string, Json> = {}, seed = "ui") =>
  createGame(
    { game: "trettioett", players: PLAYERS, dealer: "p3", options: { houseRules } },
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
const bots = Object.fromEntries(
  PLAYERS.map((p) => [p.id, createBot("trettioett", "normal", p.id)]),
);
const botMove = (s: GameState) => {
  const p = s.turn as PlayerId;
  return bots[p]?.decide({
    view: viewFor(s, p, REGISTRY),
    player: p,
    actions: legalActions(s, p, REGISTRY),
  }) as Action;
};

describe("31 table model", () => {
  it("at the start: own hand and its value, the pile, whose turn, what may be done", () => {
    const s = newGame();
    const t = table(s, "p1");
    expect(t.hand).toHaveLength(3);
    expect(t.value).toBeGreaterThan(0);
    expect(t.myTurn).toBe(true);
    expect(t.seats.map((x) => [x.count, x.score])).toEqual([
      [3, 3],
      [3, 3],
      [3, 3],
    ]);
    expect(t.top).not.toBeNull();
    expect(t.stock).toBe(52 - 9 - 1);
    expect(t.can).toMatchObject({ drawStock: true, drawDiscard: true, knock: true, discard: [] });
    expect(t.pot).toBe(9);
    expect(table(s, "p2").can.drawStock).toBe(false);
  });

  it("after a draw: four cards and the ones that may be thrown", () => {
    let s = newGame();
    s = act(s, { type: "step", player: "p1", name: "draw", payload: "discard" });
    const t = table(s, "p1");
    expect(t.hand).toHaveLength(4);
    expect(t.can.discard).toHaveLength(3);
    expect(t.can.drawStock).toBe(false);
  });

  it("a knock shows on the seat, with the last turns left", () => {
    let s = newGame();
    s = act(s, { type: "step", player: "p1", name: "knock", payload: null });
    const t = table(s, "p2");
    expect(t.knocker).toBe("p1");
    expect(t.seats.find((x) => x.id === "p1")?.knocked).toBe(true);
    expect(t.final).toEqual(["p2", "p3"]);
    expect(t.can.knock).toBe(false);
  });

  it("the deal summary: every hand, its value and who lost", () => {
    let s = newGame();
    for (let i = 0; i < 2000 && s.round === 1; i++) s = act(s, botMove(s));
    const d = lastDealOf(viewFor(s, "p1", REGISTRY));
    expect(d?.round).toBe(1);
    expect(d?.players).toHaveLength(3);
    expect(d?.players.every((p) => p.cards.length === 3)).toBe(true);
    expect(d?.players.reduce((n, p) => n + p.lost, 0)).toBeGreaterThan(0);
    expect(table(s, "p1").lastDeal).toEqual(d);
  });

  it("a whole game ends with one player left", () => {
    let s = newGame({}, "ui-end");
    for (let i = 0; i < 20000 && s.status === "playing"; i++) s = act(s, botMove(s));
    const t = table(s, "p1");
    expect(t.finished).toBe(true);
    expect(t.seats.filter((x) => !x.out)).toHaveLength(1);
  });

  it("brink and out on the seats", () => {
    const s = JSON.parse(JSON.stringify(newGame())) as GameState;
    (s.players["p2"] as { score: number }).score = 0;
    const t = table(s, "p1");
    expect(t.seats.find((x) => x.id === "p2")?.brink).toBe(true);
    expect(tableOf(viewFor(s, "p1", REGISTRY), null, []).hand).toEqual([]);
  });

  it("values as text, and the sort order", () => {
    expect(valueText(30.5)).toBe("30½");
    expect(valueText(21)).toBe("21");
    const t = table(newGame(), "p1");
    expect(sortedOrder(t.hand)).toHaveLength(3);
  });
});
