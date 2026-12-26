/**
 * VandattaBot (PLAN.md Phase 14b). Decides from its own view only.
 *
 * - normal: goes out when it can. Otherwise an ace with its follow-up (the
 *   others draw, and 15 points leave the hand), then a joker (25 points),
 *   then the ordinary play that sheds the most points, ending on the suit it
 *   holds most of. Eights wait until nothing else fits; then it names its
 *   longest suit. It always says lappen (and varning), and never draws while
 *   it could play.
 * - easy: any legal play (an 8 only every other time it has a choice), the
 *   suit at random; it forgets the call one time in four.
 *
 * Both draw when nothing fits, and pass when they may.
 */
import { asFace, isJoker, type StandardFace, type Suit } from "@cards/cardlib";
import type { Action, CardId, Json, PlayerView } from "@cards/engine";
import { type VandattaPlay, vandattaHand, vandattaPoints } from "@cards/games";
import { findStep, stepAction } from "./answers";
import { type Bot, botRng, pick } from "./types";

export type VandattaLevel = "easy" | "normal";

function facesOf(view: PlayerView): Map<CardId, StandardFace> {
  const out = new Map<CardId, StandardFace>();
  for (const z of Object.values(view.zones))
    for (const c of z.cards) if (c && c.face !== null) out.set(c.id, asFace(c.face));
  return out;
}

const kind = (f: StandardFace | undefined) =>
  !f
    ? "ordinary"
    : isJoker(f)
      ? "joker"
      : f.rank === 8
        ? "eight"
        : f.rank === 1
          ? "ace"
          : "ordinary";

export function createVandattaBot(level: VandattaLevel, seed: string): Bot {
  const rng = botRng(seed);
  return {
    name: `vandatta-${level}`,
    decide({ view, player, actions }): Action | null {
      const play = findStep(actions, "play");
      const options = (play?.payloads ?? []) as unknown as VandattaPlay[];
      if (options.length > 0) {
        const faces = facesOf(view);
        const handIds = (view.zones[vandattaHand(player)]?.cards ?? []).flatMap((c) =>
          c ? [c.id] : [],
        );
        const scoring = view.houseRules["scoring"] ?? "owner";
        const value = (o: VandattaPlay) =>
          o.cards.reduce((sum, id) => {
            const f = faces.get(id);
            return sum + (f ? vandattaPoints(f, scoring) : 0);
          }, 0);
        // How many cards of each suit stay in hand after a play (eights not counted).
        const suitsLeft = (o: VandattaPlay) => {
          const count = new Map<Suit, number>();
          for (const id of handIds) {
            if (o.cards.includes(id)) continue;
            const f = faces.get(id);
            if (f && !isJoker(f) && f.rank !== 8) count.set(f.suit, (count.get(f.suit) ?? 0) + 1);
          }
          return count;
        };
        const lastSuit = (o: VandattaPlay): Suit | null => {
          if (o.suit) return o.suit;
          const f = faces.get(o.cards.at(-1) as CardId);
          return f && !isJoker(f) ? f.suit : null;
        };
        const firstKind = (o: VandattaPlay) => kind(faces.get(o.cards[0] as CardId));
        let pool = options;
        if (level === "normal") {
          const called = pool.filter((o) => o.call);
          // Same play said with the call, where a call is due.
          const withCall = pool.filter(
            (o) =>
              o.call || !called.some((c) => c.cards.join() === o.cards.join() && c.suit === o.suit),
          );
          pool = withCall;
          const out = pool.find((o) => o.cards.length === handIds.length);
          const score = (o: VandattaPlay) => {
            if (o.cards.length === handIds.length) return 1e6;
            const k = firstKind(o);
            const tier = k === "ace" ? 3 : k === "joker" ? 2 : k === "ordinary" ? 1 : 0;
            const s = lastSuit(o);
            const keep = s ? (suitsLeft(o).get(s) ?? 0) : 0;
            return tier * 10_000 + value(o) * 10 + keep;
          };
          const best = out ?? pool.reduce((a, b) => (score(b) > score(a) ? b : a));
          return stepAction(player, "play", best as unknown as Json);
        }
        // Easy: any play; an 8 only every other time there is a choice; forgets calls 1 in 4.
        const notEight = pool.filter((o) => firstKind(o) !== "eight");
        if (notEight.length > 0 && rng.int(2) === 0) pool = notEight;
        const chosen = pick(rng, pool) as VandattaPlay;
        const forget = rng.int(4) === 0;
        const twin = options.find(
          (o) =>
            o.cards.join() === chosen.cards.join() && o.suit === chosen.suit && o.call === !forget,
        );
        return stepAction(player, "play", (twin ?? chosen) as unknown as Json);
      }
      if (findStep(actions, "draw")) return stepAction(player, "draw", null);
      if (findStep(actions, "pass")) return stepAction(player, "pass", null);
      return null;
    },
  };
}
