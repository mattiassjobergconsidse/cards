/**
 * Look *Svensk klassisk, illustrerad* (PLAN.md Phase 15, a draft for the
 * owner's approval on a style board first): the classic Swedish look drawn
 * richer — warm, slightly worn paper, engraved-looking pips with a sheen, and
 * court figures in shaded Renaissance dress inside a gilt frame: the king with
 * crown, chain and sceptre, the queen with a rose, the knave with a feathered
 * cap and halberd. Pure SVG from our own shapes; nothing is traced from a real
 * deck (PLAN.md §8). Approved by the owner on its style board 2026-12-26.
 */
import { isJoker, type Rank, type Suit } from "@cards/cardlib";
import { COSTUMES, jester } from "./classic";
import { rosette } from "./material";
import { indexOf, suitColor } from "./standard";
import { pipLayout, SUIT_PATHS, suitSvg } from "./suits";
import type { ArtPack, FaceArt } from "./types";

const PAPER = "#f3e3bf";
const PAPER_EDGE = "#c9b07c";
const SEPIA = "#5b3b1c";
const INK = "#2b1d12";
const STYLE = {
  face: PAPER,
  red: "#a8232b",
  black: "#1d1712",
  blue: "#1f4f94",
  green: "#25633b",
  idxFont: "'Source Serif 4', Georgia, serif",
  display: "'Playfair Display', Georgia, serif",
};

// ── Colour helpers ────────────────────────────────────────────────────────────

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x
    .map((v, i) =>
      Math.round(v + ((y[i] as number) - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
const light = (c: string, t: number) => mix(c, "#fff8e8", t);
const dark = (c: string, t: number) => mix(c, "#1a0f06", t);
/** Colours "worn" toward the paper: the old-deck warmth. */
const worn = (c: string) => mix(c, "#d9b98a", 0.18);

/** A vertical light-to-shadow gradient for a colour. */
const shade = (id: string, c: string, x2 = 0.25) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="1">
    <stop offset="0" stop-color="${light(c, 0.32)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${dark(c, 0.45)}"/></linearGradient>`;

// ── Paper, frame and pips ─────────────────────────────────────────────────────

function paper(uid: string): string {
  return `<radialGradient id="${uid}-paper" cx="45%" cy="40%" r="75%">
      <stop offset="0" stop-color="${light(PAPER, 0.35)}"/><stop offset=".7" stop-color="${PAPER}"/><stop offset="1" stop-color="${mix(PAPER, "#b8955a", 0.55)}"/></radialGradient>
    <rect x="2" y="2" width="246" height="346" rx="16" fill="url(#${uid}-paper) ${PAPER}" stroke="${PAPER_EDGE}" stroke-width="3"/>
    <rect x="9" y="9" width="232" height="332" rx="11" fill="none" stroke="${SEPIA}" stroke-opacity=".28" stroke-width="1"/>`;
}

/** A pip with an engraved sheen: gradient fill, fine outline, a highlight. */
function pip(uid: string, suit: Suit, col: string): string {
  const id = `${uid}-pip`;
  return suit === "C"
    ? `<g stroke="${dark(col, 0.5)}" stroke-width="2.5">${suitSvg(suit, `url(#${id}) ${col}`)}</g>
       <circle cx="-30" cy="0" r="6" fill="#fff" opacity=".22"/><circle cx="-7" cy="-36" r="6" fill="#fff" opacity=".22"/>`
    : `<path d="${SUIT_PATHS[suit]}" fill="url(#${id}) ${col}" stroke="${dark(col, 0.5)}" stroke-width="2.5"/>
       <path d="M-30,-20 C-26,-34 -14,-40 -6,-36" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>`;
}
const pipGradient = (uid: string, col: string) =>
  `<radialGradient id="${uid}-pip" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="${light(col, 0.3)}"/><stop offset=".55" stop-color="${col}"/><stop offset="1" stop-color="${dark(col, 0.4)}"/></radialGradient>`;

const PIPS = pipLayout([84, 125, 166], 66, 284);

// ── Court figures ─────────────────────────────────────────────────────────────

const SKIN = "#f0cfa8";
const HAIR_LINE = "#3a2414";

function defsFor(uid: string, suit: Suit): string {
  const c = COSTUMES[suit];
  return `${shade(`${uid}-robe`, worn(c.robe))}${shade(`${uid}-sash`, worn(c.sash), 1)}${shade(`${uid}-velvet`, worn(c.velvet))}
    <linearGradient id="${uid}-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbeaa8"/><stop offset=".4" stop-color="#d9a838"/><stop offset=".75" stop-color="#9c6d1a"/><stop offset="1" stop-color="#e9c260"/></linearGradient>
    <radialGradient id="${uid}-skin" cx="42%" cy="35%" r="70%"><stop offset="0" stop-color="#fbe4c8"/><stop offset=".7" stop-color="${SKIN}"/><stop offset="1" stop-color="#d3a27a"/></radialGradient>
    <linearGradient id="${uid}-ermine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf6"/><stop offset="1" stop-color="#e3dccb"/></linearGradient>
    <linearGradient id="${uid}-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef2f4"/><stop offset=".5" stop-color="#a9b3ba"/><stop offset="1" stop-color="#5d666d"/></linearGradient>
    <pattern id="${uid}-diaper" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M9,2 L16,9 L9,16 L2,9Z" fill="none" stroke="${SEPIA}" stroke-opacity=".14" stroke-width=".8"/><circle cx="9" cy="9" r="1.2" fill="${SEPIA}" fill-opacity=".18"/></pattern>`;
}

const g = (uid: string, name: string, fallback: string) => `url(#${uid}-${name}) ${fallback}`;

function head(uid: string, rank: Rank, hair: string): string {
  const skin = g(uid, "skin", SKIN);
  const strands = (pts: string[]) =>
    pts
      .map(
        (d) =>
          `<path d="${d}" fill="none" stroke="${HAIR_LINE}" stroke-opacity=".55" stroke-width="1"/>`,
      )
      .join("");
  const hairBack =
    rank === 12
      ? `<path d="M98,70 C92,96 96,124 108,136 L142,136 C154,124 158,96 152,70 C146,52 104,52 98,70Z" fill="${hair}" stroke="${HAIR_LINE}" stroke-width="1.2"/>
         ${strands(["M102,80 C100,100 104,120 112,132", "M148,80 C150,100 146,120 138,132", "M106,74 C104,96 108,116 116,130"])}`
      : `<path d="M101,70 C97,92 100,110 106,118 L144,118 C150,110 153,92 149,70 C144,54 106,54 101,70Z" fill="${hair}" stroke="${HAIR_LINE}" stroke-width="1.2"/>
         ${strands(["M104,80 C102,96 104,108 108,116", "M146,80 C148,96 146,108 142,116"])}`;
  const beard =
    rank === 13
      ? `<path d="M107,92 C104,120 116,134 125,138 C134,134 146,120 143,92 C138,104 132,108 125,108 C118,108 112,104 107,92Z" fill="${hair}" stroke="${HAIR_LINE}" stroke-width="1.2"/>
         ${strands(["M113,104 C114,118 119,128 123,134", "M125,110 L125,136", "M137,104 C136,118 131,128 127,134", "M118,106 C118,116 121,124 124,130"])}
         <path d="M113,98 C118,94 123,96 125,99 C127,96 132,94 137,98 C132,101 128,101 125,100 C122,101 118,101 113,98Z" fill="${dark(hair, 0.2)}"/>`
      : rank === 11
        ? `<path d="M116,99 C120,97 123,98 125,99 C127,98 130,97 134,99" fill="none" stroke="${hair}" stroke-width="2.4" stroke-linecap="round"/>`
        : "";
  const lips =
    rank === 12
      ? `<path d="M118,101 C121,99 124,100 125,101 C126,100 129,99 132,101 C129,105 121,105 118,101Z" fill="#b73a3a"/>`
      : `<path d="M119,102 C122,104 128,104 131,102" stroke="#8a3a2e" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
  const eye = (x: number) =>
    `<path d="M${x - 6},82 C${x - 3},78 ${x + 3},78 ${x + 6},82 C${x + 3},84.5 ${x - 3},84.5 ${x - 6},82Z" fill="#fffaf0" stroke="${INK}" stroke-width=".9"/>
     <circle cx="${x}" cy="81.8" r="2.3" fill="#4a6a7a"/><circle cx="${x}" cy="81.8" r="1.1" fill="${INK}"/><circle cx="${x + 0.8}" cy="81" r=".6" fill="#fff"/>
     <path d="M${x - 6.5},81 C${x - 3},77 ${x + 3},77 ${x + 6.5},81" fill="none" stroke="${INK}" stroke-width="1.1"/>`;
  return `${hairBack}
    <rect x="115" y="104" width="20" height="18" fill="${skin}"/>
    <path d="M104,78 C104,58 146,58 146,78 C146,98 138,112 125,112 C112,112 104,98 104,78Z" fill="${skin}" stroke="#9a6a48" stroke-width="1.3"/>
    <path d="M140,72 C146,84 144,100 134,108 C140,96 142,86 140,72Z" fill="#a8704a" opacity=".22"/>
    ${eye(116)}${eye(134)}
    <path d="M109,74 C113,71 119,71 122,73 M128,73 C131,71 137,71 141,74" fill="none" stroke="${dark(hair, 0.3)}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M123,84 C122,89 121,92 122,94 C124,95.5 127,95.5 129,94" fill="none" stroke="#9a6a48" stroke-opacity=".55" stroke-width="1" stroke-linecap="round"/>
    <path d="M127,84 C128,88 129,91 130,93" fill="none" stroke="#a8704a" stroke-opacity=".3" stroke-width="2"/>
    <ellipse cx="112" cy="94" rx="5" ry="3.2" fill="#e08c7c" opacity=".35"/><ellipse cx="138" cy="94" rx="5" ry="3.2" fill="#e08c7c" opacity=".35"/>
    ${lips}${beard}
    <path d="M104,74 C104,58 116,54 125,55 C134,54 146,58 146,74 C140,64 130,62 125,63 C118,62 110,64 104,74Z" fill="${hair}" stroke="${HAIR_LINE}" stroke-width="1"/>
    ${strands(["M110,66 C116,61 122,60 126,61", "M140,66 C134,61 128,60 124,61"])}`;
}

function crown(uid: string, jewel: string): string {
  const gold = g(uid, "gold", "#d9a838");
  return `<path d="M100,64 L98,34 L111,48 L118,26 L125,44 L132,26 L139,48 L152,34 L150,64Z" fill="${gold}" stroke="#6b4a12" stroke-width="1.4"/>
    <path d="M104,62 C108,46 142,46 146,62Z" fill="${g(uid, "velvet", "#8a2a2a")}" opacity=".85"/>
    <rect x="97" y="58" width="56" height="11" rx="3" fill="${gold}" stroke="#6b4a12" stroke-width="1.4"/>
    ${[108, 125, 142].map((x, i) => `<ellipse cx="${x}" cy="63.5" rx="${i === 1 ? 4.5 : 3.4}" ry="3.6" fill="${i === 1 ? jewel : "#2f6aa8"}" stroke="#4a3010" stroke-width=".8"/><circle cx="${x - 1}" cy="62.3" r="1.1" fill="#fff" opacity=".7"/>`).join("")}
    ${[98, 118, 132, 152].map((x) => `<circle cx="${x}" cy="${x === 118 || x === 132 ? 25 : 33}" r="3.2" fill="${gold}" stroke="#6b4a12" stroke-width=".9"/>`).join("")}`;
}

function queenCrown(uid: string): string {
  const gold = g(uid, "gold", "#d9a838");
  return `<path d="M104,62 L106,46 L113,54 L119,40 L125,52 L131,40 L137,54 L144,46 L146,62Z" fill="${gold}" stroke="#6b4a12" stroke-width="1.2"/>
    <rect x="102" y="58" width="46" height="7" rx="3" fill="${gold}" stroke="#6b4a12" stroke-width="1.1"/>
    ${[110, 125, 140].map((x) => `<circle cx="${x}" cy="61.5" r="2" fill="#fffaf0" stroke="#8a7a60" stroke-width=".5"/>`).join("")}
    <circle cx="125" cy="50" r="3" fill="#b8282f"/><circle cx="124" cy="49" r=".9" fill="#fff" opacity=".8"/>`;
}

function cap(uid: string, c: { sash: string }): string {
  return `<path d="M94,68 C90,48 124,38 156,50 C162,58 158,66 150,68 C130,60 112,62 94,68Z" fill="${g(uid, "velvet", "#2a4a8a")}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M96,66 C116,58 138,58 152,64" fill="none" stroke="${g(uid, "gold", "#d9a838")}" stroke-width="3"/>
    <path d="M148,54 C160,26 190,20 204,30 C190,30 176,38 162,52 C176,40 190,38 198,42 C184,44 170,50 156,60Z" fill="${worn(c.sash)}" stroke="${INK}" stroke-width="1"/>
    ${[0, 1, 2, 3, 4].map((i) => `<path d="M${156 + i * 8},${52 - i * 5} l${6 + i},-4" stroke="${INK}" stroke-opacity=".4" stroke-width=".8"/>`).join("")}
    <circle cx="150" cy="58" r="4.5" fill="${g(uid, "gold", "#d9a838")}" stroke="#6b4a12"/>`;
}

const fingers = (x: number, y: number, flip = 1) =>
  `<path d="M${x - 9},${y} C${x - 9},${y - 9} ${x + 9},${y - 9} ${x + 9},${y} C${x + 9},${y + 7} ${x - 9},${y + 7} ${x - 9},${y}Z" fill="#f0cfa8" stroke="#9a6a48" stroke-width="1.1"/>
   ${[-5, -1.5, 2, 5.5].map((d) => `<path d="M${x + d * flip},${y - 5} l0,7" stroke="#9a6a48" stroke-opacity=".6" stroke-width=".8"/>`).join("")}`;

function sceptre(uid: string): string {
  const gold = g(uid, "gold", "#d9a838");
  return `<path d="M170,178 L186,72" stroke="#6b4a12" stroke-width="8" stroke-linecap="round"/><path d="M170,178 L186,72" stroke="${gold}" stroke-width="5" stroke-linecap="round"/>
    ${[100, 120, 140].map((y) => `<ellipse cx="${186 - (y - 72) * 0.15}" cy="${y}" rx="5.5" ry="2.2" fill="${gold}" stroke="#6b4a12" stroke-width=".8"/>`).join("")}
    <circle cx="187" cy="64" r="10" fill="${gold}" stroke="#6b4a12" stroke-width="1.4"/><path d="M178,64 h18 M187,55 v18" stroke="#6b4a12" stroke-width="1"/>
    <path d="M187,54 v-12 M181,47 h12" stroke="#6b4a12" stroke-width="3" stroke-linecap="round"/><path d="M187,54 v-12 M181,47 h12" stroke="${gold}" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="183" cy="60" r="2.5" fill="#fff" opacity=".55"/>
    ${fingers(176, 146)}`;
}

function rose(): string {
  const petals = [0, 72, 144, 216, 288]
    .map(
      (a) =>
        `<ellipse cx="0" cy="-8" rx="7" ry="10" fill="#b8282f" stroke="#6a1218" stroke-width=".8" transform="rotate(${a})"/>`,
    )
    .join("");
  return `<path d="M150,160 C152,130 158,110 168,92" fill="none" stroke="#2f5a2a" stroke-width="3"/>
    <path d="M156,128 C146,120 140,124 138,130 C146,132 152,132 156,128Z" fill="#3f7a36" stroke="#1f3a1a" stroke-width=".8"/>
    <path d="M162,110 C172,104 178,108 178,114 C170,114 166,114 162,110Z" fill="#3f7a36" stroke="#1f3a1a" stroke-width=".8"/>
    <g transform="translate(170,86)">${petals}<circle r="6" fill="#d8434a"/><path d="M-3,-1 C-1,-5 3,-5 4,-1" fill="none" stroke="#6a1218" stroke-width="1"/></g>
    ${fingers(152, 152)}`;
}

function halberd(uid: string): string {
  const steel = g(uid, "steel", "#a9b3ba");
  return `<path d="M178,180 L192,28" stroke="#4a2c14" stroke-width="6" stroke-linecap="round"/><path d="M178,180 L192,28" stroke="#8a5a2e" stroke-width="3" stroke-linecap="round"/>
    <path d="M191,48 C210,40 222,56 218,74 C210,64 200,62 189,64Z" fill="${steel}" stroke="#3a4248" stroke-width="1.3"/>
    <path d="M190,50 C180,46 172,52 172,60 C178,56 184,56 189,58Z" fill="${steel}" stroke="#3a4248" stroke-width="1.1"/>
    <path d="M192,28 L195,6 L187,28Z" fill="${steel}" stroke="#3a4248" stroke-width="1.1"/>
    <path d="M198,52 C206,52 212,58 213,66" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.4"/>
    ${fingers(182, 140)}`;
}

/** One half of a court card (the top; the bottom is the same, turned). */
function courtHalf(uid: string, rank: Rank, suit: Suit, col: string): string {
  const c = COSTUMES[suit];
  const hair = worn(c.hair[rank === 13 ? 0 : rank === 12 ? 1 : 2]);
  const robe = g(uid, "robe", c.robe);
  const sash = g(uid, "sash", c.sash);
  const ermine = g(uid, "ermine", "#fffdf6");
  const gold = g(uid, "gold", "#d9a838");
  const shoulders = `<path d="M40,178 C46,146 80,124 108,120 L142,120 C170,124 204,146 210,178Z" fill="${robe}" stroke="${INK}" stroke-width="1.5"/>
    <path d="M70,150 C80,140 92,136 100,138 M180,150 C170,140 158,136 150,138 M60,170 C68,160 76,156 84,156 M190,170 C182,160 174,156 166,156" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="2"/>
    <path d="M40,178 C46,146 80,124 108,120 L112,178Z" fill="#000" opacity=".1"/>`;
  const trim =
    rank === 11
      ? `<path d="M96,122 C104,134 146,134 154,122 L158,178 L92,178Z" fill="${sash}" stroke="${INK}" stroke-width="1.2"/>
         ${[100, 112, 124, 136, 148].map((x) => `<path d="M${x},134 l4,40" stroke="${INK}" stroke-opacity=".35" stroke-width="2.5"/><path d="M${x + 2},136 l3,34" stroke="${light(c.robe, 0.5)}" stroke-width="2"/>`).join("")}
         <path d="M102,118 C110,128 140,128 148,118 C144,112 106,112 102,118Z" fill="${ermine}" stroke="${INK}" stroke-width="1"/>
         <path d="M106,119 l6,-4 l6,4 l6,-4 l6,4 l6,-4 l6,4" fill="none" stroke="${INK}" stroke-width=".9"/>`
      : `<path d="M82,128 C100,148 150,148 168,128 L178,140 C154,164 96,164 72,140Z" fill="${ermine}" stroke="${INK}" stroke-width="1.2"/>
         ${[
           [90, 144],
           [106, 150],
           [125, 152],
           [144, 150],
           [160, 144],
         ]
           .map(
             ([x, y]) =>
               `<path d="M${x},${y} l0,6 M${(x ?? 0) - 2.5},${(y ?? 0) + 1.5} l5,0" stroke="${INK}" stroke-width="1.6"/>`,
           )
           .join("")}
         ${
           rank === 13
             ? `<path d="M92,158 C104,172 146,172 158,158" fill="none" stroke="#6b4a12" stroke-width="5"/><path d="M92,158 C104,172 146,172 158,158" fill="none" stroke="${gold}" stroke-width="3" stroke-dasharray="5 2"/>
                <circle cx="125" cy="170" r="6" fill="${gold}" stroke="#6b4a12"/>`
             : `${[100, 108, 116, 125, 134, 142, 150].map((x, i) => `<circle cx="${x}" cy="${160 + Math.sin((i / 6) * Math.PI) * 6}" r="2.6" fill="#fffaf0" stroke="#9a8a70" stroke-width=".6"/>`).join("")}`
         }`;
  const sashBand = `<path d="M40,170 L210,134 L210,150 L40,186Z" fill="${sash}" stroke="${INK}" stroke-width="1.2" opacity=".95"/>
    <path d="M40,176 L210,140" stroke="${light(c.sash, 0.5)}" stroke-width="1.2" stroke-opacity=".7"/>`;
  const emblem = `<g transform="translate(70,150) scale(.14)" stroke="${INK}" stroke-width="5">${suitSvg(suit, col)}</g>`;
  const hat = rank === 13 ? crown(uid, "#b8282f") : rank === 12 ? queenCrown(uid) : cap(uid, c);
  const prop = rank === 13 ? sceptre(uid) : rank === 12 ? rose() : halberd(uid);
  return `<g transform="translate(125,175) scale(.92) translate(-125,-178)">
    ${shoulders}${rank === 11 ? "" : sashBand}${trim}${emblem}${head(uid, rank, hair)}${hat}${prop}</g>`;
}

function courtFace(uid: string, rank: Rank, suit: Suit, col: string): string {
  const half = courtHalf(uid, rank, suit, col);
  return `${defsFor(uid, suit)}
    <clipPath id="${uid}-panel"><rect x="48" y="16" width="154" height="318" rx="6"/></clipPath>
    <rect x="48" y="16" width="154" height="318" rx="6" fill="${light(worn(COSTUMES[suit].velvet), 0.78)}"/>
    <rect x="48" y="16" width="154" height="318" rx="6" fill="url(#${uid}-diaper) none"/>
    <g clip-path="url(#${uid}-panel)">${half}<g transform="rotate(180 125 175)">${half}</g></g>
    <path d="M48,175 L202,175" stroke="${SEPIA}" stroke-opacity=".5" stroke-width="1"/>
    <rect x="48" y="16" width="154" height="318" rx="6" fill="none" stroke="#6b4a12" stroke-width="4"/>
    <rect x="48" y="16" width="154" height="318" rx="6" fill="none" stroke="url(#${uid}-gold) #d9a838" stroke-width="2.4"/>
    <rect x="53" y="21" width="144" height="308" rx="4" fill="none" stroke="#6b4a12" stroke-opacity=".5" stroke-width=".8"/>`;
}

// ── Aces and the back ─────────────────────────────────────────────────────────

function wreath(): string {
  const leaf = (a: number, side: 1 | -1) =>
    `<ellipse cx="0" cy="-74" rx="5" ry="11" fill="#5a7a3a" stroke="#2f4a1e" stroke-width=".8" transform="rotate(${a * side}) rotate(${side * 24} 0 -74)"/>`;
  const leaves = [-150, -130, -110, -90, -70, -50, -30]
    .flatMap((a) => [leaf(a, 1), leaf(a, -1)])
    .join("");
  return `<g transform="translate(125,178)">${leaves}<path d="M-14,78 C-6,70 6,70 14,78 L8,86 L0,80 L-8,86Z" fill="#a8232b" stroke="#5a1012" stroke-width=".8"/></g>`;
}

function aceFace(uid: string, suit: Suit, col: string): string {
  return `${wreath()}<g transform="translate(125,175) scale(.72)">${pip(uid, suit, col)}</g>
    <g transform="translate(125,175) scale(.72)" opacity=".18" fill="none" stroke="#fff" stroke-width="1">
      ${[-30, -20, -10, 0, 10, 20, 30].map((x) => `<path d="M${x},-40 L${x + 20},40"/>`).join("")}</g>
    <text x="125" y="300" text-anchor="middle" font-family="${STYLE.display}" font-style="italic" font-size="15" fill="${SEPIA}" opacity=".75">Svensk lek</text>`;
}

let backMarkup = "";
function illustratedBack(): string {
  if (backMarkup) return backMarkup;
  backMarkup = `<rect x="2" y="2" width="246" height="346" rx="16" fill="${PAPER}" stroke="${PAPER_EDGE}" stroke-width="3"/>
    <linearGradient id="ill-back" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b4f86"/><stop offset="1" stop-color="#13284d"/></linearGradient>
    <rect x="10" y="10" width="230" height="330" rx="12" fill="url(#ill-back) #1d3a6a"/>
    <g fill="none" stroke="#f3e3bf" stroke-opacity=".22" stroke-width=".8">${rosette(125, 175, 104, 36, 48)}</g>
    <g fill="none" stroke="#e8c76a" stroke-opacity=".25" stroke-width=".7">${rosette(125, 175, 150, 70, 36)}</g>
    <rect x="10" y="10" width="230" height="330" rx="12" fill="none" stroke="#e8c76a" stroke-width="4"/>
    <rect x="17" y="17" width="216" height="316" rx="8" fill="none" stroke="#f3e3bf" stroke-opacity=".6" stroke-width="1"/>
    <ellipse cx="125" cy="175" rx="58" ry="78" fill="${PAPER}" stroke="#e8c76a" stroke-width="5"/>
    <ellipse cx="125" cy="175" rx="51" ry="71" fill="none" stroke="#2b4f86" stroke-opacity=".5" stroke-width="1"/>
    <g transform="translate(0,128)">${crown("ill-back", "#b8282f").replaceAll("url(#ill-back-gold) ", "").replaceAll("url(#ill-back-velvet) ", "")}</g>
    <text x="125" y="236" text-anchor="middle" font-family="${STYLE.display}" font-weight="700" font-size="30" fill="#1d3a6a">KORT</text>`;
  return backMarkup;
}

// ── The face ──────────────────────────────────────────────────────────────────

function illustratedFace(p: FaceArt): string {
  if (isJoker(p.face))
    return `${paper(p.uid)}${jester()}<text font-family="${STYLE.idxFont}" font-weight="700" font-size="34" fill="${INK}">${["J", "O", "K", "E", "R"].map((ch, i) => `<tspan x="18" y="${50 + i * 32}">${ch}</tspan>`).join("")}</text>`;
  const { suit, rank } = p.face;
  const col = worn(suitColor(STYLE, suit, p.fourColor));
  const idx = indexOf(rank, p.letters);
  const two = idx.length > 1;
  const court = rank >= 11;
  const corner = (rot: boolean) => `<g${rot ? ' transform="rotate(180 125 175)"' : ""}>
      <text x="${court ? 24 : two ? 34 : 30}" y="58" text-anchor="middle" font-family="${STYLE.idxFont}" font-weight="700" font-size="${two ? (court ? 40 : 46) : court ? 52 : 56}" fill="${col}"${two ? ` textLength="${court ? 40 : 46}" lengthAdjust="spacingAndGlyphs"` : ""}>${idx}</text>
      <g transform="translate(${court ? 24 : 30},${court ? 86 : 90}) scale(${court ? 0.26 : 0.28})">${pip(`${p.uid}c`, suit, col)}</g></g>`;
  let body: string;
  if (court) body = courtFace(p.uid, rank, suit, col);
  else if (rank === 1) body = aceFace(p.uid, suit, col);
  else
    body = (PIPS[rank] ?? [])
      .map(
        ([x, y]) =>
          `<g transform="translate(${x},${y}) scale(.4)${y > 175 ? " rotate(180)" : ""}">${pip(p.uid, suit, col)}</g>`,
      )
      .join("");
  return `${paper(p.uid)}${pipGradient(p.uid, col)}${pipGradient(`${p.uid}c`, col)}${body}${corner(false)}${corner(true)}`;
}

export const illustratedPack: ArtPack = {
  id: "illustrated",
  face: illustratedFace,
  back: illustratedBack,
  swatch: { felt: "#1a6b4b", rail: "#4a2c18", accent: "#d9a838" },
};
