/** The Hollywood table model against real games (engine, module, bots). */
import { createBot } from "@cards/bots";
import type { Card, Meld } from "@cards/cardlib";
import {
  type Action,
  applyAction,
  createGame,
  type GameState,
  legalActions,
  type PlayerId,
  viewFor,
  type ZoneView,
} from "@cards/engine";
import { HOLLYWOOD_CONTRACTS } from "@cards/games";
import { describe, expect, it } from "vitest";
import { REGISTRY } from "../../games";
import {
  checklist,
  chosenLayout,
  draftsFromHint,
  layoutsOf,
  meldOf,
  movesOnto,
  sortedOrder,
  tableOf,
} from "./model";

const PLAYERS = ["p1", "p2", "p3", "p4"].map((id) => ({ id, name: id.toUpperCase() }));
const newGame = (seed = "ui") =>
  createGame(
    { game: "hollywood", players: PLAYERS, dealer: "p1", options: { houseRules: {} } },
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

/** Let bots play until `stop` says so (or the game ends). */
function playUntil(
  s0: GameState,
  stop: (s: GameState) => PlayerId | null,
): { state: GameState; who: PlayerId } {
  const bots = Object.fromEntries(
    PLAYERS.map((p) => [p.id, createBot("hollywood", "normal", p.id)]),
  );
  let s = s0;
  for (let i = 0; i < 5000 && s.status !== "finished"; i++) {
    const who = stop(s);
    if (who) return { state: s, who };
    const reactor = PLAYERS.map((x) => x.id).find((id) =>
      legalActions(s, id, REGISTRY).some((a) => a.type === "react"),
    );
    const p = reactor ?? s.turn;
    if (!p) break;
    const actions = legalActions(s, p, REGISTRY).filter((a) => a.type !== "arrange");
    const action = bots[p]?.decide({ view: viewFor(s, p, REGISTRY), player: p, actions });
    if (!action) break;
    s = act(s, action);
  }
  throw new Error("never reached");
}

describe("the table model", () => {
  it("a new round: the player in turn may draw; the others wait", () => {
    const s = newGame();
    const turn = s.turn as PlayerId;
    const t = table(s, turn);
    expect(t.myTurn).toBe(true);
    expect(t.phase).toBe("draw");
    expect(t.can.drawStock).toBe(true);
    expect(t.can.takeDiscard).toBe(true);
    expect(t.hand).toHaveLength(10);
    expect(t.discard.count).toBe(1);
    expect(t.discard.top).not.toBeNull();
    expect(t.round).toBe(1);
    expect(t.rounds).toBe(6);
    expect(t.contract.parts).toEqual(HOLLYWOOD_CONTRACTS[0]?.parts);
    expect(t.can.arrange).toBe(true);
    // Seats start after this player and go round once.
    expect(t.seats.map((x) => x.id)).toHaveLength(4);
    expect(t.seats.at(-1)?.id).toBe(turn);
    expect(t.seats.find((x) => x.id === "p1")?.dealer).toBe(true);
    const other = PLAYERS.map((p) => p.id).find((p) => p !== turn) as PlayerId;
    const o = table(s, other);
    expect(o.myTurn).toBe(false);
    expect(o.can.drawStock || o.can.takeDiscard || o.can.discard.size > 0).toBe(false);
    expect(o.seats.find((x) => x.id === turn)?.cards).toBe(10);
  });

  it("drawing from the stock opens a buy question for the others", () => {
    const s0 = newGame();
    const turn = s0.turn as PlayerId;
    const s = act(s0, { type: "step", player: turn, name: "drawStock", payload: null });
    const others = PLAYERS.map((p) => p.id).filter((p) => p !== turn);
    const askedSomeone = others.some((p) => table(s, p).buy?.canAnswer);
    expect(askedSomeone).toBe(true);
    const mine = table(s, turn);
    expect(mine.buy?.from).toBe(turn);
    expect(mine.buy?.canAnswer).toBe(false);
    expect(mine.buy?.card).toEqual(mine.discard.top);
  });

  it("taking the discard: then the play phase lists the discards", () => {
    const s0 = newGame();
    const turn = s0.turn as PlayerId;
    const s = act(s0, { type: "step", player: turn, name: "takeDiscard", payload: null });
    const t = table(s, turn);
    expect(t.phase).toBe("play");
    expect(t.hand).toHaveLength(11);
    // Not the card just taken (HW-14).
    expect(t.can.discard.size).toBe(10);
  });

  it("the engine's suggestion becomes drafts that fulfil the contract", () => {
    const { state, who } = playUntil(newGame("meld"), (s) =>
      s.turn && table(s, s.turn).can.meld ? s.turn : null,
    );
    const t = table(state, who);
    const drafts = draftsFromHint(t.can.meld as Meld[], t.hand, t.rules);
    const melds = drafts.map((d) => chosenLayout(d, t.hand, t.rules));
    expect(melds.every((m) => m !== null)).toBe(true);
    const contract = t.contract;
    expect(checklist(contract, melds as Meld[], { longer: true, extra: false }).complete).toBe(
      true,
    );
    const fewer = checklist(contract, (melds as Meld[]).slice(1), { longer: true, extra: false });
    expect(fewer.complete).toBe(false);
    expect(fewer.parts.filter(Boolean)).toHaveLength(contract.parts.length - 1);
    // And the host takes them.
    const after = act(state, {
      type: "step",
      player: who,
      name: "meld",
      payload: { melds: melds as never },
    });
    const t2 = table(after, who);
    expect(t2.iMelded).toBe(true);
    expect(t2.melds.filter((m) => m.owner === who)).toHaveLength(contract.parts.length);
  });

  it("sorts the hand by suit or by rank", () => {
    const t = table(newGame(), "p2");
    const bySuit = sortedOrder(t.hand, "suit");
    const byRank = sortedOrder(t.hand, "rank");
    expect([...bySuit].sort()).toEqual(t.hand.map((c) => c.id).sort());
    expect(byRank).toHaveLength(10);
  });
});

describe("melds and drafts", () => {
  const hand: Card[] = [
    { id: "a", face: { suit: "D", rank: 5 } },
    { id: "b", face: { suit: "D", rank: 6 } },
    { id: "j", face: { joker: 1, color: "red" } },
    { id: "c", face: { suit: "D", rank: 8 } },
    { id: "x", face: { suit: "S", rank: 9 } },
  ];
  const rules = table(newGame(), "p1").rules;

  it("a draft with an ambiguous joker offers each layout", () => {
    expect(layoutsOf({ cards: ["a", "b", "c", "j"], choice: 0 }, hand, rules)).toHaveLength(1);
    const open = layoutsOf({ cards: ["a", "b", "j"], choice: 0 }, hand, rules);
    expect(open.length).toBeGreaterThan(1);
    expect(chosenLayout({ cards: ["a", "b", "j"], choice: 1 }, hand, rules)).toEqual(open[1]);
    expect(chosenLayout({ cards: ["a", "x"], choice: 0 }, hand, rules)).toBeNull();
    expect(chosenLayout({ cards: ["nope"], choice: 0 }, hand, rules)).toBeNull();
  });

  it("checks distinct suits and exact lengths", () => {
    const run = (suit: "S" | "H", start: number): Meld => ({
      kind: "run",
      suit,
      start,
      cards: [0, 1, 2, 3].map((i) => ({
        id: `${suit}${start + i}`,
        joker: false,
        rank: (start + i) as 5,
        suit,
      })),
    });
    const round3 = HOLLYWOOD_CONTRACTS[2] as (typeof HOLLYWOOD_CONTRACTS)[number];
    expect(
      checklist(round3, [run("S", 2), run("H", 2)], { longer: false, extra: false }).complete,
    ).toBe(true);
    expect(
      checklist(round3, [run("S", 2), run("S", 8)], { longer: false, extra: false }).complete,
    ).toBe(false);
    const long: Meld = {
      ...run("S", 2),
      cards: [...run("S", 2).cards, { id: "S6", joker: false, rank: 6, suit: "S" }],
    };
    expect(checklist(round3, [long, run("H", 2)], { longer: false, extra: false }).complete).toBe(
      false,
    );
    expect(checklist(round3, [long, run("H", 2)], { longer: true, extra: false }).complete).toBe(
      true,
    );
    expect(
      checklist(round3, [run("S", 2), run("H", 2), run("H", 8)], { longer: false, extra: false })
        .complete,
    ).toBe(false);
    expect(
      checklist(round3, [run("S", 2), run("H", 2), run("H", 8)], { longer: false, extra: true })
        .complete,
    ).toBe(true);
  });

  it("draws a table meld from its layout, with the joker's meaning", () => {
    const zone: ZoneView = {
      id: "meld:3",
      owner: "p2",
      visibility: "public",
      count: 3,
      cards: [
        { id: "a", face: { suit: "D", rank: 5 } },
        { id: "j", face: { joker: 1, color: "red" } },
        { id: "c", face: { suit: "D", rank: 7 } },
      ],
      data: {
        layout: {
          kind: "run",
          suit: "D",
          start: 5,
          cards: [
            { id: "a", joker: false, rank: 5, suit: "D" },
            { id: "j", joker: true, rank: 6, suit: "D" },
            { id: "c", joker: false, rank: 7, suit: "D" },
          ],
        },
      },
    };
    const m = meldOf(zone);
    expect(m?.kind).toBe("run");
    expect(m?.owner).toBe("p2");
    expect(m?.cards.map((c) => c.id)).toEqual(["a", "j", "c"]);
    expect(m?.cards[1]?.standsFor).toEqual({ rank: 6, suit: "D" });
    expect(meldOf({ ...zone, data: {} })).toBeNull();
  });

  it("finds what a selected card can do with a meld", () => {
    const can = {
      layOff: [
        { card: "x", zone: "meld:1", end: "low" },
        { card: "x", zone: "meld:1", end: "high" },
        { card: "y", zone: "meld:2", end: "high" },
      ],
      swap: [{ card: "x", zone: "meld:2" }],
    };
    const t = { can } as unknown as Parameters<typeof movesOnto>[0];
    expect(movesOnto(t, "x", "meld:1").layOff).toHaveLength(2);
    expect(movesOnto(t, "x", "meld:2").swap).toEqual({ card: "x", zone: "meld:2" });
    expect(movesOnto(t, "z", "meld:1")).toEqual({ layOff: [], swap: null });
  });
});
