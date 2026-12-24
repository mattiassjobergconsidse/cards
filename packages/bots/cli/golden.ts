/**
 * Golden replays (PLAN.md Phase 5).
 *
 *   pnpm golden            replay every recorded game and report changes
 *   pnpm golden --record   (re)record them: only when a game's rules or the
 *                          bots were deliberately changed; see AGENTS.md
 *
 * The games live in packages/bots/golden/*.json (one action per line, so a
 * diff shows where a game went another way).
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { checkGolden, type GoldenGame, goldenConfigs, recordGolden } from "../src/index";

export const GOLDEN_DIR = new URL("../golden/", import.meta.url);

/** One game as JSON text: the header readable, then one action per line. */
export function formatGolden(game: GoldenGame): string {
  const { log, ...head } = game;
  const header = JSON.stringify(head, null, 2).replace(/\n}$/, "");
  const actions = log.map((a) => `    ${JSON.stringify(a)}`).join(",\n");
  return `${header},\n  "log": [\n${actions}\n  ]\n}\n`;
}

export function readGoldenGames(dir: URL = GOLDEN_DIR): GoldenGame[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as GoldenGame);
}

function main(argv: readonly string[]): number {
  if (argv.includes("--record")) {
    mkdirSync(GOLDEN_DIR, { recursive: true });
    for (const { name, config } of goldenConfigs()) {
      const game = recordGolden(name, config);
      writeFileSync(new URL(`${name}.json`, GOLDEN_DIR), formatGolden(game));
      console.log(
        `recorded ${name}: ${game.log.length} actions, ${game.fingerprints.eventCount} events`,
      );
    }
    return 0;
  }
  const games = readGoldenGames();
  const problems = games.flatMap(checkGolden);
  for (const p of problems) console.error(p);
  console.log(
    `${games.length} golden games, ${problems.length === 0 ? "all unchanged" : `${problems.length} changes`}`,
  );
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1]?.endsWith("golden.ts")) process.exitCode = main(process.argv.slice(2));
