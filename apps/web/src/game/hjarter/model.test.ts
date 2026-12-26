/** The Hjärter table model against real games (engine, module, bots). */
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
import { cardsToPlay, ledSuit, passTarget, playable, playFor, sortedOrder, tableOf } from "./model";

const PLAYERS = ["p1", "p2", "p3", "p4"].map((id) => ({ id, name: id.toUpperCase() }));
const newGame = (houseRules: Record<string, Json> = {}, seed = "ui", players = PLAYERS) =>
  createGame(
    { game: "hjarter", players, dealer: players.at(-1)?.id as string, options: { houseRules } },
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
const step = (s: GameState): GameState => {
  for (const p of s.seatOrder) {
    const actions = legalActions(s, p, REGISTRY);
    if (actions.length === 0) continue;
    const move = createBot("hjarter", "normal", p).decide({
      view: viewFor(s, p, REGISTRY),
      player: p,
      actions,
    });
    if (move) return act(s, move);
  }
  throw new Error("nobody can act");
};

describe("Hjärter table model", () => {
  it("passing: who to, a commit expected, nothing to play yet", () => {
    const s = newGame();
    const t = table(s, "p1");
    expect(t.phase).toBe("pass");
    expect(t.pass).toBe("right");
    expect(t.passTo).toBe("p4");
    expect(t.can.pass).toBe(true);
    expect(t.can.plays).toHaveLength(0);
    expect(t.hand).toHaveLength(13);
    expect(passTarget(["a", "b", "c", "d"], "a", "across")).toBe("c");
    expect(passTarget(["a", "b", "c"], "a", "left")).toBe("b");
    expect(passTarget(["a", "b", "c"], "a", "hold")).toBeNull();
  });

  it("the first trick: the 2 of clubs to lead; then the trick, the led suit and who is in turn", () => {
    let s = newGame();
    for (let i = 0; i < s.seatOrder.length; i++) s = step(s);
    expect(s.step?.id).toBe("play");
    const leader = s.turn as PlayerId;
    let t = table(s, leader);
    expect(t.myTurn).toBe(true);
    expect(t.can.plays).toHaveLength(1);
    const lead = t.can.plays[0] as readonly string[];
    expect(playFor(t, new Set(lead))).toEqual(lead);
    expect(playFor(t, new Set())).toBeNull();
    s = act(s, {
      type: "step",
      player: leader,
      name: "play",
      payload: [...lead] as unknown as Json,
    });
    t = table(s, "p1");
    expect(t.trick).toHaveLength(1);
    expect(ledSuit(t)).toBe("C");
    const next = table(s, s.turn as PlayerId);
    for (const play of next.can.plays)
      for (const id of play) expect(playable(next).has(id)).toBe(true);
  });

  it("with 3 players the extra card means two cards in the first trick", () => {
    let s = newGame({}, "three", PLAYERS.slice(0, 3));
    for (let i = 0; i < 3; i++) s = step(s);
    const extra = s.seatOrder.find((p) => s.players[p]?.data["extra"] === 1) as PlayerId;
    while (s.turn !== extra) s = step(s);
    expect(cardsToPlay(table(s, extra))).toBe(2);
  });

  it("after a deal: the summary, totals and the score rows; at the end the ranking", () => {
    let s = newGame({}, "end");
    let checked = false;
    for (let i = 0; i < 20000 && s.status === "playing"; i++) {
      s = step(s);
      const t = table(s, "p1");
      if (!checked && t.lastDeal) {
        checked = true;
        const taken = Object.values(t.lastDeal.taken).reduce((a, b) => a + b, 0);
        expect(taken).toBe(26);
        expect(t.seats.map((x) => x.score)).toEqual(
          PLAYERS.map((p) => t.lastDeal?.points[p.id] ?? 0),
        );
      }
    }
    expect(s.status).toBe("finished");
    expect(checked).toBe(true);
    expect(viewFor(s, "p1", REGISTRY).ranking?.flat().sort()).toEqual(["p1", "p2", "p3", "p4"]);
  });

  it("sorts clubs, diamonds, spades, hearts, low to high", () => {
    const f = (rank: number, suit: string) => ({ rank, suit }) as never;
    const cards = [f(3, "H"), f(1, "C"), f(12, "S"), f(5, "C")].map((face, i) => ({
      id: `c${i}`,
      face,
    }));
    expect(sortedOrder(cards)).toEqual(["c3", "c1", "c2", "c0"]);
  });
});
