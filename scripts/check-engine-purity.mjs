// The engine, the card library, the game modules and the bots must be pure and
// deterministic (PLAN.md §5.1). Randomness goes through the seeded RNG in game
// state; time and the DOM are off limits. Ported from brew.
import { join } from "node:path";
import { fail, listFiles, ROOT, read, rel, stripComments } from "./lib.mjs";

// Bots are pure too: they must play the same way from the same seed (simulations, replays).
const PURE_DIRS = [
  "packages/engine/src",
  "packages/cardlib/src",
  "packages/games/src",
  "packages/bots/src",
];
const BANNED = [
  { re: /\bMath\.random\b/, why: "use the seeded RNG in game state" },
  { re: /\bDate\.now\b/, why: "no clocks in the engine" },
  { re: /\bnew Date\b/, why: "no clocks in the engine" },
  { re: /\bperformance\.now\b/, why: "no clocks in the engine" },
  { re: /\bcrypto\.(getRandomValues|randomUUID)\b/, why: "use the seeded RNG in game state" },
  { re: /\bwindow\b/, why: "no DOM in the engine" },
  { re: /\bdocument\b/, why: "no DOM in the engine" },
  { re: /\blocalStorage\b|\bindexedDB\b|\bfetch\s*\(/, why: "no I/O in the engine" },
  {
    re: /\bsetTimeout\b|\bsetInterval\b/,
    why: "no timers in the engine (use host system actions)",
  },
];
// Node built-ins (fs, path, …) are allowed only in *.test.ts files (spec-sync tests read the docs).
const BANNED_OUTSIDE_TESTS = [
  { re: /from\s+["']node:|require\(\s*["']node:/, why: "no Node built-ins outside tests" },
];

const problems = [];
for (const dir of PURE_DIRS) {
  for (const file of listFiles(join(ROOT, dir), /\.(ts|tsx|js|mjs)$/)) {
    const lines = stripComments(read(file)).split("\n");
    const rules = file.endsWith(".test.ts") ? BANNED : [...BANNED, ...BANNED_OUTSIDE_TESTS];
    lines.forEach((line, i) => {
      for (const { re, why } of rules) {
        if (re.test(line)) problems.push(`${rel(file)}:${i + 1} matches ${re} (${why})`);
      }
    });
  }
}
if (problems.length) fail("Engine purity check failed", problems);
console.log("✔ Purity: no banned APIs in engine, cardlib, games or bots");
