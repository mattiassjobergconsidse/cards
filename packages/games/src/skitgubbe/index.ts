/**
 * Skitgubbe (Vändtia) for 2–4 players: docs/rules/skitgubbe/RULES_SPEC.md.
 * Rule IDs (R-SG-…) and house-rule keys refer to that spec and OPEN_QUESTIONS.md.
 *
 * Zones: `stock` (hidden), `pile` (public, or top card only), `burned`
 * (hidden: cards out of the game, count shown), and per player `hand:<p>`
 * (owner), `up:<p>` (public face-up table cards) and `down:<p>` (blind:
 * nobody sees them, not even their owner).
 *
 * One game is one deal (`rounds: 1`): players finish one by one; the last
 * one holding cards is the skitgubbe.
 */
import { asFace, type NaturalFace, standardDeck } from "@cards/cardlib";
import {
  type ActionDescriptor,
  type CardId,
  type GameModule,
  type Json,
  type PlayerId,
  type ReadContext,
  RuleViolation,
  type StepContext,
  type StepDef,
} from "@cards/engine";
import { HOUSE_RULES } from "./data/houseRules";

export const SKITGUBBE = "skitgubbe";
export const hand = (p: PlayerId) => `hand:${p}`;
export const up = (p: PlayerId) => `up:${p}`;
export const down = (p: PlayerId) => `down:${p}`;
const STOCK = "stock";
const PILE = "pile";
const BURNED = "burned";
/** Cards in hand to draw up to while the stock lasts (R-SG-DRAW). */
export const HAND_SIZE = 3;

// ── Ranks (R-SG-RANK) ─────────────────────────────────────────────────────────

const rankOf = (ctx: ReadContext, id: CardId): number => (asFace(ctx.face(id)) as NaturalFace).rank;
/** Order for beating: 2 lowest, 3–9, (10 only as a starting card), J, Q, K, A highest. */
export const value = (rank: number): number => (rank === 1 ? 14 : rank);
/** 10 and 2 may be played on anything (R-SG-TEN, R-SG-TWO). */
const isWild = (rank: number) => rank === 10 || rank === 2;

/**
 * The value a play must reach (equal or higher), or 0 when anything goes:
 * an empty pile, a 2 on top; with `sevenSpecial`, a 7 is glass and the card
 * under it counts (R-SG-SEVEN). A starting 10 ranks as 10 (R-SG-START).
 */
export function mustBeat(ctx: ReadContext): number {
  const pile = ctx.cards(PILE);
  let i = pile.length - 1;
  if (ctx.houseRule("sevenSpecial") === true)
    while (i >= 0 && rankOf(ctx, pile[i] as CardId) === 7) i--;
  if (i < 0) return 0;
  const r = rankOf(ctx, pile[i] as CardId);
  return r === 2 ? 0 : value(r);
}

const canPlayRank = (ctx: ReadContext, rank: number) =>
  isWild(rank) ||
  (rank === 7 && ctx.houseRule("sevenSpecial") === true) ||
  value(rank) >= mustBeat(ctx);

// ── Where a player plays from (R-SG-SOURCES) ─────────────────────────────────

export type Source = "hand" | "up" | "down" | "none";

export function sourceOf(ctx: ReadContext, p: PlayerId): Source {
  if (ctx.cards(hand(p)).length > 0) return "hand";
  if (ctx.cards(STOCK).length > 0) return "hand"; // Draws back up first (can't really happen).
  if (ctx.cards(up(p)).length > 0) return "up";
  if (ctx.cards(down(p)).length > 0) return "down";
  return "none";
}

/** The cards whose faces a player picks from now (hand, or face-up; with `mixHandAndTable` both). */
function visibleChoices(ctx: ReadContext, p: PlayerId): CardId[] {
  const src = sourceOf(ctx, p);
  if (src === "hand") {
    const mix = ctx.houseRule("mixHandAndTable") === true && ctx.cards(STOCK).length === 0;
    return [...ctx.cards(hand(p)), ...(mix ? ctx.cards(up(p)) : [])];
  }
  if (src === "up") return [...ctx.cards(up(p))];
  return [];
}

const cardsLeft = (ctx: ReadContext, p: PlayerId) =>
  ctx.cards(hand(p)).length + ctx.cards(up(p)).length + ctx.cards(down(p)).length;

/** R-SG-GOOUT: ranks a player may not finish on. */
function forbiddenLast(ctx: ReadContext): readonly number[] {
  const r = ctx.houseRule("goOutRestriction");
  return r === "twoTen" ? [2, 10] : r === "twoTenAce" ? [2, 10, 1] : [];
}

/**
 * Every visible play by the rank rules (`all`), and those R-SG-GOOUT allows
 * (`allowed`): n cards of one rank, n = 1 … all of that rank.
 */
function playChoices(ctx: ReadContext, p: PlayerId): { all: CardId[][]; allowed: CardId[][] } {
  const byRank = new Map<number, CardId[]>();
  for (const id of visibleChoices(ctx, p)) {
    const r = rankOf(ctx, id);
    byRank.set(r, [...(byRank.get(r) ?? []), id]);
  }
  const all: CardId[][] = [];
  const allowed: CardId[][] = [];
  const left = cardsLeft(ctx, p);
  const restricted = forbiddenLast(ctx);
  const stockEmpty = ctx.cards(STOCK).length === 0;
  for (const [rank, ids] of [...byRank].sort((a, b) => value(a[0]) - value(b[0]))) {
    if (!canPlayRank(ctx, rank)) continue;
    for (let n = 1; n <= ids.length; n++) {
      const play = ids.slice(0, n);
      all.push(play);
      const last = stockEmpty && left === n;
      if (!(last && restricted.includes(rank))) allowed.push(play);
    }
  }
  return { all, allowed };
}

/** Player data: R-SG-GOOUT already made this player take the pile once. */
const FREED = "goOutFreed";

/** Every legal visible play: n cards of one rank (n = 1 … all of that rank). */
export function playOptions(ctx: ReadContext, p: PlayerId): CardId[][] {
  const { all, allowed } = playChoices(ctx, p);
  if (allowed.length > 0) return allowed;
  // R-SG-GOOUT: the forbidden cards may go when you can't take the pile
  // instead (it is empty, or you must play again), or when the restriction
  // has already made you take it once (else two players can be stuck for ever).
  const canTake = ctx.cards(PILE).length > 0 && ctx.stepData("again") !== true;
  return canTake && ctx.playerData(p, FREED) !== true ? allowed : all;
}

// ── Changing the game ────────────────────────────────────────────────────────

/** Draw up to the hand size while the stock lasts (R-SG-DRAW). */
function drawUp(ctx: StepContext, p: PlayerId): void {
  const need = HAND_SIZE - ctx.cards(hand(p)).length;
  if (need > 0 && ctx.cards(STOCK).length > 0)
    ctx.moveTop(STOCK, hand(p), Math.min(need, ctx.cards(STOCK).length));
}

/** The pile leaves the game (R-SG-TEN, R-SG-FOUR). */
function burn(ctx: StepContext, p: PlayerId, reason: "ten" | "four"): void {
  const n = ctx.cards(PILE).length;
  ctx.moveAll(PILE, BURNED);
  ctx.emit({ type: "burned", player: p, reason, count: n });
}

/** The top four cards of the pile share a rank (R-SG-FOUR). */
function fourOnTop(ctx: ReadContext): boolean {
  const pile = ctx.cards(PILE);
  if (pile.length < 4) return false;
  const r = rankOf(ctx, pile[pile.length - 1] as CardId);
  return pile.slice(-4).every((id) => rankOf(ctx, id) === r);
}

/** R-SG-21 `turnUp`: the face-down card under a played face-up card is turned face up. */
function turnUpUnder(ctx: StepContext, p: PlayerId, played: readonly CardId[]): void {
  if (ctx.houseRule("downCards") !== "turnUp") return;
  const slots = (ctx.playerData(p, "slots") as [CardId | null, CardId | null][] | undefined) ?? [];
  const next = slots.map(([u, d]) => {
    if (u !== null && played.includes(u) && d !== null) {
      ctx.moveCards([d], up(p));
      return [d, null] as [CardId | null, CardId | null];
    }
    return [u !== null && played.includes(u) ? null : u, d] as [CardId | null, CardId | null];
  });
  ctx.setPlayerData(p, "slots", next as unknown as Json);
}

/** A player with no cards left finishes; with one player left, the game ends (R-SG-END). */
function checkFinished(ctx: StepContext, p: PlayerId): boolean {
  if (cardsLeft(ctx, p) > 0 || ctx.player(p).finished !== null) return false;
  ctx.finishPlayer(p);
  const left = ctx.activePlayers();
  if (left.length === 1) {
    const loser = left[0] as PlayerId;
    ctx.finishPlayer(loser);
    ctx.setGameData("skitgubbe", loser);
    ctx.emit({ type: "skitgubbe", player: loser });
    ctx.completeStep();
  }
  return true;
}

/** The turn passes; the next player plays on whatever lies on the pile. */
function nextTurn(ctx: StepContext): void {
  ctx.setStepData("again", false);
  if (!ctx.state.step?.complete) ctx.endTurn();
}

/**
 * Cards land on the pile (a play, a chance card or a blind card): burns, four
 * of a kind, drawing up, finishing, and who plays next (R-SG-AGAIN).
 */
function landed(ctx: StepContext, p: PlayerId, rank: number, fromHand: boolean): void {
  let again = false;
  if (rank === 10) {
    burn(ctx, p, "ten");
    again = true;
  } else if (fourOnTop(ctx)) {
    burn(ctx, p, "four");
    again = true;
  } else if (rank === 2 && ctx.houseRule("twoPlayAgain") === true) again = true;
  if (fromHand) drawUp(ctx, p);
  const finished = checkFinished(ctx, p);
  if (ctx.state.step?.complete) return;
  if (again && !finished) ctx.setStepData("again", true);
  else nextTurn(ctx);
}

/** Take the pile (and any extra cards) into the hand; the turn passes (R-SG-PICKUP). */
function pickUp(ctx: StepContext, p: PlayerId, extra: readonly CardId[] = []): void {
  const n = ctx.cards(PILE).length + extra.length;
  ctx.moveAll(PILE, hand(p));
  if (extra.length > 0) ctx.moveCards([...extra], hand(p));
  ctx.emit({ type: "pickedUp", player: p, count: n });
  nextTurn(ctx);
}

// ── Steps ────────────────────────────────────────────────────────────────────

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    // R-SG-SETUP-2: 3 face down, 3 face up on top, 3 in hand.
    const order = ctx.turnOrder();
    ctx.deal(STOCK, order.map(down), 3);
    ctx.deal(STOCK, order.map(up), 3);
    ctx.deal(STOCK, order.map(hand), HAND_SIZE);
    for (const p of order) {
      const u = ctx.cards(up(p));
      const d = ctx.cards(down(p));
      ctx.setPlayerData(p, "slots", u.map((id, i) => [id, d[i] ?? null]) as unknown as Json);
    }
    if (ctx.houseRule("firstPlay") === "dealerLeft") {
      ctx.moveTop(STOCK, PILE);
      // R-SG-START: a starting 10 burns only with `firstCardEffects`.
      const first = ctx.top(PILE) as CardId;
      if (ctx.houseRule("firstCardEffects") === true && rankOf(ctx, first) === 10) {
        ctx.moveAll(PILE, BURNED);
        ctx.emit({ type: "burned", player: null, reason: "ten", count: 1 });
      }
    }
  },
};

/** R-SG-SWAP: everyone may swap hand cards with their face-up cards, then says ready. */
const swap: StepDef = {
  id: "swap",
  order: 20,
  kind: "simultaneous",
  appliesTo: (ctx) => ctx.houseRule("swapBeforeStart") === true,
  actions(ctx, p) {
    if (ctx.state.step?.players[p]?.done) return [];
    const pairs = ctx.cards(hand(p)).flatMap((h) => ctx.cards(up(p)).map((u) => [h, u]));
    return [
      { type: "step", name: "swap", payloads: pairs },
      { type: "step", name: "ready", payloads: [null] },
    ];
  },
  onAction(ctx, p, name, payload) {
    if (name === "ready") {
      ctx.done(p);
      return;
    }
    const [h, u] = (payload as [CardId, CardId] | null) ?? [];
    if (!h || !u || ctx.whereIs(h) !== hand(p) || ctx.whereIs(u) !== up(p))
      throw new RuleViolation("INVALID_PAYLOAD", "swap one hand card with one face-up card");
    ctx.moveCards([h], up(p));
    ctx.moveCards([u], hand(p));
    const slots = (ctx.playerData(p, "slots") as [CardId | null, CardId | null][]).map(
      ([a, d]) => [a === u ? h : a, d] as [CardId | null, CardId | null],
    );
    ctx.setPlayerData(p, "slots", slots as unknown as Json);
  },
};

const play: StepDef = {
  id: "play",
  order: 30,
  kind: "turns",
  enter(ctx) {
    ctx.setStepData("again", false);
    // R-SG-22 `lowestCard`: the player holding the lowest ordinary card leads on an empty pile.
    if (ctx.houseRule("firstPlay") === "lowestCard") {
      let best: { p: PlayerId; v: number } | null = null;
      for (const p of ctx.turnOrder()) {
        for (const id of ctx.cards(hand(p))) {
          const r = rankOf(ctx, id);
          if (isWild(r)) continue;
          if (!best || value(r) < best.v) best = { p, v: value(r) };
        }
      }
      if (best) ctx.setTurn(best.p);
    }
  },
  actions(ctx, p) {
    const out: ActionDescriptor[] = [];
    const src = sourceOf(ctx, p);
    const plays = src === "down" ? [] : playOptions(ctx, p);
    const pileSize = ctx.cards(PILE).length;
    const again = ctx.stepData("again") === true;
    if (plays.length > 0) out.push({ type: "step", name: "play", payloads: plays });
    if (src === "down")
      out.push({ type: "step", name: "playBlind", payloads: [...ctx.cards(down(p))] });
    // After a burn the same player must play (R-SG-AGAIN): no chance, no pick-up.
    if (!again) {
      const stuck = plays.length === 0 && src !== "down";
      if (stuck && src === "hand" && ctx.cards(STOCK).length > 0)
        out.push({ type: "step", name: "chance", payloads: [null] });
      if (pileSize > 0 && (stuck || ctx.houseRule("voluntaryPickUp") === true))
        out.push({ type: "step", name: "pickUp", payloads: [null] });
    }
    return out;
  },
  onAction(ctx, p, name, payload) {
    if (name === "play") {
      const ids = payload as CardId[];
      const ok = playOptions(ctx, p).some(
        (o) => o.length === ids.length && o.every((id) => ids.includes(id)),
      );
      if (!ok) throw new RuleViolation("INVALID_PAYLOAD", "those cards can't be played now");
      const src = sourceOf(ctx, p);
      const fromUp = ids.filter((id) => ctx.whereIs(id) === up(p));
      ctx.moveCards([...ids], PILE);
      turnUpUnder(ctx, p, fromUp);
      const rank = rankOf(ctx, ids[0] as CardId);
      ctx.emit({ type: "played", player: p, rank, count: ids.length, from: src });
      landed(ctx, p, rank, src === "hand");
      return;
    }
    if (name === "playBlind") {
      const id = payload as CardId;
      if (sourceOf(ctx, p) !== "down" || ctx.whereIs(id) !== down(p))
        throw new RuleViolation("INVALID_PAYLOAD", "pick one of your face-down cards");
      const rank = rankOf(ctx, id);
      // R-SG-BLIND: it is turned over; if it can't be played, it joins the pile into the hand.
      const last = cardsLeft(ctx, p) === 1;
      const playable =
        canPlayRank(ctx, rank) &&
        !(last && forbiddenLast(ctx).includes(rank) && ctx.cards(PILE).length > 0);
      if (playable) {
        ctx.moveCards([id], PILE);
        ctx.emit({ type: "blind", player: p, rank, ok: true });
        landed(ctx, p, rank, false);
      } else {
        ctx.moveCards([id], PILE);
        ctx.emit({ type: "blind", player: p, rank, ok: false });
        pickUp(ctx, p);
      }
      return;
    }
    if (name === "chance") {
      // R-SG-CHANCE: turn the top stock card; play it if it fits, else take it with the pile.
      const id = ctx.top(STOCK) as CardId;
      const rank = rankOf(ctx, id);
      if (canPlayRank(ctx, rank)) {
        ctx.moveCards([id], PILE);
        ctx.emit({ type: "chance", player: p, rank, ok: true });
        landed(ctx, p, rank, false);
      } else {
        ctx.moveCards([id], PILE);
        ctx.emit({ type: "chance", player: p, rank, ok: false });
        pickUp(ctx, p);
      }
      return;
    }
    if (name === "pickUp") {
      const { all, allowed } = playChoices(ctx, p);
      if (allowed.length === 0 && all.length > 0) ctx.setPlayerData(p, FREED, true);
      pickUp(ctx, p);
      return;
    }
    throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
  },
};

// ── The module ────────────────────────────────────────────────────────────────

export const skitgubbe: GameModule = {
  id: SKITGUBBE,
  players: { min: 2, max: 4 },
  rounds: 1,
  houseRules: HOUSE_RULES,
  setup(ctx) {
    ctx.createZone(STOCK, { visibility: "hidden" });
    ctx.createZone(PILE, { visibility: ctx.houseRule("pileVisible") === "top" ? "top" : "public" });
    ctx.createZone(BURNED, { visibility: "hidden" });
    for (const p of ctx.seatOrder) {
      ctx.createZone(hand(p), { owner: p, visibility: "owner" });
      ctx.createZone(up(p), { owner: p, visibility: "public" });
      ctx.createZone(down(p), { owner: p, visibility: "blind" });
    }
    ctx.createCards(standardDeck({ decks: 1, jokers: 0 }) as unknown as Json[], STOCK); // R-SG-SETUP-1
  },
  roundStart(ctx) {
    ctx.shuffle(STOCK);
    ctx.setGameData("skitgubbe", null);
  },
  steps: [deal, swap, play],
  ranking(ctx) {
    // R-SG-RANKING: finishing order; the skitgubbe last.
    return [...ctx.seatOrder]
      .sort((a, b) => (ctx.player(a).finished ?? 99) - (ctx.player(b).finished ?? 99))
      .map((p) => [p]);
  },
  view(ctx) {
    const inPlay = ctx.state.step?.id === "play";
    return {
      phase: ctx.state.step?.id ?? null,
      mustBeat: inPlay ? mustBeat(ctx) : null,
      again: inPlay && ctx.stepData("again") === true,
      sources: Object.fromEntries(ctx.seatOrder.map((p) => [p, sourceOf(ctx, p)])),
      finished: Object.fromEntries(ctx.seatOrder.map((p) => [p, ctx.player(p).finished])),
      skitgubbe: (ctx.gameData("skitgubbe") as PlayerId | null | undefined) ?? null,
    };
  },
};
