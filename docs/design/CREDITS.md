# Credits

Everything the app shows or plays is either made for this project or used under an open licence. Nothing is copied from a commercial deck: no scans, traced figures, backs, jokers, stamps or logos.

## Art

- **All cards** (52 faces, jokers and backs in five looks), suit shapes, court figures, the jester, card backs and table pieces are original SVG made for this project, generated from card data in `apps/web/src/art/`. They follow the approved style boards (`docs/design/style-board.html`; the illustrated look `docs/design/style-board-illustrated.html`).
- The default look (*Svensk klassisk*) is drawn **in the style of** the classic Swedish pattern, from the owner's reference photos; no figure is traced from them, and the photos are not part of the project.
- **Textures** (felt, wood) are CSS gradients. There are no image files apart from the app icons, which are rendered from `apps/web/public/icons/icon.svg`.

## Fonts

All are self-hosted through `@fontsource` and licensed under the **SIL Open Font License 1.1**.

| Font | Designer |
|---|---|
| Playfair Display | Claus Eggers Sørensen |
| Source Sans 3 | Paul D. Hunt (Adobe) |
| Source Serif 4 | Frank Grießhammer (Adobe) |
| Inter | Rasmus Andersson |
| Nunito | Vernon Adams, Jacques Le Bailly, Manvel Shmavonyan |

## Sounds

- **All sounds are synthesized in code** with the Web Audio API (`apps/web/src/sound/sounds.ts`): oscillators and filtered noise. There are no recorded or downloaded audio files, so there's nothing to license.
- If recorded sounds are added later, they must be **CC0** (or similarly free). List each one here with its source URL, author and licence.

## Libraries

Runtime and build dependencies are listed with exact versions in the `package.json` files. Their licences come with their packages in `node_modules`.
