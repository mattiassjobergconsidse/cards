/**
 * Spec sync (PLAN.md Phase 14): the house-rule table in
 * docs/rules/byggkasino/OPEN_QUESTIONS.md and ./data must agree.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOUSE_RULES } from "./data/houseRules";

const doc = (name: string) =>
  readFileSync(new URL(`../../../../docs/rules/byggkasino/${name}`, import.meta.url), "utf8");

/** Rows of the markdown table whose header row starts with `first`. */
function table(markdown: string, first: string): string[][] {
  const lines = markdown.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`| ${first} |`));
  if (start < 0) throw new Error(`no table starting with ${first}`);
  const rows: string[][] = [];
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith("|")) break;
    rows.push(
      line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim()),
    );
  }
  return rows;
}

const unquote = (cell: string) => cell.replace(/^`|`$/g, "");
const json = (cell: string) => JSON.parse(unquote(cell)) as unknown;

describe("OPEN_QUESTIONS.md ↔ house rules", () => {
  const oq = doc("OPEN_QUESTIONS.md");

  it("the house-rule table matches HOUSE_RULES: keys, values, defaults and sources", () => {
    const rows = table(oq, "Key");
    expect(rows.map((r) => unquote(r[0] ?? ""))).toEqual(HOUSE_RULES.map((r) => r.key));
    for (const [key, values, dflt, source] of rows) {
      const rule = HOUSE_RULES.find((r) => r.key === unquote(key ?? ""));
      expect((values ?? "").split(", ").map(json), key).toEqual(rule?.values);
      expect(json(dflt ?? ""), key).toEqual(rule?.default);
      expect(source, key).toBe(rule?.source);
    }
  });

  it("every house rule's question is in the decision table and points back to it", () => {
    const decisions = table(oq, "OQ");
    for (const rule of HOUSE_RULES) {
      const row = decisions.find((r) => r[0] === rule.source);
      expect(row?.[3], rule.key).toBe(`\`${rule.key}\``);
    }
  });

  it("every rule id the spec defines is unique", () => {
    const ids = [...doc("RULES_SPEC.md").matchAll(/^- \*\*(R-BK-[A-Z]+(?:-\d+)?)\*\*/gm)].map(
      (m) => m[1],
    );
    expect(ids.length).toBeGreaterThan(8);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
