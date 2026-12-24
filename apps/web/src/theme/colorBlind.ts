/**
 * Colour-vision deficiency simulation (Machado, Oliveira & Fernandes 2009,
 * severity 1.0; ported from brew), used by the gallery's simulated views and
 * by the test that checks the suits stay apart without their colour (Phase 8).
 */
export type Deficiency = "protanopia" | "deuteranopia" | "tritanopia";

type Matrix = readonly [number, number, number, number, number, number, number, number, number];
type Rgb = readonly [number, number, number];

export const CVD_MATRICES: Readonly<Record<Deficiency, Matrix>> = {
  protanopia: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deuteranopia: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritanopia: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
};

/** The SVG feColorMatrix `values` for a deficiency. */
export function feColorMatrix(d: Deficiency): string {
  const m = CVD_MATRICES[d];
  const row = (i: number) => `${m[i * 3]} ${m[i * 3 + 1]} ${m[i * 3 + 2]} 0 0`;
  return `${row(0)}  ${row(1)}  ${row(2)}  0 0 0 1 0`;
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** How a colour looks with the deficiency (applied in linear light). */
export function simulate(hex: string, d: Deficiency): Rgb {
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = CVD_MATRICES[d];
  const [r0, g0, b0] = rgb(hex);
  const [r, g, b] = [lin(r0), lin(g0), lin(b0)];
  const out = (v: number) => gam(Math.min(1, Math.max(0, v)));
  return [
    out(m0 * r + m1 * g + m2 * b),
    out(m3 * r + m4 * g + m5 * b),
    out(m6 * r + m7 * g + m8 * b),
  ];
}

function lab([r0, g0, b0]: Rgb): Rgb {
  const [R, G, B] = [lin(r0), lin(g0), lin(b0)];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** CIE76 colour difference between two sRGB colours (0–1 channels). */
export function deltaE(a: Rgb, b: Rgb): number {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

export function hexToRgb(hex: string): Rgb {
  return rgb(hex);
}
