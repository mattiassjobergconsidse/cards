/** The table components (PLAN.md Phase 8): text, labels and layout helpers. */
import type { StandardFace } from "@cards/cardlib";
import { HOLLYWOOD_CONTRACTS } from "@cards/games";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage, translate } from "../i18n";
import { ContractBadge, contractText } from "./ContractBadge";
import { fanOverhang, fanStep, Hand, handSpacing, keyTarget, slotAtX } from "./Hand";
import { Meld } from "./Meld";
import { OpponentSeat } from "./OpponentSeat";
import { Pile } from "./Pile";
import { ScoreSheet } from "./ScoreSheet";

afterEach(() => setLanguage("sv"));
const sv = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) =>
  translate("sv", k, v);
const en = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) =>
  translate("en", k, v);
const f = (
  suit: "S" | "H" | "D" | "C",
  rank: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13,
): StandardFace => ({ suit, rank });

describe("contracts in words", () => {
  it("reads every Hollywood contract in Swedish and English", () => {
    expect(HOLLYWOOD_CONTRACTS.map((c) => contractText(sv, c))).toEqual([
      "två trissar",
      "en triss och en stege om fyra",
      "två stegar om fyra (olika färger)",
      "tre trissar",
      "tre stegar om tre (olika färger)",
      "två trissar och en stege om fyra (hela handen)",
    ]);
    expect(contractText(en, HOLLYWOOD_CONTRACTS[2] as (typeof HOLLYWOOD_CONTRACTS)[number])).toBe(
      "two runs of four (different suits)",
    );
  });

  it("shows the round and the contract", () => {
    const html = renderToStaticMarkup(
      <ContractBadge
        round={3}
        rounds={6}
        contract={HOLLYWOOD_CONTRACTS[2] as (typeof HOLLYWOOD_CONTRACTS)[number]}
      />,
    );
    expect(html).toContain("Omgång 3 av 6");
    expect(html).toContain("två stegar om fyra");
  });
});

describe("hand", () => {
  it("spaces cards to fit, between a quarter and most of a card", () => {
    expect(handSpacing(1, 64, 100)).toBe(64);
    expect(handSpacing(11, 64, 360)).toBeCloseTo(29.6, 1);
    expect(handSpacing(30, 64, 300)).toBe(16);
    expect(handSpacing(3, 64, 1000)).toBeCloseTo(39.68, 2);
    expect(slotAtX(-50, 5, 20)).toBe(0);
    expect(slotAtX(41, 5, 20)).toBe(2);
    expect(slotAtX(500, 5, 20)).toBe(4);
  });

  it("a fan keeps room for its outermost cards' tilt", () => {
    expect(fanStep(11)).toBeCloseTo(30 / 11);
    expect(fanStep(4)).toBe(3);
    // 11 cards: the end card turns ~13.6° and its top swings ~25 px out.
    expect(fanOverhang(11, 64)).toBeGreaterThanOrEqual(25);
    expect(fanOverhang(11, 64)).toBeLessThanOrEqual(30);
    expect(fanOverhang(1, 64)).toBe(0);
    expect(fanOverhang(11, 64, 0)).toBe(0);
    expect(fanOverhang(3, 64)).toBeLessThan(fanOverhang(11, 64));
  });

  it("each card is a toggle with its name; dimmed cards can't be pressed", () => {
    const html = renderToStaticMarkup(
      <Hand
        cards={[
          { id: "a", face: f("H", 7) },
          { id: "b", face: f("S", 1) },
        ]}
        selected={new Set(["a"])}
        dimmed={new Set(["b"])}
      />,
    );
    expect(html).toContain('aria-label="Din hand, 2 kort"');
    // One tab stop: the first card; a dimmed card is still reachable but marked.
    expect(html).toMatch(/tabindex="0" aria-pressed="true" aria-label="hjärter sju"/);
    expect(html).toMatch(
      /tabindex="-1" aria-pressed="false" aria-label="spader ess" aria-disabled="true"/,
    );
  });

  it("arrows, Home and End move along the hand and stop at its ends", () => {
    expect(keyTarget("ArrowRight", 0, 5)).toBe(1);
    expect(keyTarget("ArrowRight", 4, 5)).toBe(4);
    expect(keyTarget("ArrowLeft", 0, 5)).toBe(0);
    expect(keyTarget("ArrowUp", 3, 5)).toBe(2);
    expect(keyTarget("ArrowDown", 3, 5)).toBe(4);
    expect(keyTarget("Home", 3, 5)).toBe(0);
    expect(keyTarget("End", 1, 5)).toBe(4);
    expect(keyTarget(" ", 1, 5)).toBeNull();
    expect(keyTarget("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("table pieces", () => {
  it("piles say what they are and how many cards they hold", () => {
    expect(renderToStaticMarkup(<Pile kind="stock" count={41} />)).toContain("Draghögen, 41 kort");
    const discard = renderToStaticMarkup(
      <Pile kind="discard" count={3} top={f("S", 8)} onTake={() => {}} />,
    );
    expect(discard).toContain("Ta från Slänghögen, 3 kort");
    expect(renderToStaticMarkup(<Pile kind="discard" count={0} />)).toContain("border-dashed");
  });

  it("a meld names itself and what each joker stands for", () => {
    const run = renderToStaticMarkup(
      <Meld
        kind="run"
        cards={[
          { id: "1", face: f("D", 5) },
          { id: "2", face: { joker: 1, color: "red" }, standsFor: { rank: 6, suit: "D" } },
          { id: "3", face: f("D", 7) },
        ]}
      />,
    );
    expect(run).toContain("Stege i ruter: ruter fem, joker som 6♦, ruter sju");
    expect(run).toContain("= 6♦");
    setLanguage("en");
    const set = renderToStaticMarkup(
      <Meld
        kind="set"
        cards={[
          { id: "1", face: f("S", 12) },
          { id: "2", face: f("H", 12) },
          { id: "3", face: { joker: 2, color: "black" }, standsFor: { rank: 12, suit: null } },
        ]}
        onDrop={() => {}}
      />,
    );
    expect(set).toContain("Lay off on Set of queens: queen of spades, queen of hearts, joker as Q");
  });

  it("an opponent shows cards, score, laid down and turn", () => {
    const html = renderToStaticMarkup(
      <OpponentSeat name="Bo" cards={9} score={35} melded turn dealer />,
    );
    expect(html).toContain("Bo: 9 kort, 35 poäng");
    expect(html).toContain("utlagd");
    expect(html).toContain('data-turn="true"');
    expect(html.match(/kortets baksida|ett kort, baksidan upp/g)?.length).toBe(5);
  });

  it("the score sheet totals the rounds and marks the leader", () => {
    const html = renderToStaticMarkup(
      <ScoreSheet
        players={[
          { id: "a", name: "Ada" },
          { id: "b", name: "Bo" },
        ]}
        rounds={6}
        points={[
          { a: 0, b: 35 },
          { a: 42, b: 0 },
        ]}
      />,
    );
    expect(html).toContain(">42<");
    expect(html).toMatch(/score-best">35<span class="sr-only"> \(leder\)/);
    expect(html.match(/<tr>/g)?.length).toBe(8);
  });

  it("the score sheet can label rows and name a 0 (Plump's cards and plumps)", () => {
    const html = renderToStaticMarkup(
      <ScoreSheet
        players={[{ id: "a", name: "Ada" }]}
        rounds={2}
        points={[{ a: 0 }, { a: 12 }]}
        lowWins={false}
        rowLabels={[10, 9]}
        zeroText="plump"
      />,
    );
    expect(html).toContain(">10</th>");
    expect(html).toContain(">plump<");
    expect(html).toContain(">12<");
  });
});
