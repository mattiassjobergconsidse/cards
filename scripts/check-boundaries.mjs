// Enforces the package dependency rule (PLAN.md §4):
//   engine ← cardlib ← games ← bots;  engine ← protocol ← net ← web
// Both package.json dependencies and actual import statements are checked.
// Ported from brew (scripts/check-boundaries.mjs).
import { join } from "node:path";
import { fail, listFiles, ROOT, read, rel, stripComments } from "./lib.mjs";

const ALLOWED = {
  "@cards/engine": [],
  "@cards/cardlib": ["@cards/engine"],
  "@cards/games": ["@cards/engine", "@cards/cardlib"],
  "@cards/bots": ["@cards/engine", "@cards/cardlib", "@cards/games"],
  "@cards/protocol": ["@cards/engine"],
  "@cards/net": ["@cards/engine", "@cards/protocol"],
  "@cards/web": [
    "@cards/engine",
    "@cards/cardlib",
    "@cards/games",
    "@cards/bots",
    "@cards/protocol",
    "@cards/net",
  ],
};
// Tests only (*.test.ts, __tests__/), declared as devDependencies: the network runtimes'
// integration tests play real games with the game modules and bots, and the protocol's
// tests check lobby settings against the real game registry.
const TEST_ALLOWED = {
  "@cards/protocol": ["@cards/games"],
  "@cards/net": ["@cards/cardlib", "@cards/games", "@cards/bots"],
};
const isTestFile = (file) => /\.test\.tsx?$/.test(file) || /[\\/]__tests__[\\/]/.test(file);

const DIRS = {
  "@cards/engine": "packages/engine",
  "@cards/cardlib": "packages/cardlib",
  "@cards/games": "packages/games",
  "@cards/bots": "packages/bots",
  "@cards/protocol": "packages/protocol",
  "@cards/net": "packages/net",
  "@cards/web": "apps/web",
};

const problems = [];
const importRe =
  /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;

for (const [pkg, dir] of Object.entries(DIRS)) {
  const manifest = JSON.parse(read(join(ROOT, dir, "package.json")));
  if (manifest.name !== pkg)
    problems.push(`${dir}/package.json is named ${manifest.name}, expected ${pkg}`);
  const runtime = Object.keys(manifest.dependencies ?? {}).filter((d) => d.startsWith("@cards/"));
  const dev = Object.keys(manifest.devDependencies ?? {}).filter((d) => d.startsWith("@cards/"));
  const declared = [...runtime, ...dev];
  const testOnly = TEST_ALLOWED[pkg] ?? [];
  for (const dep of runtime) {
    if (!ALLOWED[pkg].includes(dep))
      problems.push(`${pkg} must not depend on ${dep} (package.json)`);
  }
  for (const dep of dev) {
    if (!ALLOWED[pkg].includes(dep) && !testOnly.includes(dep))
      problems.push(`${pkg} must not depend on ${dep} (package.json devDependencies)`);
  }
  for (const file of listFiles(join(ROOT, dir, "src"), /\.(ts|tsx)$/)) {
    const src = stripComments(read(file));
    for (const m of src.matchAll(importRe)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? "";
      if (spec.startsWith("@cards/")) {
        const target = spec.split("/").slice(0, 2).join("/");
        if (target === pkg) continue;
        const allowed =
          ALLOWED[pkg].includes(target) || (isTestFile(file) && testOnly.includes(target));
        if (!allowed) problems.push(`${rel(file)} imports ${target}, not allowed for ${pkg}`);
        else if (!declared.includes(target))
          problems.push(`${rel(file)} imports ${target} but ${pkg} does not declare it`);
      }
      if (/^(\.\.\/)+(packages|apps)\//.test(spec) || spec.includes("/packages/")) {
        problems.push(
          `${rel(file)} reaches into another package by path (${spec}); import "@cards/..." instead`,
        );
      }
    }
  }
}
if (problems.length) fail("Package boundary check failed", problems);
console.log("✔ Package boundaries respected");
