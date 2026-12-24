/**
 * HollywoodBot (PLAN.md Phase 5). Decides from its own view only.
 *
 * - normal: judges cards with the contract solver: how many cards the hand
 *   still lacks (`missingCards`). Takes or buys the discard when it brings
 *   the contract closer (a buy only while the hand isn't too big, since the
 *   penalty card costs points), lays down as soon as it can, lays off every
 *   card it can, swaps jokers back when allowed, and throws a card the best
 *   partial contract doesn't use: one that pairs up with nothing, expensive
 *   first. Far from the contract (more than two cards short) it guesses like
 *   easy. Solver results are cached per hand.
 * - easy: the same flow with a cheap guess instead of the solver (cards that
 *   pair up with the hand are worth keeping), and it buys more carelessly.
 *
 * Both never take the discard two turns running (so the stock always gets
 * used and every round ends). Neither lays extra melds with the
 * `newMeldsAfterContract` house rule.
 */
import {
  asFace,
  type Card,
  type Contract,
  cardValue,
  extendMeld,
  isJoker,
  type Meld,
  type MeldRules,
  type MissingResult,
  missingCards,
  type NaturalFace,
} from "@cards/cardlib";
import type { Action, ActionDescriptor, CardId, Json, PlayerId, PlayerView } from "@cards/engine";
import {
  HOLLYWOOD_CONTRACTS,
  HOLLYWOOD_PENALTIES,
  HOLLYWOOD_ROUNDS,
  hollywoodCardsNeeded,
  hollywoodHand,
  hollywoodMeldRules,
} from "@cards/games";
import { findStep, isMove, randomAction, stepAction } from "./answers";
import { type Bot, botRng } from "./types";

export type HollywoodLevel = "easy" | "normal";

/** Hand size after which buying stops (the buy adds two cards). */
const BUY_LIMIT: Record<HollywoodLevel, number> = { easy: 14, normal: 12 };
/** Easy buys a card that pairs up with the hand this often (in 100). */
const EASY_BUY_CHANCE = 60;
/** The solver searches up to this many missing cards; beyond, "far away". */
const MAX_MISSING = 2;
/** Solver results remembered per bot (hands repeat between a buy question and the next turn). */
const CACHE_SIZE = 64;

/** What the bot reads from its view. */
interface Table {
  readonly player: PlayerId;
  readonly hand: Card[];
  readonly top: Card | undefined;
  readonly melds: readonly Meld[];
  readonly melded: boolean;
  readonly round: number;
  readonly contract: Contract;
  readonly rules: MeldRules;
}

const toCard = (c: { id: CardId; face: Json }): Card => ({ id: c.id, face: asFace(c.face) });

function readTable(view: PlayerView, player: PlayerId): Table {
  const rules = hollywoodMeldRules({ houseRule: (k: string) => view.houseRules[k] ?? null });
  const hand = (view.zones[hollywoodHand(player)]?.cards ?? []).flatMap((c) =>
    c ? [toCard(c)] : [],
  );
  const discard = view.zones["discard"]?.cards ?? [];
  const last = discard.at(-1);
  const melds = Object.values(view.zones)
    .filter((z) => z.id.startsWith("meld:"))
    .map((z) => z.data["layout"] as unknown as Meld);
  const melded = (view.extras["melded"] as Record<string, boolean> | undefined)?.[player] === true;
  const round = Math.min(Math.max(view.round, 1), HOLLYWOOD_ROUNDS);
  // Partial progress in round 6 is judged without the whole-hand demand (cheap and good enough).
  const contract = { ...(HOLLYWOOD_CONTRACTS[round - 1] as Contract), useAllCards: false };
  return {
    player,
    hand,
    top: last ? toCard(last) : undefined,
    melds,
    melded,
    round,
    contract,
    rules,
  };
}

const penalty = (c: Card) => cardValue(c.face, HOLLYWOOD_PENALTIES);

interface Solve {
  (t: Table, hand: readonly Card[]): MissingResult | null;
  /** The cached result for this hand, without searching (undefined if not cached). */
  peek(t: Table, hand: readonly Card[]): MissingResult | null | undefined;
}

/** `missingCards` with a small cache keyed by round and hand (the bot's own memory, not game state). */
function solver(): Solve {
  const cache = new Map<string, MissingResult | null>();
  const keyOf = (t: Table, hand: readonly Card[]) =>
    `${t.round}|${hand
      .map((c) => c.id)
      .sort()
      .join(",")}`;
  const solve = (t: Table, hand: readonly Card[]) => {
    const key = keyOf(t, hand);
    if (cache.has(key)) return cache.get(key) ?? null;
    const result = missingCards(hand, t.contract, t.rules, MAX_MISSING);
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value as string);
    cache.set(key, result);
    return result;
  };
  solve.peek = (t: Table, hand: readonly Card[]) => cache.get(keyOf(t, hand));
  return solve;
}

/** How well a card fits the rest of the hand, cheaply: same rank, or near in suit. */
function fit(card: Card, hand: readonly Card[]): number {
  if (isJoker(card.face)) return 99;
  const f = card.face as NaturalFace;
  let n = 0;
  for (const o of hand) {
    if (o.id === card.id || isJoker(o.face)) continue;
    const g = o.face as NaturalFace;
    if (g.rank === f.rank) n += 2;
    else if (g.suit === f.suit && Math.abs(g.rank - f.rank) <= 2) n += 1;
  }
  return n;
}

const fitsTable = (t: Table, card: Card) =>
  t.melds.some((m) => extendMeld(m, card, t.rules).length > 0);

/** Would this card take the place of a missing card in the solver's best partial contract? */
function fillsGap(best: MissingResult, card: Card): boolean {
  if (isJoker(card.face)) return best.missing > 0;
  const f = card.face as NaturalFace;
  return best.melds.some((m) =>
    m.cards.some(
      (p) => p.missing === true && p.rank === f.rank && (m.kind === "set" || p.suit === f.suit),
    ),
  );
}

/** Does taking this card (from the discard) help? */
function wants(solve: Solve, t: Table, card: Card, level: HollywoodLevel): boolean {
  if (t.melded) return fitsTable(t, card);
  if (isJoker(card.face)) return true;
  if (level === "easy") return fit(card, t.hand) >= 2;
  const best = solve(t, t.hand);
  // Far from the contract the solver can't tell: fall back to the cheap guess.
  if (!best) return fit(card, t.hand) >= 2;
  return best.missing > 0 && fillsGap(best, card);
}

/** The card to throw among the allowed ones. */
function chooseDiscard(
  solve: Solve,
  t: Table,
  allowed: readonly CardId[],
  level: HollywoodLevel,
): CardId {
  const cards = allowed.map((id) => t.hand.find((c) => c.id === id) as Card);
  const naturals = cards.filter((c) => !isJoker(c.face));
  const pool = naturals.length > 0 ? naturals : cards;
  const first = (list: readonly Card[], score: (c: Card) => number) =>
    ([...list].sort((a, b) => score(a) - score(b) || (a.id < b.id ? -1 : 1))[0] as Card).id;
  // Low score = throw: cards that pair up with the hand are kept, expensive ones go.
  const loose = (c: Card) => fit(c, t.hand) * 6 - penalty(c);
  if (t.melded) return first(pool, (c) => -penalty(c));
  if (level === "easy") return first(pool, (c) => fit(c, t.hand) * 100 - penalty(c));
  // Usually the hand is the one solved before drawing plus the drawn card: reuse that result.
  // A hand that was too far from the contract stays a guess (no spare cards known).
  let unused: readonly CardId[] | undefined;
  for (const drawn of t.hand) {
    const before = solve.peek(
      t,
      t.hand.filter((c) => c.id !== drawn.id),
    );
    if (before === undefined) continue;
    if (before === null) unused = [];
    else unused = fillsGap(before, drawn) ? before.unused : [...before.unused, drawn.id];
    break;
  }
  unused ??= solve(t, t.hand)?.unused ?? [];
  const spare = pool.filter((c) => (unused as readonly CardId[]).includes(c.id));
  return first(spare.length > 0 ? spare : pool, loose);
}

export function createHollywoodBot(level: HollywoodLevel, seed: string): Bot {
  const rng = botRng(seed);
  const solve = solver();
  /** Whether this bot took the discard on its last turn (bot memory, not game state). */
  let tookDiscard = false;
  return {
    name: `hollywood-${level}`,
    decide({ view, player, actions }): Action | null {
      const t = readTable(view, player);
      const step = (name: string, payload?: Json) => stepAction(player, name, payload);

      const buy = actions.find(
        (d): d is ActionDescriptor & { type: "react" } => d.type === "react",
      );
      if (buy) {
        const card = t.top;
        const roomy =
          t.hand.length < BUY_LIMIT[level] && t.hand.length < hollywoodCardsNeeded(t.round) + 5;
        let yes = card !== undefined && !t.melded && roomy && wants(solve, t, card, level);
        if (yes && level === "easy") yes = rng.int(100) < EASY_BUY_CHANCE;
        const answer = yes && buy.options.includes("buy") ? "buy" : "pass";
        return { type: "react", player, reaction: buy.reaction, answer };
      }

      if (findStep(actions, "drawStock") || findStep(actions, "takeDiscard")) {
        // Never take the discard two turns running: otherwise bots can pass the same cards
        // round the table forever without touching the stock, and the round never ends.
        const take =
          findStep(actions, "takeDiscard") !== undefined &&
          !tookDiscard &&
          t.top !== undefined &&
          wants(solve, t, t.top, level);
        tookDiscard = take || !findStep(actions, "drawStock");
        return tookDiscard ? step("takeDiscard", null) : step("drawStock", null);
      }

      const meld = findStep(actions, "meld");
      if (meld?.hint !== undefined) return step("meld", meld.hint);

      const layOff = findStep(actions, "layOff");
      if (layOff?.payloads && layOff.payloads.length > 0) {
        // The most expensive card first.
        const value = (p: Json) =>
          penalty(t.hand.find((c) => c.id === (p as { card: CardId }).card) as Card);
        const best = [...layOff.payloads].sort((a, b) => value(b) - value(a))[0] as Json;
        return step("layOff", best);
      }

      const swap = findStep(actions, "swapJoker");
      if (level === "normal" && swap?.payloads?.[0] !== undefined)
        return step("swapJoker", swap.payloads[0]);

      const discard = findStep(actions, "discard");
      if (discard?.payloads && discard.payloads.length > 0)
        return step("discard", chooseDiscard(solve, t, discard.payloads as CardId[], level));

      if (findStep(actions, "endTurn")) return step("endTurn", null);

      // Anything else (a prompt a later rule adds): a random legal move.
      const any = actions.find(isMove);
      return any ? randomAction(rng, player, any, view) : null;
    },
  };
}
