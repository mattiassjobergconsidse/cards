/** Phase 11b: the shared card material. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Card } from "../cards/Card";
import { BACK_FINISH, backSymbol, ensureCardDefs, FACE_FINISH, rosette } from "./material";
import { ART_PACKS } from "./packs";
import { LOOKS } from "./types";

const ALL_FACES = [
  ...(["S", "H", "D", "C"] as const).flatMap((suit) =>
    Array.from({ length: 13 }, (_, i) => ({ suit, rank: (i + 1) as 1 })),
  ),
  { joker: 1 as const },
];

describe("the card material", () => {
  it("every reference to the shared gradients names a fallback, in every look", () => {
    const urls = (markup: string) => [...markup.matchAll(/url\(#cards-[a-z-]+\)(\s*\S+)?/g)];
    const checks = [FACE_FINISH, BACK_FINISH];
    for (const look of LOOKS) {
      const pack = ART_PACKS[look];
      checks.push(pack.back());
      for (const face of ALL_FACES)
        checks.push(pack.face({ face: face as never, letters: "sv", fourColor: false, uid: "u" }));
    }
    let seen = 0;
    for (const markup of checks)
      for (const m of urls(markup)) {
        seen++;
        // `url(#…) none` or `url(#…) #colour`: flat but correct without the definitions.
        expect(m[1]?.trim(), m[0]).toMatch(/^(none|#[0-9a-f]{6})"?/);
      }
    expect(seen).toBeGreaterThan(100);
  });

  it("outside a browser, a card back draws itself in full", () => {
    expect(ensureCardDefs()).toBe(false);
    expect(backSymbol("classic", () => "")).toBeNull();
    const html = renderToStaticMarkup(<Card face={null} size={60} />);
    expect(html).not.toContain("<use");
    expect(html).toContain("A104 36"); // the engraved rosette
    expect(html).toContain("cards-sheen");
  });

  it("a rosette is n loops turned evenly through half a circle, in one path", () => {
    const r = rosette(125, 175, 100, 30, 4);
    expect(r.match(/<path/g)).toHaveLength(1);
    expect(r.match(/M/g)).toHaveLength(4);
    // Each loop is two arcs tilted by its angle: 0°, 45°, 90°, 135°.
    for (const deg of ["0.00", "45.00", "90.00", "135.00"])
      expect(r).toContain(`A100 30 ${deg} 1 1`);
    // The 90° loop starts at the top of its long axis.
    expect(r).toContain("M125.00,275.00");
    expect(r).not.toContain("transform");
  });
});
