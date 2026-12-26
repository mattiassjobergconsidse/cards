import { asFace, cardName } from "@cards/cardlib";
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
import { gameConfig, runGame, simRegistry } from "./sim";
import { createTrettioettBot, type TrettioettLevel } from "./trettioett";

vi.setConfig({ testTimeout: 120_000 });

const registry = simRegistry();
const code = (s: GameState, id: string) =>
  cardName(asFace(s.cards[id]?.face as Json))
    .replace("♠", "S")
    .replace("♥", "H")
    .replace("♦", "D")
    .replace("♣", "C");

/** Exactly these cards (by code) in these zones (last = top), a on turn; the rest is the stock. */
function rig(zones: Record<string, string[]>, phase = "draw", stockLeft?: number): GameState {
  const s = JSON.parse(
    JSON.stringify(
      createGame(
        {
          game: "trettioett",
          players: ["a", "b", "c"].map((id) => ({ id, name: id })),
          dealer: "c",
        },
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
  (s.zones["stock"] as { cards: string[] }).cards = [...free.values()].slice(0, stockLeft);
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  if (s.step) s.step = { ...s.step, data: { ...s.step.data, phase, took: null, final: null } };
  return { ...s, turn: "a" };
}

const decide = (level: TrettioettLevel, s: GameState, p: PlayerId = "a", seed = "t") =>
  createTrettioettBot(level, seed).decide({
    view: viewFor(s, p, registry),
    player: p,
    actions: legalActions(s, p, registry),
  });

const shown = (s: GameState, a: Action | null) => {
  if (a?.type !== "step") return null;
  if (a.name === "discard") return `discard ${code(s, a.payload as string)}`;
  return a.payload === null ? a.name : `${a.name} ${String(a.payload)}`;
};

const others = { "hand:b": ["6D", "7D", "9D"], "hand:c": ["6C", "7C", "9C"] };

describe("TrettioettBot", () => {
  it("normal takes the discard when it helps, the stock otherwise", () => {
    let s = rig({ discard: ["KS"], "hand:a": ["AS", "2H", "QS"], ...others });
    expect(shown(s, decide("normal", s))).toBe("draw discard");
    s = rig({ discard: ["2D"], "hand:a": ["AS", "3H", "QS"], ...others });
    expect(shown(s, decide("normal", s))).toBe("draw stock");
  });

  it("normal throws the card that leaves the best three", () => {
    const s = rig({ discard: ["4C"], "hand:a": ["AS", "2H", "QS", "KS"], ...others }, "discard");
    expect(shown(s, decide("normal", s))).toBe("discard 2H");
  });

  it("normal knocks with a strong hand, sooner as the stock runs down", () => {
    let s = rig({ discard: ["4C"], "hand:a": ["AS", "QS", "6S"], ...others });
    expect(shown(s, decide("normal", s))).toBe("knock");
    s = rig({ discard: ["4C"], "hand:a": ["AS", "QS", "2S"], ...others });
    expect(shown(s, decide("normal", s))).toBe("draw stock");
    s = rig({ discard: ["4C"], "hand:a": ["AS", "QS", "2S"], ...others }, "draw", 10);
    expect(shown(s, decide("normal", s))).toBe("knock");
  });

  it("takes the discard when the stock is empty", () => {
    const s = rig({ discard: ["4C"], "hand:a": ["2S", "3H", "5D"], ...others }, "draw", 0);
    s.step = {
      ...(s.step as NonNullable<GameState["step"]>),
      data: { ...s.step?.data, final: ["a"] },
    };
    for (const level of ["easy", "normal"] as const)
      expect(shown(s, decide(level, s))).toBe("draw discard");
  });

  it("easy varies its moves", () => {
    const s = rig({ discard: ["KS"], "hand:a": ["AS", "2H", "QS"], ...others });
    const moves = new Set(
      Array.from({ length: 40 }, (_, i) => shown(s, decide("easy", s, "a", `e${i}`))),
    );
    expect(moves.size).toBeGreaterThan(1);
    const d = rig({ discard: ["4C"], "hand:a": ["AS", "2H", "QS", "KS"], ...others }, "discard");
    const throws = new Set(
      Array.from({ length: 40 }, (_, i) => shown(d, decide("easy", d, "a", `e${i}`))),
    );
    expect(throws.size).toBeGreaterThan(1);
  });

  it("returns null with nothing to do", () => {
    const s = rig({ discard: ["4C"], "hand:a": ["AS", "2H", "QS"], ...others });
    const bot = createTrettioettBot("normal", "x");
    const view = viewFor(s, "a", registry);
    expect(bot.decide({ view, player: "a", actions: [] })).toBeNull();
    expect(
      bot.decide({ view, player: "a", actions: [{ type: "step", name: "discard", payloads: [] }] }),
    ).toBeNull();
  });

  it("normal wins far more often than random; every game ends", () => {
    let normalWins = 0;
    const games = 40;
    for (let i = 0; i < games; i++) {
      const config = gameConfig("tt-strength", i, { game: "trettioett", playerCounts: [3] });
      const bots = [0, 1, 2].map((k) => (k === i % 3 ? "normal" : "random"));
      const run = runGame({ ...config, bots }, { checkInvariants: false, checkReplay: false });
      expect(run.state.status, `game ${i}`).toBe("finished");
      const first = run.state.ranking?.[0] ?? [];
      const seat = config.setup.players.findIndex((p) => p.id === first[0]);
      if (bots[seat] === "normal") normalWins++;
    }
    expect(normalWins).toBeGreaterThan(games * 0.6);
  });
});
