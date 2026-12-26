/**
 * PlumpBot (PLAN.md Phase 14d). Decides from its own view only.
 *
 * - normal: bids the tricks its hand should take (aces, kings in a suit of
 *   two or more, queens in three or more, fewer with more players, plus long
 *   suits), the nearest allowed number. In play it tries to win while it
 *   still needs tricks (the cheapest winning card when last, the highest
 *   otherwise; leading high) and to lose once it has its bid (the highest
 *   card that doesn't win; leading low). In the forehead deal it bids 1 when
 *   the cards it sees are low; blind, it bids 0.
 * - easy: bids one off its estimate now and then, and plays a random card
 *   half the time.
 */
import { asFace, type NaturalFace } from "@cards/cardlib";
import type { Action, CardId, Json, PlayerId, PlayerView } from "@cards/engine";
import { plumpHand } from "@cards/games";
import { findStep, stepAction } from "./answers";
import { type Bot, botRng, pick } from "./types";

export type PlumpLevel = "easy" | "normal";

const high = (f: NaturalFace) => (f.rank === 1 ? 14 : f.rank);

type Card = { id: CardId; face: NaturalFace | null };

function handOf(view: PlayerView, p: PlayerId): Card[] {
  return (view.zones[plumpHand(p)]?.cards ?? []).flatMap((c) =>
    c ? [{ id: c.id, face: c.face === null ? null : (asFace(c.face) as NaturalFace) }] : [],
  );
}

/** How many tricks this hand should take (normal). */
export function estimate(view: PlayerView, player: PlayerId): number {
  const mine = handOf(view, player);
  const n = view.seatOrder.length;
  const unseen =
    (view.zones[plumpHand(player)]?.count ?? 0) > 0 && mine.every((c) => c.face === null);
  if (unseen) {
    // Forehead: bid 1 when every card I can see is low; blind: nothing to go on.
    const seen = view.seatOrder
      .filter((p) => p !== player)
      .flatMap((p) => handOf(view, p))
      .flatMap((c) => (c.face ? [high(c.face)] : []));
    if (seen.length === 0) return 0;
    return Math.max(...seen) <= 9 ? 1 : 0;
  }
  const faces = mine.flatMap((c) => (c.face ? [c.face] : []));
  const length = (s: string) => faces.filter((f) => f.suit === s).length;
  const scale = Math.min(1, 4 / n);
  let tricks = 0;
  for (const f of faces) {
    const len = length(f.suit);
    const h = high(f);
    if (h === 14) tricks += 0.95;
    else if (h === 13) tricks += (len >= 2 ? 0.7 : 0.35) * scale;
    else if (h === 12) tricks += (len >= 3 ? 0.45 : 0.15) * scale;
    else if (h === 11) tricks += (len >= 4 ? 0.3 : 0.05) * scale;
  }
  for (const s of ["S", "H", "D", "C"]) tricks += Math.max(0, length(s) - 4) * 0.5 * scale;
  return Math.max(0, Math.min(faces.length, Math.round(tricks)));
}

/** The allowed bid nearest `want` (the lower one on a tie). */
const nearest = (options: readonly number[], want: number): number =>
  [...options].sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b)[0] ?? 0;

type Played = { player: PlayerId; card: Json };

/** The card to play (normal). */
function choosePlay(view: PlayerView, player: PlayerId, options: readonly CardId[]): CardId {
  const extras = view.extras as Record<string, Json>;
  const bids = (extras["bids"] ?? {}) as Record<string, number>;
  const tricks = (extras["tricks"] ?? {}) as Record<string, number>;
  const plays = ((extras["plays"] ?? []) as unknown as Played[]).map(
    (p) => asFace(p.card) as NaturalFace,
  );
  const need = (bids[player] ?? 0) - (tricks[player] ?? 0);
  const mine = handOf(view, player).filter((c) => options.includes(c.id));
  const known = mine.filter((c): c is { id: CardId; face: NaturalFace } => c.face !== null);
  if (known.length === 0) return options[0] as CardId;
  const byHigh = [...known].sort((a, b) => high(a.face) - high(b.face));
  const lowest = byHigh[0] as (typeof byHigh)[number];
  const highest = byHigh.at(-1) as (typeof byHigh)[number];
  if (plays.length === 0) return (need > 0 ? highest : lowest).id;
  const led = (plays[0] as NaturalFace).suit;
  const best = Math.max(...plays.filter((f) => f.suit === led).map(high));
  const wins = (f: NaturalFace) => f.suit === led && high(f) > best;
  const winners = byHigh.filter((c) => wins(c.face));
  const losers = byHigh.filter((c) => !wins(c.face));
  const last = plays.length === view.seatOrder.length - 1;
  if (need > 0) {
    if (winners.length > 0) return (last ? winners[0] : winners.at(-1))?.id as CardId;
    return lowest.id;
  }
  if (losers.length > 0) return (losers.at(-1) as (typeof losers)[number]).id;
  return highest.id;
}

export function createPlumpBot(level: PlumpLevel, seed: string): Bot {
  const rng = botRng(seed);
  return {
    name: `plump-${level}`,
    decide({ view, player, actions }): Action | null {
      const wobble = () => (level === "easy" && rng.int(3) === 0 ? (rng.int(2) === 0 ? -1 : 1) : 0);
      const commit = actions.find((a) => a.type === "commit");
      if (commit?.type === "commit") {
        const options = (commit.payloads ?? []) as number[];
        return {
          type: "commit",
          player,
          payload: nearest(options, estimate(view, player) + wobble()),
        };
      }
      const bid = findStep(actions, "bid");
      if (bid) {
        const options = (bid.payloads ?? []) as number[];
        if (options.length === 0) return null;
        return stepAction(player, "bid", nearest(options, estimate(view, player) + wobble()));
      }
      const play = findStep(actions, "play");
      const options = (play?.payloads ?? []) as CardId[];
      if (options.length === 0) return null;
      if (level === "easy" && rng.int(2) === 0)
        return stepAction(player, "play", pick(rng, options) as CardId);
      return stepAction(player, "play", choosePlay(view, player, options));
    },
  };
}
