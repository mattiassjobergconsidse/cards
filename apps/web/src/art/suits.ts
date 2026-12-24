/**
 * The four suit shapes (STYLE_GUIDE §5), our own, in a 100×100 box centred
 * on 0,0. They differ in silhouette, so suits stay apart without colour
 * (colour-blind players, greyscale screens). Every look uses these.
 */
import type { Suit } from "@cards/cardlib";

export const SUIT_PATHS: Readonly<Record<Exclude<Suit, "C">, string>> = {
  S: "M0,-48C10,-34 48,-12 48,12C48,32 32,40 18,40C10,40 4,36 2,30C4,40 8,46 16,50L-16,50C-8,46 -4,40 -2,30C-4,36 -10,40 -18,40C-32,40 -48,32 -48,12C-48,-12 -10,-34 0,-48Z",
  H: "M0,46C-10,36 -48,12 -48,-14C-48,-36 -30,-48 -14,-48C-4,-48 0,-40 0,-33C0,-40 4,-48 14,-48C30,-48 48,-36 48,-14C48,12 10,36 0,46Z",
  D: "M0,-50L37,0L0,50L-37,0Z",
};

/** A suit as SVG markup, filled with `fill`. */
export function suitSvg(suit: Suit, fill: string): string {
  if (suit === "C")
    return `<g fill="${fill}"><circle cx="0" cy="-27" r="20"/><circle cx="-23" cy="9" r="20"/><circle cx="23" cy="9" r="20"/><path d="M-5,0C-4,28 -9,42 -18,50L18,50C9,42 4,28 5,0Z"/></g>`;
  return `<path d="${SUIT_PATHS[suit]}" fill="${fill}"/>`;
}

/** Pip positions on a 250×350 card for 2–10 (cards below the middle are drawn upside down). */
export function pipLayout(
  x: readonly [number, number, number],
  top: number,
  bottom: number,
): Readonly<Record<number, readonly (readonly [number, number])[]>> {
  const [X1, X2, X3] = x;
  const mid = 175;
  const q1 = top + (bottom - top) / 3;
  const q2 = top + (2 * (bottom - top)) / 3;
  const R = [top, q1, q2, bottom];
  const upper = (top + mid) / 2;
  const lower = (mid + bottom) / 2;
  return {
    2: [
      [X2, top],
      [X2, bottom],
    ],
    3: [
      [X2, top],
      [X2, mid],
      [X2, bottom],
    ],
    4: [
      [X1, top],
      [X3, top],
      [X1, bottom],
      [X3, bottom],
    ],
    5: [
      [X1, top],
      [X3, top],
      [X2, mid],
      [X1, bottom],
      [X3, bottom],
    ],
    6: [
      [X1, top],
      [X3, top],
      [X1, mid],
      [X3, mid],
      [X1, bottom],
      [X3, bottom],
    ],
    7: [
      [X1, top],
      [X3, top],
      [X2, upper],
      [X1, mid],
      [X3, mid],
      [X1, bottom],
      [X3, bottom],
    ],
    8: [
      [X1, top],
      [X3, top],
      [X2, upper],
      [X1, mid],
      [X3, mid],
      [X2, lower],
      [X1, bottom],
      [X3, bottom],
    ],
    9: [...R.flatMap((y) => [[X1, y] as const, [X3, y] as const]), [X2, mid]],
    10: [
      ...R.flatMap((y) => [[X1, y] as const, [X3, y] as const]),
      [X2, (top + q1) / 2],
      [X2, (q2 + bottom) / 2],
    ],
  };
}
