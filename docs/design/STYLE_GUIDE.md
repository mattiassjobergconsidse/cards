# STYLE_GUIDE.md — Visual & audio direction (binding for all UI phases)

> ✅ Style board approved by the owner 2026-12-24: **S · Svensk klassisk** is the default look; A, B and C stay as looks the player can pick. Index letters follow the language; four-colour suits are a setting, off by default. Phase 11b (owner request) will make the cards and UI more lifelike behind the same APIs.

Visual reference: `docs/design/style-board.html` (open it in a browser). Live reference: the app's `#/gallery`, which draws every card and table piece in every look.
The owner's reference photos (a 1943 Swedish deck and a modern Swedish deck) are **reference only**: never shipped, traced or committed (`docs/images/` is ignored).

---

## 1. Tone

**"A Swedish card evening at a warm table."** Cards you'd find in grandmother's drawer, a green club felt under a lamp, wood and brass around it. Calm, friendly, a little old-fashioned, and above all **easy to read on a phone**.

Do:
- Keep cards clean and legible first; decoration never competes with the index.
- Use warm materials around the play area: felt, wood, brass, paper.
- Keep motion short and physical (a card slides, lands, lifts).

Don't:
- Copy, trace or closely imitate any published deck's court figures, jokers, backs, stamps or logos (PLAN.md §8). We draw our own figures in the *style* of the classic Swedish pattern.
- Use photo-realism, 3D renders, neon colours, glassmorphism.
- Hide information behind art: counts, scores and whose turn it is always read at a glance.

## 2. Art technique and art packs

- **SVG, generated from data.** Every card is drawn in code from its face (rank, suit or joker) — 52 faces + jokers + back per look, no image files.
- **Art packs** (`apps/web/src/art/`), as in brew: components take data props only and ask the active pack (`useArt()`) for the drawing. A pack implements `face({ face, letters, fourColor, uid })` and `back()` and returns SVG markup in a fixed box. Game and layout code never draws a card itself.
- **Fixed slots:** card viewBox `0 0 250 350` (poker ratio 63 × 88), corner radius 16, the corner index in the left ~80 units and its mirror (rotated 180°) in the right ~80 units, so a held fan always shows the index.
- Ids inside a card (clip paths, text paths) are prefixed with the card's `uid`.
- **Material (Phase 11b, `art/material.tsx`):** every card gets the same finish over its pack's drawing — paper light and shade, print grain, a bevelled edge, a sheen on backs. Packs may use the shared fills `GILT`, `FOLD`, `DEPTH` and `BROCADE_FILL`; every `url(#cards-…)` names a flat fallback (`url(#…) none` or a colour), so a card drawn without the page's definitions still looks right.
- **Cheap to draw:** repeated art (engravings, hatching) is one path, never one transformed shape per line or loop; a back is drawn once per look and reused. Card shadows are box-shadows with the card's corners (`border-radius: 6.4% / 4.57%`), never filters.

## 3. The looks

Chosen under *Inställningar → Utseende*, kept on the device (`cards.look`), applied as `<html data-look>`.

| Look | id | Table | Cards | Back | Joker |
|---|---|---|---|---|---|
| **S · Svensk klassisk (default)** | `classic` | green club felt, walnut | cream face, serif index with the pip below (E Kn D K), classic pips, double-ended half-figures (king: crown, ermine, sceptre; queen: tiara, curls, fan; jack: feathered beret, ruff, halberd), costume colours per suit | blue lattice, cream oval with a crown and KORT | grinning jester with a belled cap and a chequered tunic, vertical JOKER index |
| A · Klassisk klubb | `club` | green club felt, walnut | ivory, jumbo serif index | burgundy lattice, K medallion | jester's cap |
| B · Midnattsblå | `midnight` | deep-blue cloth, black leather, gold | cool white, jumbo sans index (Inter) | navy and gold sunburst | gold star with a crown |
| C · Köksbordet | `kitchen` | moss-green cloth, light oak, mustard | warm cream, rounded index (Nunito) | folk-art flowers on red | folk-art rooster |

A, B and C use **jumbo indices** (about a quarter of the card's width) and keep pips to a narrow middle; their court cards are simple double-ended emblems (crown, coronet, feathered cap) with the letter. The ace of hearts in S carries our own round stamp ("KORT · SVENSK LEK · 2026"), never a maker's.

## 4. Palette (source of truth: `apps/web/src/theme/tokens.css` for the table, the art packs for the cards)

| Token | S / A | B | C | Use |
|---|---|---|---|---|
| `--felt-950` | #082a1e | #0b1d30 | #26381f | panels, darkest cloth |
| `--felt-900` | #0e4532 | #14304d | #3e5838 | the cloth |
| `--felt-700` | #1a6b4b | #21507a | #4f6c45 | lamp-lit centre of the cloth |
| `--rail-700` | #4a2c18 | #2a2733 | #b98a5c | panel edges (the table rail) |
| `--brass-400` | #e2b65c | #f0c060 | #f0b44a | accent, primary buttons, turn outline |
| `--cream-100` / `--cream-300` | #f7f2e6 / #e2d8c2 | same | same | text / secondary text |

Card inks (on each look's face): red, black, and for four-colour suits blue (♦) and green (♣) — see `src/art/standard.ts` and `src/art/classic.ts`.
- Every text pair passes **WCAG AA** in every look; `src/theme/contrast.test.ts` checks the table tokens per look and every card ink on its face.
- C's lamp-lit cloth (`--felt-700`) is a little darker than on the board (#4f6c45 instead of #6a8a5f) so text on it passes AA.

## 5. Cards: anatomy and sizes

- **Index:** rank (E/Kn/D/K in Swedish, A/J/Q/K in English; numbers as numerals) over the suit pip, top left and mirrored bottom right. Two-letter indices (Kn, 10) are condensed to the same width.
- **Suits:** our own four silhouettes (`src/art/suits.ts`), distinct without colour. Spades and hearts never share a silhouette; clubs are three circles and a stem; diamonds a lozenge.
- **Pips:** standard positions for 2–10, those below the middle turned upside down.
- **Sizes (CSS px width):** 44 = smallest (melds on the table, TV thumbnails); 52–64 = the hand and piles on a phone; 96+ = tablet, TV, previews. Indices must stay legible at 44 px (checked in the gallery).
- **States:** `selected` (lifted in the hand, brass glow), `dimmed` (45 % opacity: not playable now), `faceDown` (the back).
- **Spoken names:** "hjärter sju", "klöver knekt", "joker" / "seven of hearts" (`cards/names.ts`); a face-down card is "ett kort, baksidan upp".
- **Four-colour suits:** ♦ blue, ♣ green; a setting, off by default.

## 6. Layout (phone portrait first)

- **Top:** opponents (`OpponentSeat`: connection dot, name, a small fan of backs, card count, score, *utlagd* badge, dealer mark; the player in turn has a brass outline).
- **Middle:** the contract badge ("Omgång 3 av 6 · två stegar om fyra (olika färger)"), the stock and the discard pile side by side (`Pile`, with a stack height that shows roughly how many cards are left), then the table melds grouped by player (`Meld`, cards overlapping by half; a joker shows "= 7♦" under it).
- **Bottom:** the status line ("Du är på tur – dra ett kort") and the hand (`Hand`): an overlapping fan that fits the width (spacing between ¼ and ⅝ of a card), tilted by up to 3° per card, selected cards lifted by about a fifth of their height.
- Tablet and desktop: the same order with more room; the TV mode (Phase 10b) shows the table without any hand.

## 7. Motion

- Short and physical: 150 ms for lifts and reflows in the hand; cards arriving follow a gentle arc with a little turn, overshoot and settle (about 340–420 ms); a new deal comes card by card (45 ms apart).
- *Less motion* (the setting, or the system's) removes slides and arcs: cards appear in place (`html.reduce-motion`).
- No looping or full-screen animation (battery, repaint cost on phones).

## 8. Sound

Synthesised in code (`src/sound/sounds.ts`, Web Audio; no audio files): **deal** (a soft brush), **draw** (a lighter brush), **snap** (a card put down), **shuffle** (a run of tiny clicks), **buy** (two cards swept in and a chime), **goOut** (a three-note flourish). Quiet by default, only after a user gesture, and only while *Ljud* is on.

## 9. Typography (self-hosted through `@fontsource`, OFL)

| Use | Font |
|---|---|
| Titles and headings | Playfair Display 700 |
| Body and UI | Source Sans 3 400/700 |
| Card indices: S and A | Source Serif 4 700 |
| Card indices: B | Inter 800 |
| Card indices: C | Nunito 900 |

## 10. Accessibility checks

- The gallery (`#/gallery`) shows everything in greyscale and with simulated protanopia, deuteranopia and tritanopia (brew's `colorBlind.ts`).
- Tests: suits have four distinct silhouettes; the four-colour inks stay apart (ΔE > 12) under each simulated deficiency in every look; WCAG AA for every text pair in every look; every card has a spoken name.
