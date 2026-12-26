import { asFace, cardName, parseCard } from "@cards/cardlib";
import {
  type Action,
  createGame,
  type GameState,
  type Json,
  legalActions,
  type PlayerId,
  viewFor,
} from "@cards/engine";
import { describe, expect, it, vi } from "vitest";
import { type ByggkasinoLevel, createByggkasinoBot, worth } from "./byggkasino";
import { gameConfig, runGame, simRegistry } from "./sim";

vi.setConfig({ testTimeout: 120_000 });

const registry = simRegistry();
const code = (s: GameState, id: string) =>
  cardName(asFace(s.cards[id]?.face as Json))
    .replace("♠", "S")
    .replace("♥", "H")
    .replace("♦", "D")
    .replace("♣", "C");

/** Exactly these cards (by code) in these zones; the rest to the stock; a on turn. */
function rig(zones: Record<string, string[]>): GameState {
  const s = JSON.parse(
    JSON.stringify(
      createGame(
        { game: "byggkasino", players: ["a", "b"].map((id) => ({ id, name: id })), dealer: "b" },
        registry,
        "bot-test",
      ),
    ),
  ) as GameState;
  const free = new Map<string, string>();
  for (const id of Object.keys(s.cards)) free.set(code(s, id), id);
  for (const z of Object.values(s.zones)) z.cards = [];
  for (const [zone, codes] of Object.entries(zones))
    (s.zones[zone] as { cards: string[] }).cards = codes.map((c) => {
      const id = free.get(c);
      if (!id) throw new Error(`no free ${c}`);
      free.delete(c);
      return id;
    });
  (s.zones["stock"] as { cards: string[] }).cards = [...free.values()];
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  return { ...s, turn: "a" };
}

const decide = (level: ByggkasinoLevel, s: GameState, p: PlayerId = "a", seed = "t") =>
  createByggkasinoBot(level, seed).decide({
    view: viewFor(s, p, registry),
    player: p,
    actions: legalActions(s, p, registry),
  });

const shown = (s: GameState, a: Action | null) => {
  if (a?.type !== "step") return null;
  if (a.name === "lay") return `lay ${code(s, a.payload as string)}`;
  const m = a.payload as { card: string; items?: string[]; cards?: string[]; value?: number };
  if (a.name === "take")
    return `take ${code(s, m.card)}: ${(m.items ?? [])
      .map((id) => code(s, id))
      .sort()
      .join(" ")}`;
  return `build ${code(s, m.card)} = ${m.value}`;
};

describe("ByggkasinoBot", () => {
  it("values the casinos and aces most", () => {
    expect(worth(parseCard("10D") as never)).toBeGreaterThan(worth(parseCard("AS") as never));
    expect(worth(parseCard("5S") as never)).toBeGreaterThan(worth(parseCard("5H") as never));
  });

  it("normal takes the most valuable group, a sweep when it can", () => {
    const s = rig({ "hand:a": ["10H", "5C"], "hand:b": ["2C"], table: ["10D", "4H", "6H"] });
    expect(shown(s, decide("normal", s))).toBe("take 10H: 10D 4H 6H");
  });

  it("normal builds when it can't take, and lays out its cheapest card otherwise", () => {
    const s = rig({ "hand:a": ["3H", "9S"], "hand:b": ["2C"], table: ["6C", "KD"] });
    expect(shown(s, decide("normal", s))).toBe("build 3H = 9");
    const l = rig({ "hand:a": ["AH", "8C"], "hand:b": ["2C"], table: ["KD"] });
    expect(shown(l, decide("normal", l))).toBe("lay 8C");
  });

  it("easy varies; null with nothing to do", () => {
    const s = rig({ "hand:a": ["10H", "5C", "3D"], "hand:b": ["2C"], table: ["10D", "4H", "6H"] });
    const moves = new Set(
      Array.from({ length: 30 }, (_, i) => shown(s, decide("easy", s, "a", `e${i}`))),
    );
    expect(moves.size).toBeGreaterThan(1);
    const bot = createByggkasinoBot("normal", "x");
    expect(bot.decide({ view: viewFor(s, "a", registry), player: "a", actions: [] })).toBeNull();
  });

  it("normal wins far more often than random; every game ends", () => {
    let normalWins = 0;
    const games = 30;
    for (let i = 0; i < games; i++) {
      const config = gameConfig("bk-strength", i, { game: "byggkasino", playerCounts: [2] });
      const bots = [0, 1].map((k) => (k === i % 2 ? "normal" : "random"));
      const run = runGame({ ...config, bots }, { checkInvariants: false, checkReplay: false });
      expect(run.state.status, `game ${i}`).toBe("finished");
      const first = run.state.ranking?.[0] ?? [];
      const seat = config.setup.players.findIndex((p) => first.includes(p.id));
      if (bots[seat] === "normal") normalWins++;
    }
    expect(normalWins).toBeGreaterThan(games * 0.7);
  });
});
