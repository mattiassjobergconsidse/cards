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
import { createVandattaBot, type VandattaLevel } from "./vandatta";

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
      game: "vandatta",
      players: ["a", "b", "c"].map((id) => ({ id, name: id })),
      dealer: "c",
      options: { houseRules },
    },
    registry,
    "bot-test",
  );
}

/** Exactly these cards (by code) in these zones, a on turn; the rest goes to the stock. */
function rig(zones: Record<string, string[]>, suit: string | null = null): GameState {
  const s = JSON.parse(JSON.stringify(start())) as GameState;
  const free = new Map<string, string[]>();
  for (const id of Object.keys(s.cards)) {
    const c = code(s, id);
    free.set(c, [...(free.get(c) ?? []), id]);
  }
  for (const z of Object.values(s.zones)) z.cards = [];
  for (const [zone, codes] of Object.entries(zones))
    (s.zones[zone] as { cards: string[] }).cards = codes.map((c) => {
      const id = free.get(c)?.pop();
      if (!id) throw new Error(`no free ${c}`);
      return id;
    });
  (s.zones["stock"] as { cards: string[] }).cards = [...free.values()].flat();
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  s.data["suit"] = suit;
  return { ...s, turn: "a" };
}

const decide = (level: VandattaLevel, s: GameState, p: PlayerId = "a", seed = "t") =>
  createVandattaBot(level, seed).decide({
    view: viewFor(s, p, registry),
    player: p,
    actions: legalActions(s, p, registry),
  });

/** A play as codes ("AH+4H", "8D>S", with "!" for a call), or the action's name. */
const shown = (s: GameState, a: Action | null) => {
  if (a?.type !== "step") return null;
  if (a.name !== "play") return a.name;
  const p = a.payload as { cards: string[]; suit: string | null; call: boolean };
  return (
    p.cards.map((id) => code(s, id)).join("+") + (p.suit ? `>${p.suit}` : "") + (p.call ? "!" : "")
  );
};

const others = { "hand:b": ["6D", "7D", "9D"], "hand:c": ["6C", "7C", "9C"] };

describe("VandattaBot", () => {
  it("normal goes out when it can", () => {
    const s = rig({ discard: ["9H"], "hand:a": ["5H", "5S"], ...others });
    expect(shown(s, decide("normal", s))).toMatch(/^5H\+5S$|^5S\+5H$/);
  });

  it("normal plays an ace with its follow-up before an ordinary card", () => {
    const s = rig({ discard: ["9H"], "hand:a": ["AH", "4H", "KH", "2S"], ...others });
    expect(shown(s, decide("normal", s))).toMatch(/^AH\+/);
  });

  it("normal keeps its 8 while something else fits, and then names its longest suit", () => {
    let s = rig({ discard: ["9H"], "hand:a": ["8S", "3H", "KC", "QC"], ...others });
    expect(shown(s, decide("normal", s))).toBe("3H");
    s = rig({ discard: ["9H"], "hand:a": ["8S", "2C", "KC", "QD"], ...others });
    expect(shown(s, decide("normal", s))).toBe("8S>C");
  });

  it("normal always says lappen; easy sometimes forgets", () => {
    const s = rig({ discard: ["9H"], "hand:a": ["3H", "KC"], ...others });
    expect(shown(s, decide("normal", s))).toBe("3H!");
    const easy = Array.from({ length: 40 }, (_, i) => shown(s, decide("easy", s, "a", `e${i}`)));
    expect(easy).toContain("3H!");
    expect(easy).toContain("3H");
  });

  it.each(["easy", "normal"] as const)("%s draws when nothing fits, then passes", (level) => {
    let s = rig({ discard: ["9H"], "hand:a": ["2C", "3C"], ...others });
    expect(shown(s, decide(level, s))).toBe("draw");
    s = {
      ...s,
      step: { ...(s.step as NonNullable<GameState["step"]>), data: { ...s.step?.data, draws: 3 } },
    };
    expect(shown(s, decide(level, s))).toBe("pass");
  });

  it("normal wins far more often than random; every game ends", () => {
    let normalWins = 0;
    const games = 40;
    for (let i = 0; i < games; i++) {
      const config = gameConfig("va-strength", i, { game: "vandatta", playerCounts: [3] });
      const bots = ["normal", "random", "random"].map((_, k) =>
        k === i % 3 ? "normal" : "random",
      );
      const run = runGame({ ...config, bots }, { checkInvariants: false, checkReplay: false });
      expect(run.state.status, `game ${i}`).toBe("finished");
      const first = run.state.ranking?.[0] ?? [];
      const seat = config.setup.players.findIndex((p) => p.id === first[0]);
      if (bots[seat] === "normal") normalWins++;
    }
    expect(normalWins).toBeGreaterThan(games * 0.6);
  });
});
