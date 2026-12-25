/**
 * Looks A *Klassisk klubb*, B *Midnattsblå* and C *Köksbordet* (style board,
 * approved 2026-12-24): jumbo corner indices for small screens, pips kept to
 * a narrow middle, simple double-ended court emblems (crown, coronet,
 * feathered cap) and each look's own back and joker. All drawn here.
 */
import { isJoker, type Rank, type Suit } from "@cards/cardlib";
import { hatch, rosette } from "./material";
import { pipLayout, suitSvg } from "./suits";
import type { ArtPack, FaceArt, Letters, Look } from "./types";

export interface DeckStyle {
  readonly id: Look;
  readonly face: string;
  readonly edge: string;
  readonly red: string;
  readonly black: string;
  /** Four-colour suits. */
  readonly blue: string;
  readonly green: string;
  readonly court: string;
  readonly courtLine: string;
  readonly idxFont: string;
  readonly idxWeight: number;
  readonly display: string;
  readonly felt: string;
  readonly rail: string;
  readonly accent: string;
  readonly back: () => string;
  readonly joker: () => string;
}

export const LETTERS: Readonly<Record<Letters, Readonly<Record<number, string>>>> = {
  sv: { 1: "E", 11: "Kn", 12: "D", 13: "K" },
  en: { 1: "A", 11: "J", 12: "Q", 13: "K" },
};

export const indexOf = (rank: Rank, letters: Letters): string =>
  LETTERS[letters][rank] ?? String(rank);

export function suitColor(
  s: { red: string; black: string; blue: string; green: string },
  suit: Suit,
  four: boolean,
): string {
  if (suit === "H") return s.red;
  if (suit === "S") return s.black;
  if (four) return suit === "D" ? s.blue : s.green;
  return suit === "D" ? s.red : s.black;
}

const frame = (s: { face: string; edge: string }) =>
  `<rect x="2" y="2" width="246" height="346" rx="16" fill="${s.face}" stroke="${s.edge}" stroke-width="3"/>`;

const PIPS = pipLayout([96, 125, 154], 62, 288);

function courtEmblem(rank: Rank, col: string): string {
  if (rank === 13)
    return `<path d="M-30,10 L-34,-22 L-16,-6 L0,-30 L16,-6 L34,-22 L30,10Z" fill="${col}"/><rect x="-31" y="10" width="62" height="9" rx="2" fill="${col}"/>`;
  if (rank === 12)
    return `<path d="M-30,14 C-30,-4 -18,-14 0,-14 C18,-14 30,-4 30,14Z" fill="${col}"/>${[
      -20, 0, 20,
    ]
      .map((x) => `<circle cx="${x}" cy="${x === 0 ? -24 : -16}" r="7" fill="${col}"/>`)
      .join("")}`;
  return `<path d="M-32,14 C-30,-10 -10,-20 10,-18 C26,-16 34,-4 32,14Z" fill="${col}"/><path d="M16,-16 C30,-40 52,-44 60,-36 C44,-34 30,-26 24,-12Z" fill="${col}"/>`;
}

function standardFace(s: DeckStyle, p: FaceArt): string {
  const { face } = p;
  if (isJoker(face)) {
    const corner = (rot: boolean) =>
      `<g${rot ? ' transform="rotate(180 125 175)"' : ""}><text x="40" y="80" text-anchor="middle" font-family="${s.idxFont}" font-weight="${s.idxWeight}" font-size="84" fill="${s.red}">★</text></g>`;
    return `${frame(s)}${corner(false)}${corner(true)}<g transform="translate(125,175) scale(.62) translate(-125,-175)">${s.joker()}</g><text x="125" y="318" text-anchor="middle" font-family="${s.idxFont}" font-weight="${s.idxWeight}" font-size="24" letter-spacing="4" fill="${s.black}">JOKER</text>`;
  }
  const { suit, rank } = face;
  const col = suitColor(s, suit, p.fourColor);
  const idx = indexOf(rank, p.letters);
  const two = idx.length > 1;
  const corner = (rot: boolean) => `<g${rot ? ' transform="rotate(180 125 175)"' : ""}>
     <text x="40" y="${two ? 72 : 80}" text-anchor="middle" font-family="${s.idxFont}" font-weight="${s.idxWeight}" font-size="${two ? 64 : 84}" fill="${col}" letter-spacing="-5"${two ? ' textLength="66" lengthAdjust="spacingAndGlyphs"' : ""}>${idx}</text>
     <g transform="translate(40,122) scale(.48)">${suitSvg(suit, col)}</g></g>`;
  let body: string;
  if (rank === 1)
    body =
      `<g transform="translate(125,175) scale(${suit === "S" ? 0.95 : 0.85})">${suitSvg(suit, col)}</g>` +
      (suit === "S"
        ? `<circle cx="125" cy="175" r="64" fill="none" stroke="${col}" stroke-width="3"/><circle cx="125" cy="175" r="57" fill="none" stroke="${col}" stroke-width="1.5"/>`
        : "");
  else if (rank >= 11) {
    const letter = indexOf(rank, p.letters);
    const half = `<g transform="translate(125,78) scale(1.05)">${courtEmblem(rank, col)}</g>
      <text x="125" y="160" text-anchor="middle" font-family="${s.display}" font-weight="700" font-size="${letter.length > 1 ? 40 : 50}" fill="${col}">${letter}</text>
      <g transform="translate(100,130) scale(.22)">${suitSvg(suit, col)}</g><g transform="translate(150,130) scale(.22)">${suitSvg(suit, col)}</g>`;
    body = `<rect x="80" y="30" width="90" height="290" rx="10" fill="${s.court}" stroke="${s.courtLine}" stroke-width="2.5"/>
      <line x1="84" y1="175" x2="166" y2="175" stroke="${s.courtLine}" stroke-width="1.5" stroke-dasharray="4 4"/>
      <g>${half}</g><g transform="rotate(180 125 175)">${half}</g>`;
  } else
    body = (PIPS[rank] ?? [])
      .map(
        ([x, y]) =>
          `<g transform="translate(${x},${y}) scale(.34)${y > 175 ? " rotate(180)" : ""}">${suitSvg(suit, col)}</g>`,
      )
      .join("");
  return `${frame(s)}${corner(false)}${corner(true)}${body}`;
}

export function standardPack(s: DeckStyle): ArtPack {
  return {
    id: s.id,
    face: (p) => standardFace(s, p),
    back: () => `${frame(s)}${s.back()}`,
    swatch: { felt: s.felt, rail: s.rail, accent: s.accent },
  };
}

// ── The three styles ─────────────────────────────────────────────────────────

function jesterCap(c1: string, c2: string, gold: string): string {
  return `<g transform="translate(125,180)">
    <path d="M-70,30 C-74,-10 -96,-40 -104,-70 C-70,-58 -40,-40 -22,-10 C-14,-50 -6,-80 0,-104 C6,-80 14,-50 22,-10 C40,-40 70,-58 104,-70 C96,-40 74,-10 70,30Z" fill="${c1}" stroke="${c2}" stroke-width="3"/>
    <path d="M-22,-10 C-14,-50 -6,-80 0,-104 C6,-80 14,-50 22,-10 C10,-4 -10,-4 -22,-10Z" fill="${c2}"/>
    <rect x="-76" y="26" width="152" height="22" rx="8" fill="${gold}" stroke="${c2}" stroke-width="3"/>
    ${[
      [-104, -70],
      [0, -104],
      [104, -70],
    ]
      .map(
        ([x, y]) =>
          `<circle cx="${x}" cy="${y}" r="11" fill="${gold}" stroke="${c2}" stroke-width="3"/>`,
      )
      .join("")}
    ${[-50, -25, 0, 25, 50].map((x) => `<path d="M${x},37 m-6,0 l6,-6 l6,6 l-6,6z" fill="${c1}"/>`).join("")}
  </g>`;
}

function crownStar(navy: string, gold: string, red: string): string {
  const star = Array.from({ length: 16 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 8;
    const r = i % 2 ? 42 : 96;
    return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  }).join(" ");
  return `<g transform="translate(125,178)">
    <polygon points="${star}" fill="${gold}" stroke="${navy}" stroke-width="3"/>
    <circle r="46" fill="${navy}"/>
    <path d="M-30,16 L-34,-18 L-16,-2 L0,-26 L16,-2 L34,-18 L30,16Z" fill="${gold}"/>
    <rect x="-31" y="16" width="62" height="10" rx="3" fill="${gold}"/>
    ${[-18, 0, 18].map((x) => `<circle cx="${x}" cy="21" r="3.5" fill="${red}"/>`).join("")}
  </g>`;
}

function folkFlower(x: number, y: number, dir: 1 | -1): string {
  return `<g transform="translate(${x},${y}) scale(1,${dir})">
    <path d="M0,40 C0,10 0,0 0,-10" stroke="#3e6b3a" stroke-width="5" fill="none"/>
    <path d="M0,22 C-25,20 -40,5 -44,-6 C-28,-6 -10,6 0,22Z" fill="#3e6b3a"/>
    <path d="M0,22 C25,20 40,5 44,-6 C28,-6 10,6 0,22Z" fill="#3e6b3a"/>
    <path d="M0,-10 C-30,-16 -34,-46 -22,-60 C-14,-44 -6,-40 0,-62 C6,-40 14,-44 22,-60 C34,-46 30,-16 0,-10Z" fill="#f6e7c8"/>
    <path d="M0,-18 C-14,-22 -16,-38 -10,-46 C-6,-38 0,-40 0,-50 C0,-40 6,-38 10,-46 C16,-38 14,-22 0,-18Z" fill="#e3a93b"/>
  </g>`;
}

function rooster(): string {
  return `<g transform="translate(125,182)">
    <path d="M-40,40 C-70,30 -76,-10 -56,-30 C-46,-8 -30,0 -20,0 C-22,-30 -6,-62 22,-66 C34,-68 46,-60 48,-48 L66,-40 L48,-34 C50,-20 46,-6 36,6 C60,0 74,20 70,40 C50,66 -10,70 -40,40Z" fill="#b8322c" stroke="#2a2622" stroke-width="3"/>
    <path d="M22,-66 C24,-84 34,-90 38,-78 C44,-92 54,-86 50,-72 C58,-78 64,-68 52,-58Z" fill="#e3a93b" stroke="#2a2622" stroke-width="3"/>
    <circle cx="34" cy="-48" r="5" fill="#2a2622"/>
    <path d="M-56,-30 C-80,-40 -96,-20 -100,4 C-84,-10 -70,-10 -60,-2" fill="#3e6b3a" stroke="#2a2622" stroke-width="3"/>
    <path d="M-60,-2 C-90,4 -100,30 -96,50 C-82,30 -66,24 -50,24" fill="#2a62a8" stroke="#2a2622" stroke-width="3"/>
    <path d="M-10,20 C10,8 30,12 40,24 C20,24 6,30 -6,40" fill="#f6e7c8" stroke="#2a2622" stroke-width="2"/>
    <path d="M-6,64 L-10,84 M14,66 L16,86" stroke="#2a2622" stroke-width="5" stroke-linecap="round"/>
  </g>`;
}

const SERIF = "'Source Serif 4', Georgia, serif";
const DISPLAY = "'Playfair Display', Georgia, serif";

export const CLUB: DeckStyle = {
  id: "club",
  face: "#fbf8f1",
  edge: "#d8cfbd",
  red: "#c0262d",
  black: "#1c1b1b",
  blue: "#1f63b8",
  green: "#1d7a43",
  court: "#efe5cf",
  courtLine: "#8a6a24",
  idxFont: SERIF,
  idxWeight: 700,
  display: DISPLAY,
  felt: "#1a6b4b",
  rail: "#4a2c18",
  accent: "#e2b65c",
  back: () => `<rect x="10" y="10" width="230" height="330" rx="14" fill="#7a1f2b"/>
     <g stroke="#f1dcc0" stroke-opacity=".14" stroke-width=".7">${hatch(5, 26)}${hatch(5, -26)}</g>
     <g stroke="#f1dcc0" stroke-opacity=".55" stroke-width="2">${Array.from(
       { length: 14 },
       (_, i) =>
         `<line x1="${-100 + i * 30}" y1="20" x2="${50 + i * 30}" y2="330"/><line x1="${350 - i * 30}" y1="20" x2="${200 - i * 30}" y2="330"/>`,
     ).join("")}</g>
     <rect x="10" y="10" width="230" height="330" rx="14" fill="none" stroke="#f1dcc0" stroke-width="4"/>
     <rect x="22" y="22" width="206" height="306" rx="9" fill="none" stroke="#f1dcc0" stroke-opacity=".7" stroke-width="2"/>
     <circle cx="125" cy="175" r="34" fill="#7a1f2b" stroke="#f1dcc0" stroke-width="3"/>
     <text x="125" y="188" text-anchor="middle" font-family="${DISPLAY}" font-weight="700" font-size="36" fill="#f1dcc0">K</text>`,
  joker: () => jesterCap("#c0262d", "#1c1b1b", "#e2b65c"),
};

export const MIDNIGHT: DeckStyle = {
  id: "midnight",
  face: "#fdfdfb",
  edge: "#d5d9df",
  red: "#c8202f",
  black: "#15161a",
  blue: "#1f6fc5",
  green: "#17834a",
  court: "#e9eef6",
  courtLine: "#3d5a80",
  idxFont: "Inter, system-ui, sans-serif",
  idxWeight: 800,
  display: DISPLAY,
  felt: "#21507a",
  rail: "#17151b",
  accent: "#f0c060",
  back: () => `<rect x="10" y="10" width="230" height="330" rx="14" fill="#13284a"/>
     <g fill="none" stroke="#f0c060" stroke-opacity=".16" stroke-width=".7">${rosette(125, 175, 120, 44, 36)}</g>
     <g fill="none" stroke="#f0c060" stroke-width="2" stroke-opacity=".85">${[0, 1, 2, 3, 4, 5, 6]
       .map((i) => {
         const r = 20 + i * 18;
         return `<path d="M125,175 m-${r},0 a${r},${r} 0 0 1 ${2 * r},0"/><path d="M125,175 m-${r},0 a${r},${r} 0 0 0 ${2 * r},0"/>`;
       })
       .join("")}</g>
     <g stroke="#f0c060" stroke-width="1.5" stroke-opacity=".5">${Array.from(
       { length: 24 },
       (_, i) => {
         const a = (i * Math.PI) / 12;
         return `<line x1="125" y1="175" x2="${(125 + Math.cos(a) * 150).toFixed(1)}" y2="${(175 + Math.sin(a) * 150).toFixed(1)}"/>`;
       },
     ).join("")}</g>
     <rect x="10" y="10" width="230" height="330" rx="14" fill="none" stroke="#f0c060" stroke-width="5"/>
     <circle cx="125" cy="175" r="18" fill="#f0c060"/>`,
  joker: () => crownStar("#13284a", "#f0c060", "#c8202f"),
};

export const KITCHEN: DeckStyle = {
  id: "kitchen",
  face: "#fff9ec",
  edge: "#e3d6bc",
  red: "#b8322c",
  black: "#2a2622",
  blue: "#2a62a8",
  green: "#2e7a3e",
  court: "#f7ecd2",
  courtLine: "#b8322c",
  idxFont: "Nunito, system-ui, sans-serif",
  idxWeight: 900,
  display: DISPLAY,
  felt: "#6a8a5f",
  rail: "#b98a5c",
  accent: "#f0b44a",
  back: () => `<rect x="10" y="10" width="230" height="330" rx="14" fill="#9e2a2b"/>
     <g stroke="#f6e7c8" stroke-opacity=".1" stroke-width="1">${hatch(6, 0)}${hatch(6, 90)}</g>
     <rect x="22" y="22" width="206" height="306" rx="9" fill="none" stroke="#f6e7c8" stroke-width="3"/>
     ${folkFlower(125, 120, 1)}${folkFlower(125, 230, -1)}
     <g fill="#f6e7c8">${[60, 190].flatMap((x) => [60, 290].map((y) => `<circle cx="${x}" cy="${y}" r="7"/>`)).join("")}</g>
     <path d="M125,40 v270" stroke="#f6e7c8" stroke-width="2" stroke-dasharray="2 8" opacity=".7"/>`,
  joker: rooster,
};
