/** Phase 11: the rules in brief, the contract table, the card points and the in-game help. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage, translate } from "../i18n";
import { RulesPage } from "../pages/RulesPage";
import { GAMES_WITH_RULES, quickRef } from "../rules/quickRef";
import { ChangedRules, ContractTable, contractsOf, HelpSheet, pointsOf } from "./Help";

const en = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) =>
  translate("en", key, vars);

afterEach(() => setLanguage("sv"));

describe("the rules in brief", () => {
  it("Swedish and English have the same sections and the same number of points", () => {
    for (const game of GAMES_WITH_RULES) {
      const sv = quickRef(game, "sv");
      const english = quickRef(game, "en");
      expect(sv.length).toBeGreaterThan(5);
      expect(sv.map((s) => [s.id, s.points.length])).toEqual(
        english.map((s) => [s.id, s.points.length]),
      );
    }
    expect(quickRef("nosuchgame", "sv")).toEqual([]);
  });

  it("the rules page shows every game's rules, contracts and points", () => {
    const html = renderToStaticMarkup(<RulesPage />);
    expect(html).toContain("Hollywood");
    expect(html).toContain("Köpa");
    expect(html).toContain('data-testid="contract-table"');
    expect(html).toContain('data-testid="points-table"');
  });
});

describe("tables from the game's data", () => {
  it("the penalty points match RULES_SPEC R-HW-SCORE", () => {
    expect(pointsOf(en, "hollywood")).toEqual([
      { card: "Ace", points: 15 },
      { card: "2–9", points: 5 },
      { card: "10–King", points: 10 },
      { card: "Joker", points: 25 },
    ]);
    expect(pointsOf(en, "other")).toEqual([]);
  });

  it("the contract table lists six rounds with their card counts and marks the current one", () => {
    setLanguage("en");
    expect(contractsOf("hollywood")).toHaveLength(6);
    const html = renderToStaticMarkup(<ContractTable game="hollywood" current={3} />);
    expect(html.match(/<tr/g)).toHaveLength(7);
    expect(html).toMatch(/aria-current="step"[^>]*><td[^>]*>3<\/td><td[^>]*>two runs of four/);
    // Memory aid 6-7-8-9-9-10.
    const counts = [...html.matchAll(/text-right tabular-nums">(\d+)</g)].map((m) => m[1]);
    expect(counts).toEqual(["6", "7", "8", "9", "9", "10"]);
    expect(renderToStaticMarkup(<ContractTable game="other" />)).toBe("");
  });
});

describe("the in-game help", () => {
  it("lists the house rules this room changed, or says there are none", () => {
    setLanguage("en");
    expect(renderToStaticMarkup(<ChangedRules game="hollywood" rules={{}} />)).toContain("None –");
    const html = renderToStaticMarkup(
      <ChangedRules game="hollywood" rules={{ goOutByDiscard: false, jokers: 4 }} />,
    );
    expect(html).not.toContain("None –");
    expect(html.match(/<li/g)).toHaveLength(2);
  });

  it("is a labelled modal dialog with a close button", () => {
    setLanguage("en");
    const html = renderToStaticMarkup(
      <HelpSheet game="hollywood" rules={{}} round={2} onClose={() => {}} />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="help-title"');
    expect(html).toContain(en("help.close"));
    expect(html).toContain("The goal");
  });
});
