/**
 * Spec sync (PLAN.md Phase 1): the tables in docs/rules/hollywood/ and the
 * data in ./data must agree, so neither can change without the other.
 */
import { readFileSync } from "node:fs";
import { cardValue, parseCard } from "@cards/cardlib";
import { describe, expect, it } from "vitest";
import { MAX_REFILLS } from ".";
import { CONTRACTS, cardsNeeded, contractCode, ROUNDS } from "./data/contracts";
import { HOUSE_RULES } from "./data/houseRules";
import { PENALTIES } from "./data/penalties";

const doc = (name: string) =>
  readFileSync(new URL(`../../../../docs/rules/hollywood/${name}`, import.meta.url), "utf8");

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

describe("RULES_SPEC.md ↔ data", () => {
  const spec = doc("RULES_SPEC.md");

  it("the contract table matches CONTRACTS, round by round", () => {
    const rows = table(spec, "Round");
    expect(rows).toHaveLength(ROUNDS);
    rows.forEach(([round, , parts, cards], i) => {
      expect(Number(round)).toBe(i + 1);
      expect(parts).toBe(contractCode(CONTRACTS[i] as (typeof CONTRACTS)[number]));
      expect(Number(cards)).toBe(cardsNeeded(i + 1));
    });
    expect(rows.map((r) => Number(r[3]))).toEqual([6, 7, 8, 9, 9, 10]);
  });

  it("the penalty table matches PENALTIES", () => {
    const rows = table(spec, "Card");
    const expected: Record<string, string[]> = {
      Ace: ["AS"],
      "2–9": ["2H", "3H", "4H", "5H", "6H", "7H", "8H", "9H"],
      "10, J, Q, K": ["10D", "JD", "QD", "KD"],
      Joker: ["JK1"],
    };
    expect(rows.map((r) => r[0])).toEqual(Object.keys(expected));
    for (const [label, points] of rows) {
      for (const code of expected[label ?? ""] ?? [])
        expect(cardValue(parseCard(code), PENALTIES), `${label} ${code}`).toBe(Number(points));
    }
  });

  it("R-HW-STOCK names the rebuild limit the code uses (HW-30)", () => {
    expect(spec).toContain(`at most **${MAX_REFILLS} times per round** (HW-30)`);
  });

  it("every rule ID in the spec is unique", () => {
    const ids = [...spec.matchAll(/\*\*(R-HW-[A-Z0-9-]+)\*\*/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("OPEN_QUESTIONS.md ↔ house rules", () => {
  const oq = doc("OPEN_QUESTIONS.md");

  it("the house-rule table matches HOUSE_RULES: keys, values, defaults and sources", () => {
    const rows = table(oq, "Key");
    expect(rows.map((r) => unquote(r[0] ?? ""))).toEqual(HOUSE_RULES.map((r) => r.key));
    for (const [key, values, dflt, source] of rows) {
      const rule = HOUSE_RULES.find((r) => r.key === unquote(key ?? ""));
      expect(rule, key).toBeDefined();
      expect((values ?? "").split(", ").map(json)).toEqual(rule?.values);
      expect(json(dflt ?? "")).toEqual(rule?.default);
      expect(source).toBe(rule?.source);
    }
  });

  it("every house rule's question is in the decision table and points back to it", () => {
    const decisions = table(oq, "OQ");
    for (const rule of HOUSE_RULES) {
      const row = decisions.find((r) => r[0] === rule.source);
      expect(row?.[3], rule.key).toBe(`\`${rule.key}\``);
    }
  });
});
