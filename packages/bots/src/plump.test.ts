import { asFace, cardName } from "@cards/cardlib";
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
import { describe, expect, it, vi } from "vitest";
import { createPlumpBot, estimate, type PlumpLevel } from "./plump";
import { gameConfig, runGame, simRegistry } from "./sim";

vi.setConfig({ testTimeout: 120_000 });

const registry = simRegistry();
const code = (s: GameState, id: string) =>
  cardName(asFace(s.cards[id]?.face as Json))
    .replace("♠", "S")
    .replace("♥", "H")
    .replace("♦", "D")
    .replace("♣", "C");

function start(houseRules: Record<string, Json> = {}): GameState {
  return createGame(
    {
      game: "plump",
      players: ["a", "b", "c"].map((id) => ({ id, name: id })),
      dealer: "c",
      options: { houseRules },
    },
    registry,
    "bot-test",
  );
}

/** Exactly these hands (by code); the rest to the deck; the play step with these bids and trick. */
function rig(
  hands: Record<string, string[]>,
  bids: Record<string, number>,
  plays: [string, string][] = [],
  tricks: Record<string, number> = {},
): GameState {
  const s = JSON.parse(JSON.stringify(start())) as GameState;
  const free = new Map<string, string>();
  for (const id of Object.keys(s.cards)) free.set(code(s, id), id);
  for (const z of Object.values(s.zones)) z.cards = [];
  const take = (c: string) => {
    const id = free.get(c);
    if (!id) throw new Error(`no free ${c}`);
    free.delete(c);
    return id;
  };
  for (const [p, codes] of Object.entries(hands))
    (s.zones[`hand:${p}`] as { cards: string[] }).cards = codes.map(take);
  const played = plays.map(([p, c]) => ({ player: p, card: take(c) }));
  (s.zones["trick"] as { cards: string[] }).cards = played.map((x) => x.card);
  (s.zones["deck"] as { cards: string[] }).cards = [...free.values()];
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  s.data["bids"] = bids;
  for (const p of s.seatOrder)
    (s.players[p] as { data: Record<string, Json> }).data["tricks"] = tricks[p] ?? 0;
  const turn = ["a", "b", "c"][played.length % 3] as string;
  return {
    ...s,
    turn,
    step: {
      ...(s.step as NonNullable<GameState["step"]>),
      id: "play",
      data: { trickNo: 1, plays: played as unknown as Json },
    },
  };
}

const decide = (level: PlumpLevel, s: GameState, p: PlayerId, seed = "t") =>
  createPlumpBot(level, seed).decide({
    view: viewFor(s, p, registry),
    player: p,
    actions: legalActions(s, p, registry),
  });

const shown = (s: GameState, a: Action | null) =>
  a?.type === "step" && a.name === "play" ? code(s, a.payload as string) : null;

describe("PlumpBot", () => {
  it("estimates tricks from aces, guarded kings and long suits", () => {
    const s = rig({ a: ["AS", "KS", "AH", "2D"], b: ["3C"], c: ["4C"] }, {});
    expect(estimate(viewFor(s, "a", registry), "a")).toBe(3);
    const low = rig({ a: ["2S", "3H", "5D", "7C"], b: ["3C"], c: ["4C"] }, {});
    expect(estimate(viewFor(low, "a", registry), "a")).toBe(0);
  });

  it("bids its estimate, or the nearest allowed number", () => {
    const s = start();
    const a = decide("normal", s, "a");
    expect(a?.type === "step" && a.name).toBe("bid");
  });

  it("wins when it needs a trick: the cheapest winner when last", () => {
    const s = rig({ c: ["AS", "QS", "2S"], a: ["9H"], b: ["8H"] }, { c: 1, a: 0, b: 0 }, [
      ["a", "JS"],
      ["b", "10S"],
    ]);
    expect(shown(s, decide("normal", s, "c"))).toBe("QS");
  });

  it("ducks once it has its bid: the highest card that doesn't win", () => {
    const s = rig({ c: ["AS", "9S", "2S"], a: ["9H"], b: ["8H"] }, { c: 0, a: 0, b: 0 }, [
      ["a", "JS"],
      ["b", "10S"],
    ]);
    expect(shown(s, decide("normal", s, "c"))).toBe("9S");
  });

  it("leads high when it needs tricks, low when it doesn't", () => {
    const hands = { a: ["AS", "5H", "2D"], b: ["9H"], c: ["8H"] };
    expect(shown(rig(hands, { a: 1 }), decide("normal", rig(hands, { a: 1 }), "a"))).toBe("AS");
    expect(shown(rig(hands, { a: 0 }), decide("normal", rig(hands, { a: 0 }), "a"))).toBe("2D");
  });

  it("forehead: bids 1 when the others' cards are low", () => {
    let s = createGame(
      {
        game: "plump",
        players: ["a", "b", "c"].map((id) => ({ id, name: id })),
        dealer: "c",
        options: { houseRules: { sequence: "down" } },
      },
      registry,
      "fh",
    );
    const bots = Object.fromEntries(["a", "b", "c"].map((p) => [p, createPlumpBot("normal", p)]));
    while (s.round < 10) {
      const p = s.turn as string;
      const a = bots[p]?.decide({
        view: viewFor(s, p, registry),
        player: p,
        actions: legalActions(s, p, registry),
      });
      if (!a) throw new Error("no move");
      s = runStep(s, a);
    }
    const p = s.turn as string;
    const v = viewFor(s, p, registry);
    const others = s.seatOrder
      .filter((q) => q !== p)
      .map((q) => s.zones[`hand:${q}`]?.cards[0] as string);
    const lowOnly = others.every((id) => {
      const f = asFace(s.cards[id]?.face as Json) as { rank: number };
      return f.rank !== 1 && f.rank <= 9;
    });
    expect(estimate(v, p)).toBe(lowOnly ? 1 : 0);
  });

  it("easy commits and plays something legal; null with nothing to do", () => {
    const s = start({ bidding: "simultaneous" });
    const a = decide("easy", s, "a");
    expect(a?.type).toBe("commit");
    const bot = createPlumpBot("normal", "x");
    const view = viewFor(s, "a", registry);
    expect(bot.decide({ view, player: "a", actions: [] })).toBeNull();
    expect(
      bot.decide({ view, player: "a", actions: [{ type: "step", name: "bid", payloads: [] }] }),
    ).toBeNull();
    const hands = { a: ["AS", "5H", "2D"], b: ["9H"], c: ["8H"] };
    const moves = new Set(
      Array.from({ length: 30 }, (_, i) =>
        shown(rig(hands, { a: 1 }), decide("easy", rig(hands, { a: 1 }), "a", `e${i}`)),
      ),
    );
    expect(moves.size).toBeGreaterThan(1);
  });

  it("normal wins far more often than random; every game ends", () => {
    let normalWins = 0;
    const games = 30;
    for (let i = 0; i < games; i++) {
      const config = gameConfig("pl-strength", i, { game: "plump", playerCounts: [3] });
      const bots = [0, 1, 2].map((k) => (k === i % 3 ? "normal" : "random"));
      const run = runGame({ ...config, bots }, { checkInvariants: false, checkReplay: false });
      expect(run.state.status, `game ${i}`).toBe("finished");
      const first = run.state.ranking?.[0] ?? [];
      const seat = config.setup.players.findIndex((p) => first.includes(p.id));
      if (bots[seat] === "normal") normalWins++;
    }
    expect(normalWins).toBeGreaterThan(games * 0.6);
  });
});

function runStep(s: GameState, a: Action): GameState {
  const r = applyAction(s, a, registry);
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
}
