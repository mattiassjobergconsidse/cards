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
import { gameConfig, runGame, simRegistry } from "./sim";
import { createSkitgubbeBot, type SkitgubbeLevel } from "./skitgubbe";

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
      game: "skitgubbe",
      players: ["a", "b", "c"].map((id) => ({ id, name: id })),
      dealer: "c",
      options: { houseRules },
    },
    registry,
    "bot-test",
  );
}

/** Put exactly these cards (by code) in these zones; the rest goes to the burned heap. */
function rig(state: GameState, zones: Record<string, string[]>): GameState {
  const s = JSON.parse(JSON.stringify(state)) as GameState;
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
  (s.zones["burned"] as { cards: string[] }).cards = [...free.values()].flat();
  return s;
}

const decide = (level: SkitgubbeLevel, s: GameState, p: PlayerId) =>
  createSkitgubbeBot(level, "t").decide({
    view: viewFor(s, p, registry),
    player: p,
    actions: legalActions(s, p, registry),
  });

const played = (s: GameState, a: Action | null) =>
  a?.type === "step" && Array.isArray(a.payload)
    ? (a.payload as string[]).map((id) => code(s, id)).sort()
    : a;

describe("SkitgubbeBot", () => {
  it("normal puts its strongest cards face up before the start; easy is ready at once", () => {
    const s = rig(start({ swapBeforeStart: true }), {
      "hand:a": ["10H", "AS", "3C"],
      "up:a": ["4D", "5D", "6D"],
      "down:a": ["7S", "8S", "9S"],
    });
    const swap = decide("normal", s, "a");
    expect(swap).toMatchObject({ name: "swap" });
    expect(played(s, swap)).toEqual(["10H", "4D"]);
    expect(decide("easy", s, "a")).toMatchObject({ name: "ready" });
  });

  it("normal sheds every copy of its lowest ordinary rank and keeps its 10s and 2s", () => {
    let s = rig(start({ swapBeforeStart: false }), {
      pile: ["4C"],
      stock: ["KH", "KD", "KS"],
      "hand:a": ["10H", "2S", "6C", "6D", "9H"],
      "up:a": ["QD"],
      "down:a": ["JS"],
    });
    s = { ...s, turn: "a" } as GameState;
    expect(played(s, decide("normal", s, "a"))).toEqual(["6C", "6D"]);
  });

  it("normal burns a big pile with a 10 even when it could play something else", () => {
    let s = rig(start({ swapBeforeStart: false }), {
      pile: ["3C", "4C", "5C", "6C", "7C", "8C"],
      "hand:a": ["10H", "9D"],
      "up:a": ["QD"],
      "down:a": ["JS"],
    });
    s = { ...s, turn: "a" } as GameState;
    expect(played(s, decide("normal", s, "a"))).toEqual(["10H"]);
  });

  it.each(["easy", "normal"] as const)(
    "%s: stuck, it turns a chance card before taking the pile",
    (level) => {
      let s = rig(start({ swapBeforeStart: false }), {
        pile: ["AC"],
        stock: ["KH"],
        "hand:a": ["3H", "4D"],
        "up:a": ["QD"],
        "down:a": ["JS"],
      });
      s = { ...s, turn: "a" } as GameState;
      expect(decide(level, s, "a")).toMatchObject({ name: "chance" });
      const after = applyAction(s, decide(level, s, "a") as Action, registry);
      expect(after.ok).toBe(true);
    },
  );

  it("normal is the skitgubbe far less often than random; no game goes on for ever", () => {
    let normalLast = 0;
    let randomLast = 0;
    const games = 120;
    for (let i = 0; i < games; i++) {
      const config = gameConfig("sg-strength", i, {
        game: "skitgubbe",
        playerCounts: [2],
        houseRules: "random",
      });
      const bots = i % 2 === 0 ? ["normal", "random"] : ["random", "normal"];
      const run = runGame(
        { ...config, bots },
        { checkInvariants: false, checkReplay: false, maxActions: 4000 },
      );
      expect(run.state.status, `game ${i}`).toBe("finished");
      const last = run.state.ranking?.at(-1)?.[0];
      const lastSeat = config.setup.players.findIndex((p) => p.id === last);
      if (bots[lastSeat] === "normal") normalLast++;
      else randomLast++;
    }
    expect(normalLast + randomLast).toBe(games);
    expect(normalLast).toBeLessThan(games * 0.3);
  });
});
