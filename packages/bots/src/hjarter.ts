/**
 * HjarterBot (PLAN.md Phase 14c). Decides from its own view only.
 *
 * - normal: passes the queen of spades, the ace and king of spades (unless it
 *   holds the queen itself, when it keeps them as cover), then high hearts
 *   and high cards. In play it judges each legal play by whether it would end
 *   up winning the trick and what that would cost: it ducks under the
 *   winning card, dumps the queen and high hearts when it can't follow, and
 *   leads low. When one opponent has taken every point so far (16 or more),
 *   it takes a point itself to stop the moon.
 * - easy: passes its three highest cards; plays normal's choice half the
 *   time and any legal play otherwise.
 */
import { asFace, type NaturalFace } from "@cards/cardlib";
import type { Action, CardId, Json, PlayerId, PlayerView } from "@cards/engine";
import { hjarterHand, hjarterPoints } from "@cards/games";
import { findStep, stepAction } from "./answers";
import { type Bot, botRng, pick } from "./types";

export type HjarterLevel = "easy" | "normal";

const high = (f: NaturalFace) => (f.rank === 1 ? 14 : f.rank);
const isQueen = (f: NaturalFace) => f.suit === "S" && f.rank === 12;

function facesOf(view: PlayerView): Map<CardId, NaturalFace> {
  const out = new Map<CardId, NaturalFace>();
  for (const z of Object.values(view.zones))
    for (const c of z.cards) if (c && c.face !== null) out.set(c.id, asFace(c.face) as NaturalFace);
  return out;
}

/** How much a card is worth getting rid of (higher = sooner). */
function danger(f: NaturalFace, holdsQueen: boolean): number {
  if (isQueen(f)) return 100;
  if (f.suit === "S" && high(f) > 12 && !holdsQueen) return 80;
  if (f.suit === "H") return 40 + high(f);
  return high(f);
}

/** The three cards to pass (normal). */
function choosePass(view: PlayerView, player: PlayerId, faces: Map<CardId, NaturalFace>): CardId[] {
  const ids = (view.zones[hjarterHand(player)]?.cards ?? []).flatMap((c) => (c ? [c.id] : []));
  const holdsQueen = ids.some((id) => {
    const f = faces.get(id);
    return f ? isQueen(f) : false;
  });
  const score = (id: CardId) => {
    const f = faces.get(id) as NaturalFace;
    return danger(f, holdsQueen);
  };
  return [...ids].sort((a, b) => score(b) - score(a)).slice(0, 3);
}

type Played = { player: PlayerId; cards: NaturalFace[] };

/** A play's cost: higher is worse. */
function cost(
  view: PlayerView,
  player: PlayerId,
  option: readonly CardId[],
  faces: Map<CardId, NaturalFace>,
  stopMoon: boolean,
): number {
  const extras = view.extras as Record<string, Json>;
  const plays = (extras["plays"] ?? []) as unknown as Played[];
  const mine = option.map((id) => faces.get(id) as NaturalFace);
  const all = [...plays.flatMap((p) => p.cards), ...mine];
  const led = plays[0]?.cards[0]?.suit ?? mine[0]?.suit;
  const bestOthers = Math.max(
    0,
    ...plays
      .flatMap((p) => p.cards)
      .filter((f) => f.suit === led)
      .map(high),
  );
  const bestMine = Math.max(0, ...mine.filter((f) => f.suit === led).map(high));
  const playersLeft = view.seatOrder.length - plays.length - 1;
  const winsNow = bestMine > bestOthers;
  const points = all.reduce((s, f) => s + hjarterPoints(f), 0);
  const holdsQueen = [...faces.entries()].some(
    ([id, f]) => isQueen(f) && view.zones[hjarterHand(player)]?.cards.some((c) => c?.id === id),
  );
  const dump = mine.reduce((s, f) => s + danger(f, holdsQueen), 0);
  if (stopMoon) return winsNow && points > 0 ? -1000 + points : 100 - dump;
  if (plays.length === 0) {
    // Leading: low cards, no hearts if avoidable, no spade lead with the queen in hand.
    const f = mine[0] as NaturalFace;
    return high(f) + (f.suit === "H" ? 20 : 0) + (f.suit === "S" && holdsQueen ? 30 : 0);
  }
  if (!winsNow) return -dump; // Ducking or throwing off: get rid of the worst.
  // Winning: bad with points (or when others may still add them), less bad when last.
  const risk = points * 20 + (playersLeft > 0 ? 15 : 0);
  return risk - (playersLeft === 0 && points === 0 ? dump : 0) + bestMine;
}

export function createHjarterBot(level: HjarterLevel, seed: string): Bot {
  const rng = botRng(seed);
  return {
    name: `hjarter-${level}`,
    decide({ view, player, actions }): Action | null {
      const faces = facesOf(view);
      const commit = actions.find((a) => a.type === "commit");
      if (commit?.type === "commit") {
        const cards =
          level === "normal" ? choosePass(view, player, faces) : ((commit.hint ?? []) as CardId[]);
        return { type: "commit", player, payload: cards as unknown as Json };
      }
      const play = findStep(actions, "play");
      const options = (play?.payloads ?? []) as unknown as CardId[][];
      if (options.length === 0) return null;
      if (level === "easy" && rng.int(2) === 0)
        return stepAction(player, "play", (pick(rng, options) ?? null) as unknown as Json);
      // Moon watch: one opponent holds every point taken so far, and plenty of them.
      const pts = ((view.extras as Record<string, Json>)["points"] ?? {}) as Record<string, number>;
      const takenSoFar = Object.values(pts).reduce((a, b) => a + b, 0);
      const leader = Object.entries(pts).find(([, v]) => v === takenSoFar)?.[0];
      const stopMoon = takenSoFar >= 16 && leader !== undefined && leader !== player;
      const best = options.reduce((a, b) =>
        cost(view, player, b, faces, stopMoon) < cost(view, player, a, faces, stopMoon) ? b : a,
      );
      return stepAction(player, "play", best as unknown as Json);
    },
  };
}
