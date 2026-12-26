import { HOLLYWOOD_HOUSE_RULES } from "@cards/games";
import { describe, expect, it, vi } from "vitest";

// These tests play whole games: give them time (a busy CI machine is slow).
vi.setConfig({ testTimeout: 60_000 });

import { BOT_GAMES, KNOWN_GAMES } from ".";
import { BUDGET, formatReport, overBudget, percentile } from "./report";
import {
  BOT_KINDS,
  createBot,
  gameConfig,
  mergeReports,
  randomHouseRules,
  runGame,
  runSimulation,
} from "./sim";
import { botRng } from "./types";

describe("game configs", () => {
  it("are deterministic per seed and index, and vary between games", () => {
    expect(gameConfig("s", 1)).toEqual(gameConfig("s", 1));
    const configs = Array.from({ length: 30 }, (_, i) => gameConfig("s", i));
    expect(new Set(configs.map((c) => c.setup.players.length))).toEqual(new Set([4, 5, 6]));
    expect(new Set(configs.flatMap((c) => c.bots))).toEqual(new Set(BOT_KINDS["hollywood"]));
    for (const c of configs) expect(c.setup.players.map((p) => p.id)).toContain(c.setup.dealer);
    const four = gameConfig("s", 2, { playerCounts: [4], bots: ["easy"] });
    expect(four.bots).toEqual(["easy", "easy", "easy", "easy"]);
  });

  it("random house rules take allowed values for every key", () => {
    const rules = randomHouseRules(botRng("r"), "hollywood");
    for (const meta of HOLLYWOOD_HOUSE_RULES) expect(meta.values).toContainEqual(rules[meta.key]);
    expect(gameConfig("s", 0, { houseRules: "random" }).setup.options?.houseRules).not.toEqual({});
  });

  it("bots exist for every game that lists them; unknown ones are refused", () => {
    expect(BOT_GAMES).toEqual([
      "hollywood",
      "skitgubbe",
      "vandatta",
      "hjarter",
      "trettioett",
      "plump",
      "byggkasino",
    ]);
    expect(createBot("skitgubbe", "normal", "x").name).toBe("skitgubbe-normal");
    for (const g of BOT_GAMES) expect(KNOWN_GAMES).toContain(g);
    expect(createBot("hollywood", "random", "x").name).toBe("random");
    expect(createBot("hollywood", "easy", "x").name).toBe("hollywood-easy");
    expect(() => createBot("hollywood", "genius", "x")).toThrow(/no genius bot/);
    expect(() => createBot("nosuchgame", "easy", "x")).toThrow();
  });
});

describe("runGame", () => {
  const config = gameConfig("run", 4, { playerCounts: [4] });

  it("plays a whole game with no violations, and the same config gives the same game", () => {
    const run = runGame(config, { fuzzRate: 0.05 });
    expect(run.finished).toBe(true);
    expect(run.violations).toEqual([]);
    expect(run.state.results).toHaveLength(6);
    expect(run.fuzz.sent).toBeGreaterThan(10);
    expect(run.events["wentOut"] ?? 0).toBeGreaterThan(0);
    expect(run.roundsWith["roundStarted"]).toBe(5);
    const again = runGame(config, { fuzzRate: 0.05 });
    expect(again.log).toEqual(run.log);
  });

  it("times applyAction and the game when given a clock", () => {
    let t = 0;
    const run = runGame(config, {
      now: () => (t += 0.01),
      checkInvariants: false,
      checkReplay: false,
    });
    expect(run.applyMs.length).toBe(run.log.length);
    expect(run.gameMs).toBeGreaterThan(0);
  });

  it("flags a bot that makes an illegal move, or none", () => {
    const cheat = runGame(config, {
      createBot: (game, kind, seed) => {
        const real = createBot(game, kind, seed);
        return {
          name: "cheat",
          decide: (input) => {
            const a = real.decide(input);
            return a?.type === "step" && a.name === "discard" ? { ...a, payload: "nope" } : a;
          },
        };
      },
    });
    expect(cheat.violations[0]?.message).toMatch(/cheat made an illegal move .* INVALID_PAYLOAD/);
    const lazy = runGame(config, { createBot: () => ({ name: "lazy", decide: () => null }) });
    expect(lazy.violations[0]?.message).toBe("lazy gave no action");
    expect(lazy.finished).toBe(false);
  });

  it("flags a game that doesn't finish in time", () => {
    const run = runGame(config, { maxActions: 30, checkInvariants: false });
    expect(run.violations).toEqual([
      { seed: config.seed, action: 30, message: "unfinished after 30 actions" },
    ]);
  });
});

describe("runSimulation and the report", () => {
  it("adds up games and splits into parts that merge to the same totals", () => {
    const whole = runSimulation({ games: 3, seed: "m", playerCounts: [4], checkInvariants: false });
    expect(whole.finished).toBe(3);
    expect(whole.violationCount).toBe(0);
    expect(whole.rounds).toBe(18);
    expect(Object.values(whole.byBot).reduce((n, b) => n + b.seats, 0)).toBe(12);
    const parts = [
      runSimulation({ games: 1, seed: "m", playerCounts: [4], checkInvariants: false }),
      runSimulation({ games: 2, offset: 1, seed: "m", playerCounts: [4], checkInvariants: false }),
    ];
    const merged = mergeReports(parts);
    expect({ ...merged, applyMs: [], gameMs: [] }).toEqual({ ...whole, applyMs: [], gameMs: [] });
    expect(() => mergeReports([])).toThrow();

    const text = formatReport(whole);
    expect(text).toContain("Game: hollywood. Games: 3 (finished 3)");
    expect(text).toContain("Invariant violations: 0 ✔");
    expect(text).toContain("4 players: 3 games");
    expect(text).toMatch(/Buys per round: \d/);
    expect(text).toMatch(/Rounds where the stock was rebuilt: [\d.]+ %/);
  });

  it("lists violations and fuzz counts, and shows timing against the budget", () => {
    let t = 0;
    const r = runSimulation({
      games: 1,
      seed: "v",
      playerCounts: [4],
      maxActions: 10,
      fuzzRate: 0.5,
      now: () => (t += 0.5),
    });
    const text = formatReport(r);
    expect(text).toContain("Invariant violations: 1 ✘");
    expect(text).toContain("✘ v#0 @10: unfinished after 10 actions");
    expect(text).toMatch(/Fuzz: \d+ junk actions/);
    expect(text).toContain(`(budget ${BUDGET.applyActionMedianMs} ms)`);
    expect(text).toContain(`(budget ${BUDGET.gameMedianMs} ms)`);
  });
});

describe("budget", () => {
  it("percentiles by nearest rank", () => {
    expect(percentile([], 50)).toBe(0);
    expect(percentile([5, 1, 3], 50)).toBe(3);
    expect(percentile([5, 1, 3], 100)).toBe(5);
    expect(percentile([5, 1, 3], 0)).toBe(1);
  });

  it("names each overrun, and passes within budget or untimed", () => {
    expect(BUDGET).toEqual({ applyActionMedianMs: 1, gameMedianMs: 1000 });
    expect(overBudget({ applyMs: [0.1, 0.9, 3], gameMs: [200, 999, 2000] })).toEqual([]);
    expect(overBudget({ applyMs: [], gameMs: [] })).toEqual([]);
    expect(overBudget({ applyMs: [1, 1, 2], gameMs: [10] })).toEqual([
      "applyAction median 1.000 ms ≥ 1 ms",
    ]);
    expect(overBudget({ applyMs: [0.1], gameMs: [1000, 1200] })).toEqual([
      "game median 1000.0 ms ≥ 1000 ms",
    ]);
  });
});
