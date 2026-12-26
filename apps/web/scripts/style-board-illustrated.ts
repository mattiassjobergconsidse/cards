/**
 * Renders docs/design/style-board-illustrated.html from the real art packs
 * (PLAN.md Phase 15): the default look S next to the illustrated draft, so
 * the owner sees exactly what the app would draw before it is added.
 * Run: pnpm --filter @cards/web exec tsx scripts/style-board-illustrated.ts
 */
import { writeFileSync } from "node:fs";
import type { StandardFace } from "@cards/cardlib";
import { classicPack } from "../src/art/classic";
import { illustratedPack } from "../src/art/illustrated";
import { CARD_DEFS, FACE_FINISH } from "../src/art/material";

type Pack = { face: typeof classicPack.face; back: () => string };

let n = 0;
const card = (pack: Pack, face: StandardFace | null, width = 150) => {
  n += 1;
  const markup =
    face === null
      ? pack.back()
      : pack.face({ face, letters: "sv", fourColor: false, uid: `b${n}` }) + FACE_FINISH;
  return `<svg viewBox="0 0 250 350" width="${width}" height="${Math.round((width * 350) / 250)}" class="card">${markup}</svg>`;
};

const f = (rank: number, suit: "S" | "H" | "D" | "C") => ({ rank, suit }) as StandardFace;
const COURTS = [f(13, "H"), f(12, "S"), f(11, "D"), f(13, "C"), f(12, "H"), f(11, "S")];
const OTHERS = [f(1, "S"), f(1, "H"), f(7, "D"), f(10, "C"), f(3, "H")];

const row = (pack: Pack, faces: StandardFace[], width?: number) =>
  `<div class="row">${faces.map((x) => card(pack, x, width)).join("")}</div>`;

const html = `<!DOCTYPE html>
<html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kort – illustrerad svensk klassisk (fas 15, utkast)</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#16513a radial-gradient(ellipse at 50% 30%,#1f6b4c,#123f2d);color:#f3eee3;font:17px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:28px 18px 70px}
h1{font:700 40px Georgia,serif;margin:0 0 6px;color:#e9c46a}
h2{font:700 26px Georgia,serif;margin:36px 0 10px}
p{max-width:860px;color:#e3dcc9}
.row{display:flex;flex-wrap:wrap;gap:16px;margin:10px 0}
.card{border-radius:10px;box-shadow:0 6px 16px #0008}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:24px}
@media (max-width:820px){.pair{grid-template-columns:1fr}}
.ask{background:#0e2e21;border:2px solid #e9c46a;border-radius:14px;padding:14px 20px;max-width:900px}
</style></head><body>
<svg width="0" height="0" style="position:absolute"><defs>${CARD_DEFS}</defs></svg>
<div class="wrap">
<h1>Illustrerad svensk klassisk – utkast</h1>
<p>Fas 15, punkt 1. Samma kortlek som stilen S (svensk klassisk) men rikare tecknad: varmt, lite slitet papper,
pips med graverad glans, och klädda kort i skuggade renässanskläder inom en förgylld ram – kungen med krona, kedja och
spira, damen med en ros, knekten med fjäderhatt och hillebard. Allt är egen SVG; inget är kalkerat från en riktig kortlek.</p>
<div class="ask"><b>Att godkänna:</b> stämmer stilen? Säg vad som ska ändras (färger, ansikten, ram, papperston, baksida)
– när du har godkänt ritar jag hela leken och lägger till den som en femte stil i inställningarna.</div>

<h2>Klädda kort – illustrerad</h2>
${row(illustratedPack, COURTS, 170)}
<h2>Klädda kort – nuvarande stil S, för jämförelse</h2>
${row(classicPack, COURTS, 170)}
<h2>Ess, valörkort och baksida</h2>
<div class="pair"><div><p><b>Illustrerad</b></p>${row(illustratedPack, OTHERS, 120)}<div class="row">${card(illustratedPack, null, 120)}</div></div>
<div><p><b>Nuvarande S</b></p>${row(classicPack, OTHERS, 120)}<div class="row">${card(classicPack, null, 120)}</div></div></div>
<h2>Stor</h2>
<div class="row">${card(illustratedPack, f(13, "H"), 360)}${card(illustratedPack, f(12, "S"), 360)}</div>
<h2>Liten storlek (som i handen på en telefon)</h2>
${row(illustratedPack, [f(13, "H"), f(12, "D"), f(11, "C"), f(1, "S"), f(9, "H")], 60)}
</div></body></html>`;

writeFileSync(new URL("../../../docs/design/style-board-illustrated.html", import.meta.url), html);
console.log("wrote docs/design/style-board-illustrated.html");
