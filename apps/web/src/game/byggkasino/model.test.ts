/** The Byggkasino table model against real games (engine, module, bots). */
import { createBot } from "@cards/bots";
import {
  type Action,
  applyAction,
  createGame,
  type GameState,
  legalActions,
  type PlayerId,
  viewFor,
} from "@cards/engine";
import { describe, expect, it } from "vitest";
import { REGISTRY } from "../../games";
import {
  buildsFor,
  lastPackOf,
  mayLay,
  playable,
  sortedOrder,
  tableOf,
  takeFor,
  usable,
} from "./model";

const PLAYERS = ["p1", "p2"].map((id) => ({ id, name: id.toUpperCase() }));
const newGame = (seed = "ui", players = PLAYERS) =>
  createGame({ game: "byggkasino", players, dealer: "p2" }, REGISTRY, seed);
const table = (s: GameState, p: PlayerId) =>
  tableOf(viewFor(s, p, REGISTRY), p, legalActions(s, p, REGISTRY));
const act = (s: GameState, a: Action): GameState => {
  const r = applyAction(s, a, REGISTRY);
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
};
const bots = Object.fromEntries(
  ["p1", "p2", "p3", "p4"].map((p) => [p, createBot("byggkasino", "normal", p)]),
);
const botMove = (s: GameState): Action => {
  const p = s.turn as PlayerId;
  return bots[p]?.decide({
    view: viewFor(s, p, REGISTRY),
    player: p,
    actions: legalActions(s, p, REGISTRY),
  }) as Action;
};

describe("Byggkasino table model", () => {
  it("at the start: 4 in hand, 4 on the table, my turn, the moves", () => {
    const t = table(newGame(), "p1");
    expect(t.hand).toHaveLength(4);
    expect(t.loose).toHaveLength(4);
    expect(t.myTurn).toBe(true);
    expect(t.stock).toBe(40);
    expect(t.can.lay).toHaveLength(4);
    expect(playable(t).size).toBe(4);
    expect(sortedOrder(t.hand)).toHaveLength(4);
    expect(table(newGame(), "p2").myTurn).toBe(false);
  });

  it("matches a chosen hand card and table cards to the listed moves", () => {
    let s = newGame();
    for (let i = 0; i < 200; i++) {
      const t = table(s, s.turn as PlayerId);
      const take = t.can.take[0];
      if (take) {
        expect(takeFor(t, take.card, take.items)).toEqual(take);
        expect(usable(t, take.card).size).toBeGreaterThan(0);
        expect(takeFor(t, take.card, [])).toBeNull();
      }
      const build = t.can.build[0];
      if (build) {
        const chosen = [...build.cards, ...(build.onto ? [build.onto] : [])];
        expect(buildsFor(t, build.card, chosen)).toContainEqual(build);
      }
      const lay = t.can.lay[0];
      if (lay) {
        expect(mayLay(t, lay, [])).toBe(true);
        expect(mayLay(t, lay, ["x"])).toBe(false);
      }
      if (take && build && lay) break;
      s = act(s, botMove(s));
    }
    expect(buildsFor(table(s, "p1"), null, [])).toEqual([]);
    expect(usable(table(s, "p1"), null).size).toBe(0);
  });

  it("builds show with their value and owners; a pack summary; a whole game", () => {
    let s = newGame("whole");
    let sawBuild = false;
    for (let i = 0; i < 5000 && s.status === "playing"; i++) {
      if (table(s, "p1").builds.length > 0) sawBuild = true;
      s = act(s, botMove(s));
    }
    expect(sawBuild).toBe(true);
    const t = table(s, "p1");
    expect(t.finished).toBe(true);
    const pack = lastPackOf(viewFor(s, "p1", REGISTRY));
    expect(pack?.sides).toHaveLength(2);
    expect(t.target).toBe(16);
  });

  it("partners with four players", () => {
    const four = ["p1", "p2", "p3", "p4"].map((id) => ({ id, name: id }));
    const t = table(newGame("four", four), "p1");
    expect(t.partners).toEqual([
      ["p1", "p3"],
      ["p2", "p4"],
    ]);
    expect(t.seats.find((x) => x.id === "p1")?.partner).toBe("p3");
  });
});
