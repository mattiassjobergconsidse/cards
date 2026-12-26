/**
 * TrettioettBot (PLAN.md Phase 14e). Decides from its own view only.
 *
 * - normal: takes the top of the discard pile when it makes the hand better,
 *   otherwise draws from the stock; throws the card that leaves the best
 *   three (the lowest card when that is equal). It knocks with a strong hand:
 *   27 or more while the stock is full, less as it runs down, 2 more when a
 *   loss would put it out.
 * - easy: draws from either at random half the time, knocks with 21 or more
 *   now and then, and throws a random card half the time.
 */
import { asFace, type NaturalFace } from "@cards/cardlib";
import type { Action, CardId, Json, PlayerView } from "@cards/engine";
import { trettioettCardValue, trettioettHand, trettioettHandValue } from "@cards/games";
import { findStep, stepAction } from "./answers";
import { type Bot, botRng, pick } from "./types";

export type TrettioettLevel = "easy" | "normal";

type Card = { id: CardId; face: NaturalFace };

function cardsIn(view: PlayerView, zone: string): Card[] {
  return (view.zones[zone]?.cards ?? []).flatMap((c) =>
    c && c.face !== null ? [{ id: c.id, face: asFace(c.face) as NaturalFace }] : [],
  );
}

/** The card to throw: the one that leaves the best three; the lowest on a tie. */
function bestDiscard(hand: readonly Card[], allowed: readonly CardId[], triple: number): CardId {
  let best: { id: CardId; value: number; low: number } | null = null;
  for (const c of hand) {
    if (!allowed.includes(c.id)) continue;
    const rest = hand.filter((x) => x.id !== c.id).map((x) => x.face);
    const value = trettioettHandValue(rest, triple);
    const low = trettioettCardValue(c.face);
    if (!best || value > best.value || (value === best.value && low < best.low))
      best = { id: c.id, value, low };
  }
  return (best as { id: CardId }).id;
}

/** The knock threshold (normal): lower as the stock runs down, higher on the brink. */
function knockAt(view: PlayerView, player: string): number {
  const stock = view.zones["stock"]?.count ?? 0;
  const base = stock > 30 ? 27 : stock > 15 ? 25 : 23;
  const score = view.players[player]?.score ?? 0;
  return base + (score <= 1 ? 2 : 0);
}

export function createTrettioettBot(level: TrettioettLevel, seed: string): Bot {
  const rng = botRng(seed);
  return {
    name: `trettioett-${level}`,
    decide({ view, player, actions }): Action | null {
      const extras = view.extras as Record<string, Json>;
      const triple = (extras["triple"] as number | undefined) ?? 30;
      const hand = cardsIn(view, trettioettHand(player));
      const discardStep = findStep(actions, "discard");
      if (discardStep) {
        const allowed = (discardStep.payloads ?? []) as CardId[];
        if (allowed.length === 0) return null;
        const id =
          level === "easy" && rng.int(2) === 0
            ? (pick(rng, allowed) as CardId)
            : bestDiscard(hand, allowed, triple);
        return stepAction(player, "discard", id);
      }
      const draw = findStep(actions, "draw");
      const from = (draw?.payloads ?? []) as string[];
      const value = trettioettHandValue(
        hand.map((c) => c.face),
        triple,
      );
      if (findStep(actions, "knock")) {
        const knock =
          level === "normal" ? value >= knockAt(view, player) : value >= 21 && rng.int(3) === 0;
        if (knock) return stepAction(player, "knock", null);
      }
      if (from.length === 0) return null;
      if (level === "easy" && rng.int(2) === 0)
        return stepAction(player, "draw", pick(rng, from) as string);
      const top = cardsIn(view, "discard").at(-1);
      if (top && from.includes("discard")) {
        // With the pile's top card in hand, it can't be thrown back: keep it.
        const withTop = Math.max(
          ...hand.map((c) =>
            trettioettHandValue(
              [...hand.filter((x) => x.id !== c.id).map((x) => x.face), top.face],
              triple,
            ),
          ),
        );
        if (withTop > value || !from.includes("stock"))
          return stepAction(player, "draw", "discard");
      }
      return stepAction(player, "draw", from.includes("stock") ? "stock" : (from[0] as string));
    },
  };
}
