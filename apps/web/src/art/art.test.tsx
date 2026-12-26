/**
 * Every look draws all 54 faces and the back, with the index letters of the
 * language, the right number of pips, its own ids, and four-colour suits on
 * request (PLAN.md Phase 8).
 */
import { RANKS, type Rank, type StandardFace, SUITS, type Suit } from "@cards/cardlib";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { Card } from "../cards/Card";
import { setLanguage } from "../i18n";
import { setSetting } from "../settings/settings";
import { ArtProvider } from "./context";
import { ART_PACKS } from "./packs";
import { CLUB, indexOf, suitColor } from "./standard";
import { SUIT_PATHS } from "./suits";
import { DEFAULT_LOOK, LOOKS } from "./types";

const FACES: StandardFace[] = [
  ...SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank }))),
  { joker: 1, color: "red" },
  { joker: 2, color: "black" },
];
const draw = (
  look: (typeof LOOKS)[number],
  face: StandardFace,
  letters: "sv" | "en" = "sv",
  fourColor = false,
) => ART_PACKS[look].face({ face, letters, fourColor, uid: "u1" });

afterEach(() => {
  setLanguage("sv");
  setSetting("fourColor", false);
});

describe("art packs", () => {
  it("S is the default look and every look has a pack", () => {
    expect(DEFAULT_LOOK).toBe("illustrated");
    expect(Object.keys(ART_PACKS).sort()).toEqual([...LOOKS].sort());
  });

  for (const look of LOOKS)
    it(`${look}: draws every face and the back as SVG markup`, () => {
      for (const face of FACES) {
        const svg = draw(look, face);
        expect(svg).toContain("<rect");
        expect(svg).not.toContain("undefined");
        expect(svg).not.toContain("NaN");
      }
      expect(ART_PACKS[look].back()).toContain("<rect");
    });

  it("index letters follow the language", () => {
    expect([1, 11, 12, 13].map((r) => indexOf(r as Rank, "sv"))).toEqual(["E", "Kn", "D", "K"]);
    expect([1, 11, 12, 13].map((r) => indexOf(r as Rank, "en"))).toEqual(["A", "J", "Q", "K"]);
    expect(indexOf(7, "en")).toBe("7");
    for (const look of LOOKS) {
      expect(draw(look, { suit: "S", rank: 11 }, "sv")).toContain(">Kn<");
      expect(draw(look, { suit: "S", rank: 11 }, "en")).toContain(">J<");
    }
  });

  it("number cards show one pip per point, plus the two corner pips", () => {
    const pips = (svg: string, suit: Suit) =>
      svg.split(suit === "C" ? 'r="20"/><circle cx="-23"' : SUIT_PATHS[suit]).length - 1;
    for (const look of LOOKS)
      for (const suit of SUITS)
        for (let rank = 2; rank <= 10; rank++)
          expect(
            pips(draw(look, { suit, rank: rank as Rank }), suit),
            `${look} ${suit}${rank}`,
          ).toBe(rank + 2);
  });

  it("four-colour suits turn diamonds blue and clubs green; hearts and spades stay", () => {
    expect(suitColor(CLUB, "D", true)).toBe(CLUB.blue);
    expect(suitColor(CLUB, "C", true)).toBe(CLUB.green);
    expect(suitColor(CLUB, "D", false)).toBe(CLUB.red);
    expect(suitColor(CLUB, "C", false)).toBe(CLUB.black);
    expect(suitColor(CLUB, "H", true)).toBe(CLUB.red);
    expect(suitColor(CLUB, "S", true)).toBe(CLUB.black);
    for (const look of LOOKS)
      expect(draw(look, { suit: "D", rank: 5 }, "sv", true)).not.toBe(
        draw(look, { suit: "D", rank: 5 }),
      );
  });

  it("ids inside a card use its own uid (court clip paths, the ace's stamp)", () => {
    expect(draw("classic", { suit: "H", rank: 13 })).toContain('id="u1-clip"');
    expect(draw("classic", { suit: "H", rank: 1 })).toContain('id="u1-arc"');
  });
});

describe("<Card>", () => {
  it("speaks the card's name in the current language", () => {
    const html = (face: StandardFace | null) => renderToStaticMarkup(<Card face={face} />);
    expect(html({ suit: "H", rank: 7 })).toContain('aria-label="hjärter sju"');
    expect(html({ suit: "C", rank: 11 })).toContain('aria-label="klöver knekt"');
    expect(html({ joker: 1, color: "red" })).toContain('aria-label="joker"');
    expect(html(null)).toContain('aria-label="ett kort, baksidan upp"');
    setLanguage("en");
    expect(html({ suit: "H", rank: 7 })).toContain('aria-label="seven of hearts"');
    expect(html({ suit: "S", rank: 1 })).toContain('aria-label="ace of spades"');
  });

  it("is sized from its width, and marks selected and dimmed cards", () => {
    const html = renderToStaticMarkup(
      <Card face={{ suit: "S", rank: 2 }} size={44} selected dimmed />,
    );
    expect(html).toContain('width="44"');
    expect(html).toContain('height="62"');
    expect(html).toContain("card-selected");
    expect(html).toContain("card-dimmed");
  });

  it("draws with the provided look and the four-colour setting", () => {
    const html = (look: (typeof LOOKS)[number]) =>
      renderToStaticMarkup(
        <ArtProvider pack={ART_PACKS[look]}>
          <Card face={{ suit: "C", rank: 3 }} />
        </ArtProvider>,
      );
    expect(html("midnight")).toContain("Inter");
    expect(html("classic")).not.toContain("Inter");
    const plain = html("club");
    setSetting("fourColor", true);
    expect(html("club")).not.toBe(plain);
    expect(html("club")).toContain(CLUB.green);
  });
});
