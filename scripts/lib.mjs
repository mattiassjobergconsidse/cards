// Shared helpers for repo check scripts (plain Node, works on Windows and Linux).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Recursively list files under `dir` whose names match `pattern`, skipping build output. */
export function listFiles(dir, pattern) {
  const out = [];
  const skip = new Set(["node_modules", "dist", "dist-types"]);
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      if (skip.has(name)) continue;
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (pattern.test(name)) out.push(full);
    }
  };
  walk(dir);
  return out;
}

export const rel = (p) => relative(ROOT, p).split(sep).join("/");
export const read = (p) => readFileSync(p, "utf8");

/** Remove // and /* *\/ comments so documentation text does not trigger checks. */
export function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

export function fail(title, problems) {
  console.error(`✖ ${title}`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
