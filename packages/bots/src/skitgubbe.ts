/**
 * SkitgubbeBot (PLAN.md Phase 14). Decides from its own view only.
 *
 * - normal: before the start it puts its strongest cards face up (10s, 2s,
 *   then high ranks), since those wait longest. In play it sheds its lowest
 *   ordinary rank, every copy at once, and keeps 10s and 2s for when it is
 *   stuck; a 10 comes early only on a big pile, which it would hate to take.
 *   On the last cards of hand plus face-up cards it plays its highest
 *   ordinary rank instead, so the next player has the hardest card to beat.
 *   Stuck, it turns a chance card before taking the pile; it never takes the
 *   pile while it could play.
 * - easy: before the start it is ready at once; in play it makes normal's
 *   choice half the time and any legal play the other half. It too never
 *   takes the pile while it could play.
 *
 * Face-down cards are played blind in their slot order (nothing to choose).
 *
 * Cycles: two players can pass the same cards back and forth for ever (each
 * beats the other's lead, the pile goes round). People notice and vary their
 * play; the bot remembers the positions it has decided in (its hand, its
 * face-up cards, the pile) and, meeting one again, plays at random instead.
 */
import { asFace, type NaturalFace } from "@cards/cardlib";
import type { Action, ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";
import { skitgubbeHand, skitgubbeUp, skitgubbeValue } from "@cards/games";
import { findStep, isMove, randomAction, stepAction } from "./answers";
import { type Bot, botRng, pick } from "./types";

export type SkitgubbeLevel = "easy" | "normal";

/** A pile at least this big is worth burning with a 10 even with other plays. */
const BIG_PILE = 6;
/** Positions remembered per bot for spotting cycles; the oldest are forgotten. */
const MEMORY = 512;

/** The position as far as this player's choice goes: own cards and the pile. */
function position(view: PlayerView, player: PlayerId): string {
  const ids = (zone: string) =>
    (view.zones[zone]?.cards ?? [])
      .flatMap((c) => (c ? [c.id] : []))
      .sort()
      .join(",");
  return `${ids(skitgubbeHand(player))}|${ids(skitgubbeUp(player))}|${(view.zones["pile"]?.cards ?? []).flatMap((c) => (c ? [c.id] : [])).join(",")}`;
}

/** The rank of every card the bot can see, by id. */
function ranks(view: PlayerView): Map<CardId, number> {
  const out = new Map<CardId, number>();
  for (const z of Object.values(view.zones))
    for (const c of z.cards)
      if (c && c.face !== null) out.set(c.id, (asFace(c.face) as NaturalFace).rank);
  return out;
}

const special = (rank: number, glass: boolean) =>
  rank === 10 || rank === 2 || (glass && rank === 7);

/** How much the bot wants to keep a card for later (higher keeps longer). */
function strength(rank: number): number {
  if (rank === 10) return 30;
  if (rank === 2) return 20;
  return skitgubbeValue(rank);
}

function chooseSwap(
  view: PlayerView,
  player: PlayerId,
  d: ActionDescriptor,
  r: Map<CardId, number>,
) {
  if (d.type !== "step" || !d.payloads) return null;
  const hand = (view.zones[skitgubbeHand(player)]?.cards ?? []).flatMap((c) => (c ? [c.id] : []));
  const up = (view.zones[skitgubbeUp(player)]?.cards ?? []).flatMap((c) => (c ? [c.id] : []));
  const s = (id: CardId) => strength(r.get(id) ?? 0);
  const bestHand = hand.reduce<CardId | null>(
    (b, id) => (b === null || s(id) > s(b) ? id : b),
    null,
  );
  const worstUp = up.reduce<CardId | null>((b, id) => (b === null || s(id) < s(b) ? id : b), null);
  if (bestHand === null || worstUp === null || s(bestHand) <= s(worstUp)) return null;
  const payload = d.payloads.find((p) => Array.isArray(p) && p[0] === bestHand && p[1] === worstUp);
  return payload === undefined ? null : stepAction(player, "swap", payload);
}

function choosePlay(
  view: PlayerView,
  player: PlayerId,
  plays: readonly Json[],
  r: Map<CardId, number>,
): Json {
  const glass = view.houseRules["sevenSpecial"] === true;
  const rankOfPlay = (p: Json) => r.get((p as CardId[])[0] as CardId) ?? 0;
  const size = (p: Json) => (p as CardId[]).length;
  const pileSize = view.zones["pile"]?.cards.length ?? 0;
  const stock = view.zones["stock"]?.cards.length ?? 0;
  const left =
    (view.zones[skitgubbeHand(player)]?.cards.length ?? 0) +
    (stock === 0 ? (view.zones[skitgubbeUp(player)]?.cards.length ?? 0) : 0);
  const ordinary = plays.filter((p) => !special(rankOfPlay(p), glass));
  const tens = plays.filter((p) => rankOfPlay(p) === 10);
  if (tens.length > 0 && pileSize >= BIG_PILE)
    return tens.reduce((a, b) => (size(a) <= size(b) ? a : b));
  if (ordinary.length > 0) {
    // Most cards of a rank first; then the lowest rank, or near the end the highest.
    const endgame = stock === 0 && left <= 3;
    const better = (a: Json, b: Json) => {
      if (size(a) !== size(b)) return size(a) > size(b);
      const va = skitgubbeValue(rankOfPlay(a));
      const vb = skitgubbeValue(rankOfPlay(b));
      return endgame ? va > vb : va < vb;
    };
    return ordinary.reduce((a, b) => (better(b, a) ? b : a));
  }
  // Only specials: a 2 before a glass 7 before a 10, one card at a time.
  const order = (p: Json) => ({ 2: 0, 7: 1, 10: 2 })[rankOfPlay(p) as 2 | 7 | 10] ?? 3;
  return plays.reduce((a, b) =>
    order(b) < order(a) || (order(b) === order(a) && size(b) < size(a)) ? b : a,
  );
}

export function createSkitgubbeBot(level: SkitgubbeLevel, seed: string): Bot {
  const rng = botRng(seed);
  const seen = new Set<string>();
  /** True when this position came up before (and remembers it). */
  const repeated = (view: PlayerView, player: PlayerId): boolean => {
    const key = position(view, player);
    if (seen.has(key)) return true;
    if (seen.size >= MEMORY) seen.delete(seen.values().next().value as string);
    seen.add(key);
    return false;
  };
  return {
    name: `skitgubbe-${level}`,
    decide({ view, player, actions }): Action | null {
      const r = ranks(view);
      const swap = findStep(actions, "swap");
      if (findStep(actions, "ready")) {
        const move = level === "normal" && swap ? chooseSwap(view, player, swap, r) : null;
        return move ?? stepAction(player, "ready", null);
      }
      const play = findStep(actions, "play");
      if (play?.payloads && play.payloads.length > 0) {
        const smart = !repeated(view, player) && (level === "normal" || rng.int(2) === 0);
        const payload = smart
          ? choosePlay(view, player, play.payloads, r)
          : pick(rng, play.payloads);
        return stepAction(player, "play", payload ?? null);
      }
      const blind = findStep(actions, "playBlind");
      if (blind?.payloads?.[0] !== undefined)
        return stepAction(player, "playBlind", blind.payloads[0]);
      if (findStep(actions, "chance")) return stepAction(player, "chance", null);
      if (findStep(actions, "pickUp")) return stepAction(player, "pickUp", null);
      // Anything else (a prompt, a host step): any legal move.
      const d = pick(rng, actions.filter(isMove));
      return d ? randomAction(rng, player, d, view) : null;
    },
  };
}
