// Repository hygiene (PLAN.md §8, §9 rule 10): reference photos (docs/images/)
// and local secrets (.env files) must never be committed. Ported from brew.
import { execFileSync } from "node:child_process";
import { fail, ROOT } from "./lib.mjs";

let tracked = [];
try {
  tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
} catch {
  console.warn("⚠ git not available; skipping the repo hygiene check (it always runs in CI)");
  process.exit(0);
}
const problems = tracked.filter((f) => f.startsWith("docs/images/") || /(^|\/)\.env(\.|$)/.test(f));
if (problems.length) fail("Files that must never be committed are tracked by git", problems);
console.log("✔ Repo hygiene: no docs/images/ or .env files tracked");
