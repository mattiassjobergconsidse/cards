/**
 * Seat order helpers (PLAN.md §5.1.9), ported from brew and extended for card
 * games. Seats are clockwise; "left" is the next seat clockwise. Play goes
 * left unless the direction is reversed (direction −1): the turn-order
 * helpers take the direction, `leftOf`/`rightOf` are always geometric.
 */
import type { Direction, PlayerId } from "./types";

function seatIndex(seatOrder: readonly PlayerId[], player: PlayerId): number {
  const i = seatOrder.indexOf(player);
  if (i < 0) throw new RangeError(`unknown player ${player}`);
  return i;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** The player to the left (next clockwise). */
export function leftOf(seatOrder: readonly PlayerId[], player: PlayerId): PlayerId {
  return seatOrder[mod(seatIndex(seatOrder, player) + 1, seatOrder.length)] as PlayerId;
}

/** The player to the right (previous clockwise). */
export function rightOf(seatOrder: readonly PlayerId[], player: PlayerId): PlayerId {
  return seatOrder[mod(seatIndex(seatOrder, player) - 1, seatOrder.length)] as PlayerId;
}

/** The next seat in the direction of play. */
export function nextInDirection(
  seatOrder: readonly PlayerId[],
  player: PlayerId,
  direction: Direction = 1,
): PlayerId {
  return direction === 1 ? leftOf(seatOrder, player) : rightOf(seatOrder, player);
}

/** Everyone in play order, starting with `first`. */
export function turnOrder(
  seatOrder: readonly PlayerId[],
  first: PlayerId,
  direction: Direction = 1,
): PlayerId[] {
  const start = seatIndex(seatOrder, first);
  const n = seatOrder.length;
  return Array.from({ length: n }, (_, k) => seatOrder[mod(start + direction * k, n)] as PlayerId);
}

/**
 * How many seats after `from` the player `to` sits in the direction of play
 * (1 = next player, n−1 = the player before `from`, 0 = `from` itself).
 * Hollywood: "nearest in turn order".
 */
export function distanceAfter(
  seatOrder: readonly PlayerId[],
  from: PlayerId,
  to: PlayerId,
  direction: Direction = 1,
): number {
  return mod(direction * (seatIndex(seatOrder, to) - seatIndex(seatOrder, from)), seatOrder.length);
}

/** Of `candidates`, the one nearest after `from` in play order (undefined if none). */
export function nearestAfter(
  seatOrder: readonly PlayerId[],
  from: PlayerId,
  candidates: readonly PlayerId[],
  direction: Direction = 1,
): PlayerId | undefined {
  let best: PlayerId | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const c of candidates) {
    const d = distanceAfter(seatOrder, from, c, direction);
    if (d > 0 && d < bestDistance) {
      best = c;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * The next player after `from` in play order for whom `active` is true
 * (skipping players who are out). Undefined if nobody else is active.
 */
export function nextActive(
  seatOrder: readonly PlayerId[],
  from: PlayerId,
  active: (p: PlayerId) => boolean,
  direction: Direction = 1,
): PlayerId | undefined {
  return turnOrder(seatOrder, from, direction)
    .slice(1)
    .find((p) => active(p));
}
