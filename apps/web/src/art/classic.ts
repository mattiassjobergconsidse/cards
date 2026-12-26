/**
 * Look S *Svensk klassisk* (the default; owner 2026-12-24): our own deck in
 * the style of the classic Swedish pattern the owner showed: a cream face, a
 * serif index with the pip below, generous pips, double-ended half-length
 * court figures in Renaissance dress and a jester. Every figure is drawn here
 * from simple shapes; nothing is traced from a real deck (PLAN.md §8).
 * Phase 11b adds shading and detail behind the same API.
 */
import { isJoker, type Rank, type Suit } from "@cards/cardlib";
import { BROCADE_FILL, DEPTH, FOLD, GILT, rosette } from "./material";
import { indexOf, suitColor } from "./standard";
import { pipLayout, suitSvg } from "./suits";
import type { ArtPack, FaceArt } from "./types";

const STYLE = {
  face: "#fbf1dc",
  edge: "#d9c9a6",
  red: "#d4202a",
  black: "#1c1b1b",
  blue: "#1f63b8",
  green: "#1d7a43",
  idxFont: "'Source Serif 4', Georgia, serif",
  display: "'Playfair Display', Georgia, serif",
};

const SKIN = "#f3d3b3";
const SKIN_LINE = "#8a5a3c";
const GOLD = "#e2b23c";
const GOLD_LINE = "#7a5514";
const ERMINE = "#fbf8f1";
const INK = "#2a2622";

interface Costume {
  readonly robe: string;
  readonly sash: string;
  readonly velvet: string;
  /** Hair for the king, the queen and the jack. */
  readonly hair: readonly [string, string, string];
}

export const COSTUMES: Readonly<Record<Suit, Costume>> = {
  H: {
    robe: "#c8262b",
    sash: "#3d6fb6",
    velvet: "#c8262b",
    hair: ["#7a4a26", "#8a5a2e", "#6b4423"],
  },
  S: {
    robe: "#e8b93a",
    sash: "#c8262b",
    velvet: "#2f7a4a",
    hair: ["#5a3a22", "#6b4423", "#7a4a26"],
  },
  D: {
    robe: "#3d6fb6",
    sash: "#c8262b",
    velvet: "#3d6fb6",
    hair: ["#b98a4a", "#a0702e", "#8a5a2e"],
  },
  C: {
    robe: "#8e5ca8",
    sash: "#e6913a",
    velvet: "#8e5ca8",
    hair: ["#6b4423", "#5a3a22", "#b98a4a"],
  },
};

function face(rank: Rank, hair: string): string {
  const beard =
    rank === 13
      ? `<path d="M104,86 C102,118 148,118 146,86 C140,104 110,104 104,86Z" fill="${hair}" stroke="#3a2a1c" stroke-width="1.2"/>`
      : "";
  const tache =
    rank !== 12
      ? `<path d="M114,97 C119,93 124,95 125,97 C126,95 131,93 136,97 C131,99 127,99 125,98 C123,99 119,99 114,97Z" fill="${hair}"/>`
      : "";
  const sides =
    rank === 12
      ? [
          [-22, 78],
          [-24, 92],
          [22, 78],
          [24, 92],
          [-18, 104],
          [18, 104],
        ]
          .map(
            ([x, y]) =>
              `<circle cx="${125 + (x ?? 0)}" cy="${y}" r="8" fill="${hair}" stroke="#3a2a1c" stroke-width="1"/>`,
          )
          .join("")
      : `<path d="M103,74 C101,92 104,100 106,104 L110,86Z M147,74 C149,92 146,100 144,104 L140,86Z" fill="${hair}"/>`;
  return `${sides}<ellipse cx="125" cy="84" rx="21" ry="25" fill="${SKIN}" stroke="${SKIN_LINE}" stroke-width="1.5"/>
    <path d="M106,90 C108,104 118,109 125,109 C132,109 142,104 144,90 C140,100 132,104 125,104 C118,104 110,100 106,90Z" fill="#8a5a3c" opacity=".16"/>
    <ellipse cx="119" cy="72" rx="9" ry="5" fill="#fff" opacity=".22"/>
    <path d="M105,72 C108,58 142,58 145,72 C138,66 112,66 105,72Z" fill="${hair}"/>
    <path d="M113,76 l8,-1 M129,75 l8,1" stroke="#3a2a1c" stroke-width="1.6" stroke-linecap="round"/>
    <ellipse cx="117" cy="81" rx="2.4" ry="1.8" fill="${INK}"/><ellipse cx="133" cy="81" rx="2.4" ry="1.8" fill="${INK}"/>
    <path d="M125,82 L122,93 L127,94" fill="none" stroke="${SKIN_LINE}" stroke-width="1.3" stroke-linecap="round"/>
    ${rank === 12 ? `<path d="M119,100 C123,103 127,103 131,100" stroke="#b8322c" stroke-width="2.2" fill="none" stroke-linecap="round"/>` : ""}
    <circle cx="113" cy="92" r="3.5" fill="#e89a8a" opacity=".5"/><circle cx="137" cy="92" r="3.5" fill="#e89a8a" opacity=".5"/>
    ${tache}${beard}`;
}

/** The king's crown (also on the card back). */
export function crown(velvet: string): string {
  return `<path d="M101,64 L102,38 L113,52 L119,32 L125,48 L131,32 L137,52 L148,38 L149,64Z" fill="${GILT}" stroke="${GOLD_LINE}" stroke-width="1.5"/>
    <path d="M105,62 C108,46 142,46 145,62Z" fill="${velvet}" opacity=".9"/>
    <rect x="99" y="58" width="52" height="9" rx="2" fill="${GILT}" stroke="${GOLD_LINE}" stroke-width="1.5"/>
    ${[110, 125, 140].map((x, i) => `<circle cx="${x}" cy="62.5" r="2.6" fill="${i === 1 ? "#3d6fb6" : "#c8262b"}"/>`).join("")}
    ${[102, 119, 131, 148].map((x) => `<circle cx="${x}" cy="${x === 119 || x === 131 ? 32 : 38}" r="2.6" fill="${GILT}" stroke="${GOLD_LINE}"/>`).join("")}`;
}

function hat(rank: Rank, c: Costume): string {
  if (rank === 13) return crown(c.velvet);
  if (rank === 12)
    return `<path d="M106,62 L109,50 L115,57 L120,44 L125,54 L130,44 L135,57 L141,50 L144,62Z" fill="${GILT}" stroke="${GOLD_LINE}" stroke-width="1.3"/>
    <circle cx="125" cy="58" r="3" fill="#c8262b"/>`;
  return `<path d="M92,64 C92,46 132,40 156,52 C160,58 156,64 150,64 C130,58 110,60 92,64Z" fill="${c.velvet}" stroke="${INK}" stroke-width="1.3"/>
    <path d="M146,52 C160,30 182,28 190,36 C176,36 164,44 154,58Z" fill="${c.sash}" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="150" cy="56" r="4" fill="${GILT}" stroke="${GOLD_LINE}"/>`;
}

function hand(x: number, y: number): string {
  return `<ellipse cx="${x}" cy="${y}" rx="8.5" ry="7" fill="${SKIN}" stroke="${SKIN_LINE}" stroke-width="1.2"/>`;
}

function prop(rank: Rank, c: Costume): string {
  if (rank === 13)
    return `<path d="M168,175 L184,74" stroke="${GOLD_LINE}" stroke-width="7" stroke-linecap="round"/><path d="M168,175 L184,74" stroke="${GOLD}" stroke-width="4" stroke-linecap="round"/>
    <circle cx="185" cy="68" r="8" fill="${GILT}" stroke="${GOLD_LINE}" stroke-width="1.5"/><path d="M185,59 v-9 M181,54 h8" stroke="${GOLD_LINE}" stroke-width="2"/>
    ${hand(174, 142)}`;
  if (rank === 12) {
    // A folding fan: ribs from the hand, a scalloped edge.
    const ribs = [0, 1, 2, 3, 4, 5, 6].map((i) => -150 + i * 15);
    const at = (deg: number, r: number) => {
      const a = (deg * Math.PI) / 180;
      return `${(150 + Math.cos(a) * r).toFixed(1)},${(150 + Math.sin(a) * r).toFixed(1)}`;
    };
    return `<path d="M150,150 L${at(-150, 38)} A38,38 0 0 1 ${at(-60, 38)} Z" fill="${c.sash}" stroke="${INK}" stroke-width="1.2"/>
    ${ribs.map((d) => `<path d="M150,150 L${at(d, 38)}" stroke="${INK}" stroke-width=".8" opacity=".55"/>`).join("")}
    ${hand(150, 152)}`;
  }
  return `<path d="M176,175 L188,34" stroke="#6b4423" stroke-width="5" stroke-linecap="round"/>
    <path d="M187,44 C204,40 212,52 210,66 C204,60 196,58 186,60Z" fill="#cfd6dc" stroke="#4a5058" stroke-width="1.5"/>
    <path d="M188,34 L190,18 L184,34Z" fill="#cfd6dc" stroke="#4a5058" stroke-width="1.2"/>
    ${hand(180, 140)}`;
}

/** One half of a court card (the top; the bottom is the same, turned). */
function courtHalf(rank: Rank, suit: Suit, col: string): string {
  const c = COSTUMES[suit];
  const hair = c.hair[rank === 13 ? 0 : rank === 12 ? 1 : 2];
  const collar =
    rank !== 11
      ? `<path d="M84,124 C100,142 150,142 166,124 L176,136 C152,158 98,158 74,136Z" fill="${ERMINE}" stroke="${INK}" stroke-width="1.2"/>
     <path d="M84,124 C100,142 150,142 166,124 L176,136 C152,158 98,158 74,136Z" fill="${DEPTH}"/>
     ${[
       [92, 140],
       [108, 146],
       [125, 148],
       [142, 146],
       [158, 140],
     ]
       .map(
         ([x, y]) =>
           `<path d="M${x},${y} l0,5 M${(x ?? 0) - 2},${(y ?? 0) + 1} l4,0" stroke="${INK}" stroke-width="1.5"/>`,
       )
       .join("")}`
      : `<path d="M100,116 C108,126 142,126 150,116 C146,110 104,110 100,116Z" fill="${ERMINE}" stroke="${INK}" stroke-width="1.2"/>
      <path d="M104,118 l6,-4 l6,4 l6,-4 l6,4 l6,-4 l6,4 l6,-4" fill="none" stroke="${INK}" stroke-width="1"/>`;
  return `<g transform="translate(125,175) scale(1.2) translate(-125,-163)">
    <path d="M-10,175 C0,140 50,118 96,114 L154,114 C200,118 250,140 260,175Z" fill="${c.robe}" stroke="${INK}" stroke-width="1.5"/>
    <path d="M-10,175 C0,140 50,118 96,114 L154,114 C200,118 250,140 260,175Z" fill="${BROCADE_FILL}"/>
    <path d="M-10,175 C0,140 50,118 96,114 L154,114 C200,118 250,140 260,175Z" fill="${FOLD}"/>
    <path d="M60,140 C70,132 80,130 90,134 M170,134 C180,130 190,132 200,140" stroke="#00000040" stroke-width="3" fill="none"/>
    <path d="M-10,166 L260,124 L260,146 L-10,188Z" fill="${c.sash}" stroke="${INK}" stroke-width="1.3"/>
    <path d="M-10,170 L260,130" stroke="#ffffff55" stroke-width="2"/>
    <path d="M-10,166 L260,124 L260,146 L-10,188Z" fill="${DEPTH}"/>
    <path d="M-10,184 L260,142" stroke="${GOLD}" stroke-width="1.4" stroke-dasharray="3 3" opacity=".9"/>
    <rect x="114" y="102" width="22" height="16" fill="${SKIN}"/>
    ${collar}
    <g transform="translate(125,${rank === 11 ? 150 : 160}) scale(.13)">${suitSvg(suit, col)}</g>
    ${face(rank, hair)}${hat(rank, c)}${prop(rank, c)}</g>`;
}

export function jester(): string {
  const tunic = [0, 1, 2, 3, 4]
    .flatMap((i) =>
      [0, 1, 2].map(
        (j) => `<path d="M${84 + i * 18},${262 + j * 24} l9,12 l-9,12 l-9,-12z" fill="${ERMINE}"/>`,
      ),
    )
    .join("");
  const collar = [
    [-50, 0],
    [-25, 8],
    [0, 10],
    [25, 8],
    [50, 0],
  ]
    .map(
      ([x, y], i) =>
        `<path d="M${125 + (x ?? 0)},${242 + (y ?? 0)} l-12,-10 l12,26 l12,-26z" fill="${["#2f7a4a", GOLD, "#c8262b", GOLD, "#2f7a4a"][i]}" stroke="${INK}" stroke-width="1"/>`,
    )
    .join("");
  return `<g>
    <path d="M70,330 C66,280 84,250 125,244 C166,250 184,280 180,330Z" fill="${INK}"/>
    ${tunic}
    <path d="M70,330 C66,280 84,250 125,244 C166,250 184,280 180,330Z" fill="${FOLD}"/>
    <path d="M80,250 C60,256 48,276 50,296 L68,300 C70,284 80,270 92,262Z" fill="#c8262b" stroke="${INK}" stroke-width="1.3"/>
    <path d="M80,250 C60,256 48,276 50,296 L68,300 C70,284 80,270 92,262Z" fill="${FOLD}"/>
    <path d="M170,250 C190,256 202,276 200,296 L182,300 C180,284 170,270 158,262Z" fill="#2f7a4a" stroke="${INK}" stroke-width="1.3"/>
    <path d="M170,250 C190,256 202,276 200,296 L182,300 C180,284 170,270 158,262Z" fill="${FOLD}"/>
    ${collar}
    <path d="M196,300 L214,190" stroke="#6b4423" stroke-width="5" stroke-linecap="round"/>
    <circle cx="216" cy="180" r="12" fill="${SKIN}" stroke="${SKIN_LINE}" stroke-width="1.3"/>
    <path d="M204,176 C206,162 226,162 228,176 L222,170 L216,178 L210,170Z" fill="#c8262b" stroke="${INK}" stroke-width="1"/>
    <ellipse cx="190" cy="298" rx="9" ry="7.5" fill="${SKIN}" stroke="${SKIN_LINE}" stroke-width="1.2"/>
    <rect x="114" y="208" width="22" height="22" fill="${SKIN}"/>
    <g transform="translate(0,118)">
      <ellipse cx="125" cy="84" rx="23" ry="26" fill="${SKIN}" stroke="${SKIN_LINE}" stroke-width="1.5"/>
      <path d="M110,96 C116,108 134,108 140,96" stroke="#8a2a22" stroke-width="2.4" fill="#fff" stroke-linecap="round"/>
      <circle cx="116" cy="80" r="2.6" fill="${INK}"/><circle cx="134" cy="80" r="2.6" fill="${INK}"/>
      <path d="M110,73 l9,-3 M131,70 l9,3" stroke="#3a2a1c" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M125,82 C121,88 122,92 126,92" fill="none" stroke="${SKIN_LINE}" stroke-width="1.3"/>
      <circle cx="110" cy="92" r="5" fill="#e89a8a" opacity=".6"/><circle cx="140" cy="92" r="5" fill="#e89a8a" opacity=".6"/>
      <path d="M100,70 C96,40 70,24 50,30 C68,40 80,54 88,74Z" fill="#c8262b" stroke="${INK}" stroke-width="1.4"/>
      <path d="M100,70 C96,40 70,24 50,30 C68,40 80,54 88,74Z" fill="${DEPTH}"/>
      <path d="M150,70 C154,40 180,24 200,30 C182,40 170,54 162,74Z" fill="#2f7a4a" stroke="${INK}" stroke-width="1.4"/>
      <path d="M150,70 C154,40 180,24 200,30 C182,40 170,54 162,74Z" fill="${DEPTH}"/>
      <path d="M106,66 C104,34 116,14 125,6 C134,14 146,34 144,66Z" fill="${GILT}" stroke="${INK}" stroke-width="1.4"/>
      <path d="M106,66 C104,34 116,14 125,6 C134,14 146,34 144,66Z" fill="${DEPTH}"/>
      <path d="M98,72 C108,60 142,60 152,72 L150,78 C140,70 110,70 100,78Z" fill="#3d6fb6" stroke="${INK}" stroke-width="1.3"/>
      ${[
        [50, 30],
        [125, 6],
        [200, 30],
      ]
        .map(
          ([x, y]) =>
            `<circle cx="${x}" cy="${y}" r="6.5" fill="${GILT}" stroke="${GOLD_LINE}" stroke-width="1.4"/>`,
        )
        .join("")}
    </g></g>`;
}

const frame = `<rect x="2" y="2" width="246" height="346" rx="16" fill="${STYLE.face}" stroke="${STYLE.edge}" stroke-width="3"/>`;
const PIPS = pipLayout([84, 125, 166], 64, 286);

/** The round stamp on the ace of hearts (our own, in place of a maker's seal). */
function stamp(uid: string): string {
  return `<g transform="translate(150,150)" fill="none" stroke="${STYLE.red}" stroke-width="2" opacity=".8">
    <circle r="44"/><circle r="30"/>
    <text text-anchor="middle" y="6" font-family="${STYLE.idxFont}" font-weight="700" font-size="17" fill="${STYLE.red}" stroke="none">KORT</text>
    <path id="${uid}-arc" d="M-37,0 A37,37 0 0 1 37,0" stroke="none"/>
    <text font-family="${STYLE.idxFont}" font-weight="700" font-size="11" fill="${STYLE.red}" stroke="none" letter-spacing="2"><textPath href="#${uid}-arc" startOffset="50%" text-anchor="middle">SVENSK LEK · 2026</textPath></text></g>`;
}

function classicFace(p: FaceArt): string {
  if (isJoker(p.face)) {
    const letters = ["J", "O", "K", "E", "R"]
      .map((ch, i) => `<tspan x="16" y="${50 + i * 32}">${ch}</tspan>`)
      .join("");
    return `${frame}${jester()}<text font-family="${STYLE.idxFont}" font-weight="700" font-size="34" fill="${INK}">${letters}</text>`;
  }
  const { suit, rank } = p.face;
  const col = suitColor(STYLE, suit, p.fourColor);
  const idx = indexOf(rank, p.letters);
  const two = idx.length > 1;
  const court = rank >= 11;
  const corner = (rot: boolean) => `<g${rot ? ' transform="rotate(180 125 175)"' : ""}>
      <text x="${two ? 34 : 30}" y="60" text-anchor="middle" font-family="${STYLE.idxFont}" font-weight="700" font-size="${two ? 50 : 60}" fill="${col}"${two ? ' textLength="48" lengthAdjust="spacingAndGlyphs"' : ""}>${idx}</text>
      <g transform="translate(30,92) scale(.3)">${suitSvg(suit, col)}</g>
      ${court ? `<g transform="translate(${two ? 82 : 72},44) scale(.36)">${suitSvg(suit, col)}</g>` : ""}</g>`;
  let body: string;
  if (court)
    body = `<clipPath id="${p.uid}-clip"><rect x="6" y="6" width="238" height="338" rx="13"/></clipPath>
      <g clip-path="url(#${p.uid}-clip)">${courtHalf(rank, suit, col)}<g transform="rotate(180 125 175)">${courtHalf(rank, suit, col)}</g></g>
      <line x1="20" y1="175" x2="230" y2="175" stroke="#2a262233" stroke-width="1"/>`;
  else if (rank === 1)
    body =
      `<g transform="translate(125,${suit === "H" ? 250 : 175}) scale(${suit === "H" ? 0.55 : 0.7})">${suitSvg(suit, col)}</g>` +
      (suit === "H" ? stamp(p.uid) : "");
  else
    body = (PIPS[rank] ?? [])
      .map(
        ([x, y]) =>
          `<g transform="translate(${x},${y}) scale(.4)${y > 175 ? " rotate(180)" : ""}">${suitSvg(suit, col)}</g>`,
      )
      .join("");
  return `${frame}${body}${corner(false)}${corner(true)}`;
}

/** A wavy engraved line around the back's border. */
function waveBorder(): string {
  const pts: string[] = [];
  const along = (t: number): [number, number] => {
    // Walk the rectangle 18..232 × 18..332 by perimeter fraction t.
    const w = 214;
    const h = 314;
    const per = 2 * (w + h);
    let d = t * per;
    if (d < w) return [18 + d, 18];
    d -= w;
    if (d < h) return [232, 18 + d];
    d -= h;
    if (d < w) return [232 - d, 332];
    d -= w;
    return [18, 332 - d];
  };
  const steps = 360;
  for (let i = 0; i <= steps; i++) {
    const [x, y] = along(i / steps);
    const off = Math.sin((i / steps) * Math.PI * 2 * 60) * 3;
    const inX = x < 125 ? 1 : -1;
    const inY = y < 175 ? 1 : -1;
    pts.push(`${(x + off * inX * 0.5).toFixed(1)},${(y + off * inY * 0.5).toFixed(1)}`);
  }
  return `<polyline points="${pts.join(" ")}" fill="none"/>`;
}

/** The back is the same for every card: build it once. */
let backMarkup = "";
function classicBack(): string {
  if (backMarkup) return backMarkup;
  backMarkup = `${frame}<rect x="10" y="10" width="230" height="330" rx="12" fill="#24427a"/>
     <rect x="10" y="10" width="230" height="330" rx="12" fill="${DEPTH}"/>
     <g fill="none" stroke="#fbf1dc" stroke-opacity=".2" stroke-width=".8">${rosette(125, 175, 104, 36, 40)}</g>
     <g fill="none" stroke="#fbf1dc" stroke-opacity=".16" stroke-width=".7">${rosette(125, 175, 150, 70, 28)}</g>
     <g stroke="#e8c76a" stroke-opacity=".55" stroke-width="1">${waveBorder()}</g>
     <rect x="10" y="10" width="230" height="330" rx="12" fill="none" stroke="#fbf1dc" stroke-width="5"/>
     <rect x="15" y="15" width="220" height="320" rx="9" fill="none" stroke="#fbf1dc" stroke-opacity=".5" stroke-width="1"/>
     <ellipse cx="125" cy="175" rx="58" ry="78" fill="#fbf1dc" stroke="${GILT}" stroke-width="5"/>
     <ellipse cx="125" cy="175" rx="51" ry="71" fill="none" stroke="#24427a" stroke-opacity=".5" stroke-width="1"/>
     <ellipse cx="125" cy="175" rx="58" ry="78" fill="url(#cards-paper) none"/>
     <g transform="translate(0,140)">${crown("#c8262b")}</g>
     <text x="125" y="232" text-anchor="middle" font-family="${STYLE.display}" font-weight="700" font-size="30" fill="#24427a">KORT</text>`;
  return backMarkup;
}

export const classicPack: ArtPack = {
  id: "classic",
  face: classicFace,
  back: classicBack,
  swatch: { felt: "#1a6b4b", rail: "#4a2c18", accent: "#e2b65c" },
};
