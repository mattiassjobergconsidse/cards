/**
 * ByggkasinoBot (PLAN.md Phase 14f). Decides from its own view only.
 *
 * - normal: takes the most valuable cards it can (the 10 of diamonds, the 2
 *   of spades, aces, spades, many cards, a sweep); with nothing worth taking
 *   it builds when it can (keeping the card to take the build), otherwise it
 *   lays out its least valuable card.
 * - easy: makes normal's choice half the time and a random legal move
 *   otherwise.
 */
import { asFace, type NaturalFace } from "@cards/cardlib";
import type { Action, Json, PlayerView } from "@cards/engine";
import type { ByggkasinoBuild, ByggkasinoTake } from "@cards/games";
import { findStep, stepAction } from "./answers";
import { type Bot, botRng, pick } from "./types";

export type ByggkasinoLevel = "easy" | "normal";

/** How much a card is worth having in your pile. */
export function worth(f: NaturalFace): number {
  if (f.suit === "D" && f.rank === 10) return 2.2;
  if (f.suit === "S" && f.rank === 2) return 1.2;
  if (f.rank === 1) return 1.1;
  return 0.1 + (f.suit === "S" ? 0.25 : 0);
}

function facesIn(view: PlayerView, zone: string): Map<string, NaturalFace> {
  const out = new Map<string, NaturalFace>();
  for (const c of view.zones[zone]?.cards ?? [])
    if (c && c.face !== null) out.set(c.id, asFace(c.face) as NaturalFace);
  return out;
}

/** The value of a take: what it brings home, plus a sweep. */
function takeValue(view: PlayerView, player: string, m: ByggkasinoTake): number {
  const mine = facesIn(view, `hand:${player}`);
  const table = facesIn(view, "table");
  let v = worth(mine.get(m.card) as NaturalFace);
  for (const id of m.items) {
    if (view.zones[id]) for (const f of facesIn(view, id).values()) v += worth(f);
    else v += worth(table.get(id) as NaturalFace);
  }
  const builds = ((view.extras as Record<string, Json>)["builds"] ?? []) as unknown as {
    id: string;
  }[];
  const left = table.size + builds.length - m.items.length;
  return v + (left === 0 ? 1.5 : 0);
}

export function createByggkasinoBot(level: ByggkasinoLevel, seed: string): Bot {
  const rng = botRng(seed);
  return {
    name: `byggkasino-${level}`,
    decide({ view, player, actions }): Action | null {
      const takes = (findStep(actions, "take")?.payloads ?? []) as unknown as ByggkasinoTake[];
      const builds = (findStep(actions, "build")?.payloads ?? []) as unknown as ByggkasinoBuild[];
      const lays = (findStep(actions, "lay")?.payloads ?? []) as string[];
      if (takes.length + builds.length + lays.length === 0) return null;
      if (level === "easy" && rng.int(2) === 0) {
        const all: [string, Json][] = [
          ...takes.map((t): [string, Json] => ["take", t as unknown as Json]),
          ...builds.map((b): [string, Json] => ["build", b as unknown as Json]),
          ...lays.map((l): [string, Json] => ["lay", l]),
        ];
        const [name, payload] = pick(rng, all) as [string, Json];
        return stepAction(player, name, payload);
      }
      if (takes.length > 0) {
        const best = takes.reduce((a, b) =>
          takeValue(view, player, b) > takeValue(view, player, a) ? b : a,
        );
        return stepAction(player, "take", best as unknown as Json);
      }
      if (builds.length > 0) {
        // The build that gathers the most cards, then the highest value.
        const best = builds.reduce((a, b) =>
          b.cards.length > a.cards.length ||
          (b.cards.length === a.cards.length && b.value > a.value)
            ? b
            : a,
        );
        return stepAction(player, "build", best as unknown as Json);
      }
      const mine = facesIn(view, `hand:${player}`);
      const cheapest = lays.reduce((a, b) =>
        worth(mine.get(b) as NaturalFace) < worth(mine.get(a) as NaturalFace) ? b : a,
      );
      return stepAction(player, "lay", cheapest);
    },
  };
}
