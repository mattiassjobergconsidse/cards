/**
 * WCAG AA contrast for every text colour pair, in every look (PLAN.md Phase 8
 * acceptance; ported from brew): 4.5:1 for normal text, 3:1 for large text
 * (≥ 24 px, or ≥ 18.7 px bold). Table colours are read from tokens.css (per
 * look), card colours from the art packs, so a change re-runs the check.
 */
import { describe, expect, it } from "vitest";
import { CLUB, KITCHEN, MIDNIGHT } from "../art/standard";
import css from "./tokens.css?raw";

const LOOK_BLOCKS: Record<string, string> = {
  "classic / club": css.slice(0, css.indexOf("[data-look")),
  midnight: css.slice(css.indexOf('[data-look="midnight"]'), css.indexOf('[data-look="kitchen"]')),
  kitchen: css.slice(css.indexOf('[data-look="kitchen"]')),
};

const token = (block: string, name: string): string => {
  const m =
    block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`)) ??
    css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m?.[1]) throw new Error(`no token --${name}`);
  return m[1];
};

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** [text, background, large?, where] */
const TABLE_PAIRS: [string, string, boolean, string][] = [
  ["cream-100", "felt-900", false, "text on the felt"],
  ["cream-100", "felt-700", false, "text under the lamp (the felt's lightest part)"],
  ["cream-300", "felt-950", false, "secondary text in panels"],
  ["cream-300", "felt-900", false, "subtitle and notes on the felt"],
  ["felt-950", "brass-400", false, "primary buttons, laid-down badge"],
  ["brass-400", "felt-950", false, "secondary buttons and links in panels"],
  ["brass-400", "felt-700", true, "the title (60 px) under the lamp"],
  ["brass-300", "felt-950", false, "the leader's total, warnings"],
  ["card-ink", "card-face", false, "inputs and joker tags"],
];

describe("WCAG AA contrast", () => {
  for (const [look, block] of Object.entries(LOOK_BLOCKS))
    for (const [fg, bg, large, where] of TABLE_PAIRS)
      it(`${look}: ${where} (--${fg} on --${bg})`, () => {
        expect(contrast(token(block, fg), token(block, bg))).toBeGreaterThanOrEqual(
          large ? 3 : 4.5,
        );
      });

  for (const s of [CLUB, MIDNIGHT, KITCHEN])
    it(`${s.id}: card indices on the card face, also in four colours`, () => {
      for (const ink of [s.red, s.black, s.blue, s.green])
        expect(contrast(ink, s.face), ink).toBeGreaterThanOrEqual(4.5);
    });

  it("classic: card indices on the cream face", () => {
    for (const ink of ["#d4202a", "#1c1b1b", "#1f63b8", "#1d7a43"])
      expect(contrast(ink, "#fbf1dc"), ink).toBeGreaterThanOrEqual(4.5);
  });

  it("computes the known reference values", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });
});
