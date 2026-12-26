import { asFace, cardName } from "@cards/cardlib";
import {
  type Action,
  type CardId,
  createGame,
  type GameState,
  type Json,
  legalActions,
  type PlayerId,
  viewFor,
} from "@cards/engine";
import { describe, expect, it, vi } from "vitest";
import { createHjarterBot, type HjarterLevel } from "./hjarter";
import { gameConfig, runGame, simRegistry } from "./sim";

vi.setConfig({ testTimeout: 120_000 });

const registry = simRegistry();
const code = (s: GameState, id: string) =>
  cardName(asFace(s.cards[id]?.face as Json))
    .replace("♠", "S")
    .replace("♥", "H")
    .replace("♦", "D")
    .replace("♣", "C");

const start = () =>
  createGame(
    {
      game: "hjarter",
      players: ["a", "b", "c", "d"].map((id) => ({ id, name: id })),
      dealer: "d",
      options: { houseRules: {} },
    },
    registry,
    "bot-test",
  );

/** Hands by code, the trick so far, a on turn, in the play step (trick 2 unless said). */
function rig(
  hands: Record<PlayerId, string[]>,
  plays: [PlayerId, string[]][] = [],
  opts: { trickNo?: number; points?: Record<PlayerId, number>; broken?: boolean } = {},
): GameState {
  const s = JSON.parse(JSON.stringify(start())) as GameState;
  const byCode = new Map<string, string>();
  for (const id of Object.keys(s.cards)) byCode.set(code(s, id), id);
  for (const z of Object.values(s.zones)) z.cards = [];
  const used = new Set<string>();
  const take = (c: string) => {
    const id = byCode.get(c);
    if (!id) throw new Error(`no ${c}`);
    used.add(id);
    return id;
  };
  for (const [p, codes] of Object.entries(hands))
    (s.zones[`hand:${p}`] as { cards: string[] }).cards = codes.map(take);
  const trick = plays.map(([p, codes]) => ({ player: p, cards: codes.map(take) }));
  (s.zones["trick"] as { cards: string[] }).cards = trick.flatMap((t) => t.cards);
  (s.zones["deck"] as { cards: string[] }).cards = Object.keys(s.cards).filter(
    (id) => !used.has(id),
  );
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  s.step = {
    ...(s.step as NonNullable<GameState["step"]>),
    id: "play",
    data: { trickNo: opts.trickNo ?? 2, plays: trick as unknown as Json },
  };
  for (const [p, v] of Object.entries(opts.points ?? {}))
    (s.players[p] as { data: Record<string, Json> }).data["points"] = v;
  s.data["broken"] = opts.broken ?? false;
  return { ...s, turn: "a" };
}

const decide = (level: HjarterLevel, s: GameState, p: PlayerId = "a") =>
  createHjarterBot(level, "t").decide({
    view: viewFor(s, p, registry),
    player: p,
    actions: legalActions(s, p, registry),
  });

const shown = (s: GameState, a: Action | null) =>
  a?.type === "step" || a?.type === "commit"
    ? (a.payload as CardId[])
        .map((id) => code(s, id))
        .sort()
        .join("+")
    : null;

const rest = { b: ["2D", "3D"], c: ["4D", "5D"], d: ["6D", "7D"] };

describe("HjarterBot", () => {
  it("normal passes the queen of spades and its most dangerous cards", () => {
    const s = start();
    const hand = (s.zones["hand:a"]?.cards ?? []).map((id) => code(s, id));
    const a = decide("normal", s);
    expect(a?.type).toBe("commit");
    const passed = shown(s, a)?.split("+") ?? [];
    expect(passed).toHaveLength(3);
    if (hand.includes("QS")) expect(passed).toContain("QS");
    for (const c of passed) expect(hand).toContain(c);
  });

  it("normal ducks under the winning card when it must follow", () => {
    const s = rig({ a: ["4S", "9S", "KS"], ...rest }, [
      ["b", ["10S"]],
      ["c", ["2S"]],
    ]);
    expect(shown(s, decide("normal", s))).toBe("9S");
  });

  it("normal throws the queen of spades when it can't follow", () => {
    const s = rig({ a: ["QS", "KH", "2C"], ...rest }, [["b", ["10D"]]]);
    expect(shown(s, decide("normal", s))).toBe("QS");
  });

  it("normal leads low and avoids hearts", () => {
    const s = rig({ a: ["2H", "9C", "4D", "KD"], ...rest }, [], { broken: true });
    expect(shown(s, decide("normal", s))).toBe("4D");
  });

  it("normal takes a point to stop a moon", () => {
    const s = rig(
      { a: ["AD", "3D"], ...rest },
      [
        ["b", ["10D"]],
        ["c", ["5H"]],
      ],
      {
        points: { d: 20 },
      },
    );
    expect(shown(s, decide("normal", s))).toBe("AD");
  });

  it("normal scores far better than random; every game ends", () => {
    let normal = 0;
    let random = 0;
    const games = 30;
    for (let i = 0; i < games; i++) {
      const config = gameConfig("hj-strength", i, { game: "hjarter", playerCounts: [4] });
      const bots = ["normal", "random", "normal", "random"];
      const run = runGame({ ...config, bots }, { checkInvariants: false, checkReplay: false });
      expect(run.state.status).toBe("finished");
      run.state.seatOrder.forEach((p, k) => {
        const score = run.state.players[p]?.score ?? 0;
        if (bots[k] === "normal") normal += score;
        else random += score;
      });
    }
    expect(normal).toBeLessThan(random * 0.75);
  });
});
