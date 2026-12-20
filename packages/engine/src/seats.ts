/**
 * Seat order helpers (PLAN.md §5.1.9), ported from brew and extended for card
 * games. Seats are clockwise; "left" is the next seat clockwise, which is also
 * the direction of play.
 */
import type { PlayerId } from "./types";

function seatIndex(seatOrder: readonly PlayerId[], player: PlayerId): number {
  const i = seatOrder.indexOf(player);
  if (i < 0) throw new RangeError(`unknown player ${player}`);
  return i;
}

/** The player to the left (next clockwise). */
export function leftOf(seatOrder: readonly PlayerId[], player: PlayerId): PlayerId {
  const n = seatOrder.length;
  return seatOrder[(seatIndex(seatOrder, player) + 1) % n] as PlayerId;
}

/** The player to the right (previous clockwise). */
export function rightOf(seatOrder: readonly PlayerId[], player: PlayerId): PlayerId {
  const n = seatOrder.length;
  return seatOrder[(seatIndex(seatOrder, player) - 1 + n) % n] as PlayerId;
}

/** Everyone in play order, starting with `first`. */
export function turnOrder(seatOrder: readonly PlayerId[], first: PlayerId): PlayerId[] {
  const start = seatIndex(seatOrder, first);
  const n = seatOrder.length;
  return Array.from({ length: n }, (_, k) => seatOrder[(start + k) % n] as PlayerId);
}

/**
 * How many seats after `from` the player `to` sits (1 = next player, n−1 = the
 * player before `from`, 0 = `from` itself). Hollywood: "nearest in turn order".
 */
export function distanceAfter(
  seatOrder: readonly PlayerId[],
  from: PlayerId,
  to: PlayerId,
): number {
  const n = seatOrder.length;
  return (seatIndex(seatOrder, to) - seatIndex(seatOrder, from) + n) % n;
}

/** Of `candidates`, the one nearest after `from` in play order (undefined if none). */
export function nearestAfter(
  seatOrder: readonly PlayerId[],
  from: PlayerId,
  candidates: readonly PlayerId[],
): PlayerId | undefined {
  let best: PlayerId | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const c of candidates) {
    const d = distanceAfter(seatOrder, from, c);
    if (d > 0 && d < bestDistance) {
      best = c;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * The next player after `from` for whom `active` is true (skipping players who
 * have finished). Undefined if nobody else is active.
 */
export function nextActive(
  seatOrder: readonly PlayerId[],
  from: PlayerId,
  active: (p: PlayerId) => boolean,
): PlayerId | undefined {
  return turnOrder(seatOrder, from)
    .slice(1)
    .find((p) => active(p));
}
