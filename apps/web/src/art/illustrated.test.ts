/** The illustrated draft (Phase 15): every card draws, with no broken numbers. */
import { standardDeck } from "@cards/cardlib";
import { describe, expect, it } from "vitest";
import { illustratedPack } from "./illustrated";

describe("illustrated look (draft)", () => {
  it("draws every face in both languages and colour modes, and the back", () => {
    for (const face of standardDeck({ decks: 1, jokers: 2 }))
      for (const letters of ["sv", "en"] as const)
        for (const fourColor of [false, true]) {
          const svg = illustratedPack.face({ face, letters, fourColor, uid: "t" });
          expect(svg).not.toMatch(/NaN|undefined/);
          expect(svg.length).toBeGreaterThan(200);
        }
    expect(illustratedPack.back()).toContain("KORT");
    expect(illustratedPack.back()).toBe(illustratedPack.back());
  });
});
