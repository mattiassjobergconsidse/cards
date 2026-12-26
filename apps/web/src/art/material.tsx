/**
 * The cards' material (PLAN.md Phase 11b): paper shading, print grain, a soft
 * bevel with an edge highlight, a sheen on the backs, and the gilt, cloth
 * folds and brocade the S look's figures use. Every look shares it.
 *
 * The gradients and patterns are defined once, in one hidden SVG on the page
 * (`ensureCardDefs`), and every card refers to them by id, so a hand of 18
 * cards doesn't carry 18 copies; each look's back is drawn there once too. Each reference names a fallback colour
 * (`url(#…) <colour>`), so a card drawn where the definitions are missing
 * (a server render, a test) still looks right, only flatter.
 */

/** A small deterministic random sequence (the grain must look the same everywhere). */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Print grain: specks in a 36-unit tile, dark and light, barely visible. */
function grain(): string {
  const next = random(7);
  return Array.from({ length: 70 }, (_, i) => {
    const x = (next() * 36).toFixed(1);
    const y = (next() * 36).toFixed(1);
    const r = (0.35 + next() * 0.55).toFixed(2);
    const dark = i % 3 !== 0;
    const o = (dark ? 0.05 + next() * 0.07 : 0.12 + next() * 0.12).toFixed(2);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${dark ? "#3a2a10" : "#ffffff"}" fill-opacity="${o}"/>`;
  }).join("");
}

/** Brocade: a small repeating motif printed over the robes. */
const BROCADE =
  '<path d="M7,1 C9,4 9,6 7,8 C5,6 5,4 7,1Z M1,9 C4,11 4,13 1,15 M13,9 C10,11 10,13 13,15" fill="none" stroke="#000" stroke-opacity=".22" stroke-width=".9"/><circle cx="7" cy="12" r="1.1" fill="#fff" fill-opacity=".35"/>';

const DEFS = `
  <radialGradient id="cards-paper" cx="38%" cy="30%" r="85%">
    <stop offset="0" stop-color="#ffffff" stop-opacity=".22"/>
    <stop offset=".55" stop-color="#ffffff" stop-opacity="0"/>
    <stop offset="1" stop-color="#5a4320" stop-opacity=".16"/>
  </radialGradient>
  <pattern id="cards-grain" width="36" height="36" patternUnits="userSpaceOnUse">${grain()}</pattern>
  <linearGradient id="cards-sheen" x1="0" y1="0" x2="1" y2="1">
    <stop offset=".25" stop-color="#ffffff" stop-opacity="0"/>
    <stop offset=".42" stop-color="#ffffff" stop-opacity=".16"/>
    <stop offset=".5" stop-color="#ffffff" stop-opacity=".04"/>
    <stop offset=".62" stop-color="#ffffff" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="cards-gilt" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fbe7a0"/>
    <stop offset=".35" stop-color="#e8b93a"/>
    <stop offset=".7" stop-color="#b9861f"/>
    <stop offset="1" stop-color="#f1cd6a"/>
  </linearGradient>
  <linearGradient id="cards-fold" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#000" stop-opacity=".32"/>
    <stop offset=".28" stop-color="#000" stop-opacity="0"/>
    <stop offset=".45" stop-color="#fff" stop-opacity=".18"/>
    <stop offset=".6" stop-color="#000" stop-opacity="0"/>
    <stop offset="1" stop-color="#000" stop-opacity=".34"/>
  </linearGradient>
  <linearGradient id="cards-depth" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".16"/>
    <stop offset=".5" stop-color="#fff" stop-opacity="0"/>
    <stop offset="1" stop-color="#000" stop-opacity=".22"/>
  </linearGradient>
  <pattern id="cards-brocade" width="14" height="16" patternUnits="userSpaceOnUse">${BROCADE}</pattern>`;

/** The shared definitions as markup (style boards render them inline). */
export const CARD_DEFS = DEFS;

const DEFS_ID = "cards-defs";

/**
 * Puts the shared definitions into the page once (idempotent), and returns the
 * <defs> element, or null outside a browser (a server render or a unit test,
 * where cards fall back to drawing everything themselves).
 */
function defsElement(): Element | null {
  const doc = globalThis.document;
  if (!doc?.body) return null;
  let svg: Element | null = doc.getElementById(DEFS_ID);
  if (!svg) {
    svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = DEFS_ID;
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
    // Our own gradients and patterns, built above from constants.
    svg.innerHTML = `<defs>${DEFS}</defs>`;
    doc.body.prepend(svg);
  }
  return svg.firstElementChild;
}

/** Make sure the gradients and patterns are on the page (call before drawing cards). */
export function ensureCardDefs(): boolean {
  return defsElement() !== null;
}

/**
 * A card back drawn once into the page as a symbol, so that every back on the
 * table (five per opponent, the stock…) is one `<use>` instead of hundreds of
 * engraved lines. Returns the symbol's id, or null outside a browser.
 */
export function backSymbol(look: string, markup: () => string): string | null {
  const defs = defsElement();
  if (!defs) return null;
  const id = `cards-back-${look}`;
  if (!globalThis.document.getElementById(id)) {
    const symbol = globalThis.document.createElementNS("http://www.w3.org/2000/svg", "symbol");
    symbol.id = id;
    symbol.setAttribute("viewBox", "0 0 250 350");
    // The look's own back (art-pack markup from card data, never user input) and the finish.
    symbol.innerHTML = markup() + BACK_FINISH;
    defs.appendChild(symbol);
  }
  return id;
}

/** The inner rounded box every card is drawn in (inset from the 250 × 350 frame). */
const BOX = 'x="2" y="2" width="246" height="346" rx="16"';

/**
 * Laid over a face: the paper's light and shade, the grain, and the bevel —
 * a bright inner edge and a slightly darker rim, as a card's cut edge catches
 * the light.
 */
export const FACE_FINISH = `<rect ${BOX} fill="url(#cards-paper) none"/><rect ${BOX} fill="url(#cards-grain) none"/>
  <rect x="4.5" y="4.5" width="241" height="341" rx="14" fill="none" stroke="#ffffff" stroke-opacity=".75" stroke-width="2"/>
  <rect x="1.5" y="1.5" width="247" height="347" rx="16.5" fill="none" stroke="#3a2a10" stroke-opacity=".28" stroke-width="1"/>`;

/** Laid over a back: the same edge, the grain, and a sheen across the varnish. */
export const BACK_FINISH = `<rect ${BOX} fill="url(#cards-grain) none"/><rect ${BOX} fill="url(#cards-sheen) none"/>
  <rect x="4.5" y="4.5" width="241" height="341" rx="14" fill="none" stroke="#ffffff" stroke-opacity=".6" stroke-width="2"/>
  <rect x="1.5" y="1.5" width="247" height="347" rx="16.5" fill="none" stroke="#1a1208" stroke-opacity=".35" stroke-width="1"/>`;

/** Gold leaf for crowns, sceptres and bells (flat gold where the definitions are missing). */
export const GILT = "url(#cards-gilt) #e2b23c";
/** Cloth folds and brocade laid over a robe shape. */
export const FOLD = "url(#cards-fold) none";
export const DEPTH = "url(#cards-depth) none";
export const BROCADE_FILL = "url(#cards-brocade) none";

/**
 * A guilloche rosette: fine loops turned about the centre, like an engraved
 * banknote. One path of rotated elliptical arcs (no transform per loop, which
 * would make the browser treat every loop as its own piece on every frame).
 */
export function rosette(cx: number, cy: number, rx: number, ry: number, n: number): string {
  const d = Array.from({ length: n }, (_, i) => {
    const deg = (i * 180) / n;
    const a = (deg * Math.PI) / 180;
    const x = (rx * Math.cos(a)).toFixed(2);
    const y = (rx * Math.sin(a)).toFixed(2);
    const r = `${rx} ${ry} ${deg.toFixed(2)}`;
    return `M${(cx + +x).toFixed(2)},${(cy + +y).toFixed(2)}A${r} 1 1 ${(cx - +x).toFixed(2)},${(cy - +y).toFixed(2)}A${r} 1 1 ${(cx + +x).toFixed(2)},${(cy + +y).toFixed(2)}`;
  }).join("");
  return `<path d="${d}"/>`;
}

/** Fine engraved lines: parallel strokes at `angle` degrees, as one path. */
export function hatch(step: number, angle: number): string {
  const a = (angle * Math.PI) / 180;
  const [dx, dy] = [Math.sin(a), -Math.cos(a)]; // along the line
  const [nx, ny] = [Math.cos(a), Math.sin(a)]; // across
  const d = Array.from({ length: Math.ceil(600 / step) }, (_, i) => {
    const o = -300 + i * step;
    const [x, y] = [125 + nx * o, 175 + ny * o];
    return `M${(x - dx * 320).toFixed(1)},${(y - dy * 320).toFixed(1)}L${(x + dx * 320).toFixed(1)},${(y + dy * 320).toFixed(1)}`;
  }).join("");
  return `<path d="${d}"/>`;
}
