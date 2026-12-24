/**
 * Suits stay apart without colour (PLAN.md Phase 8 acceptance): each suit
 * has its own silhouette, and in four-colour mode the four colours stay
 * distinguishable for the common colour-vision deficiencies.
 */
import { describe, expect, it } from "vitest";
import { CLUB, KITCHEN, MIDNIGHT } from "../art/standard";
import { suitSvg } from "../art/suits";
import {
  CVD_MATRICES,
  type Deficiency,
  deltaE,
  feColorMatrix,
  hexToRgb,
  simulate,
} from "./colorBlind";

describe("colour-blind safety", () => {
  it("every suit has its own shape", () => {
    const shapes = (["S", "H", "D", "C"] as const).map((s) => suitSvg(s, "#000"));
    expect(new Set(shapes).size).toBe(4);
  });

  for (const d of Object.keys(CVD_MATRICES) as Deficiency[])
    it(`${d}: four-colour suits stay apart in every look`, () => {
      for (const s of [CLUB, MIDNIGHT, KITCHEN]) {
        const colours = [s.red, s.black, s.blue, s.green];
        for (const a of colours)
          for (const b of colours)
            if (a < b)
              expect(deltaE(simulate(a, d), simulate(b, d)), `${s.id} ${a}/${b}`).toBeGreaterThan(
                12,
              );
      }
    });

  it("simulation sanity: grey stays grey, the filter string has 20 numbers", () => {
    const grey = simulate("#808080", "deuteranopia");
    expect(deltaE(grey, hexToRgb("#808080"))).toBeLessThan(1);
    expect(feColorMatrix("tritanopia").trim().split(/\s+/)).toHaveLength(20);
  });
});
