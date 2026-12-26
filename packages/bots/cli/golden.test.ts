/** PLAN.md Phase 5: every recorded game replays exactly as recorded. */
import { describe, expect, it, vi } from "vitest";
import { checkGolden, goldenConfigs, recordGolden } from "../src/index";
import { formatGolden, readGoldenGames } from "./golden";

vi.setConfig({ testTimeout: 60_000 });

const games = readGoldenGames();

describe("golden replays", () => {
  it("the recorded set is complete (Hollywood 4–6, Skitgubbe 2–4, Vändåtta 3, 5, 8, Hjärter 3–5 players × four variants)", () => {
    expect(games.map((g) => g.name)).toEqual(
      goldenConfigs()
        .map((c) => c.name)
        .sort(),
    );
    expect(games).toHaveLength(84);
    for (const g of games) {
      expect(g.summary.status, g.name).toBe("finished");
      expect(g.name.startsWith(`${g.setup.game}-`), g.name).toBe(true);
    }
    expect(games.filter((g) => g.setup.game === "skitgubbe")).toHaveLength(12);
    expect(games.filter((g) => g.setup.game === "vandatta")).toHaveLength(12);
    expect(games.filter((g) => g.setup.game === "hjarter")).toHaveLength(12);
    expect(games.filter((g) => g.setup.game === "trettioett")).toHaveLength(12);
    expect(games.filter((g) => g.setup.game === "plump")).toHaveLength(12);
    expect(games.filter((g) => g.setup.game === "byggkasino")).toHaveLength(12);
  });

  it.each(games.map((g) => [g.name, g] as const))("%s replays unchanged", (_name, game) => {
    expect(checkGolden(game)).toEqual([]);
  });

  it("notices a change", () => {
    const [game] = games;
    if (!game) throw new Error("no golden games");
    expect(checkGolden({ ...game, summary: { ...game.summary, round: 1 } })[0]).toMatch(
      /the result changed/,
    );
    expect(checkGolden({ ...game, fingerprints: { ...game.fingerprints, state: "x" } })).toEqual([
      `${game.name}: the final game state changed`,
    ]);
    expect(
      checkGolden({ ...game, fingerprints: { ...game.fingerprints, events: "x", eventCount: 1 } }),
    ).toEqual([
      `${game.name}: ${1} events before, ${game.fingerprints.eventCount} now`,
      `${game.name}: the events along the way changed`,
    ]);
    expect(checkGolden({ ...game, seed: "another seed" }).length).toBeGreaterThan(0);
    expect(checkGolden({ ...game, log: game.log.slice(0, -5) }).length).toBeGreaterThan(0);
  });

  it("recording is deterministic and the file format round-trips", () => {
    const first = goldenConfigs()[0];
    if (!first) throw new Error("no configs");
    const again = recordGolden(first.name, first.config);
    const stored = games.find((g) => g.name === first.name);
    expect(JSON.parse(formatGolden(again))).toEqual(stored);
  });

  it("refuses to record a game that doesn't finish", () => {
    const first = goldenConfigs()[0];
    if (!first) throw new Error("no configs");
    const broken = { ...first.config, bots: first.config.bots.map(() => "nobody") };
    expect(() => recordGolden("broken", broken)).toThrow();
  });
});
