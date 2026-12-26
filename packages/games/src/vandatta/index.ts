/**
 * Vändåtta (the Swedish Crazy Eights) for 2–8 players:
 * docs/rules/vandatta/RULES_SPEC.md. Rule IDs (R-VA-…) and house-rule keys
 * refer to that spec and OPEN_QUESTIONS.md.
 *
 * Zones: `stock` (hidden), `discard` (top card only) and `hand:<p>` (owner).
 * Game data: `suit` (the suit to follow, also after an 8 or a joker).
 * Player data: `noGoOut` ("armed" when a call was forgotten this turn, "now"
 * during the next turn), `called` (said "lappen" and still on one card).
 *
 * Deals repeat until the game ends (`rounds: null`): out at 100 (players are
 * eliminated) or the lowest total after 5 or 10 deals.
 */
import {
  asFace,
  isJoker,
  type StandardFace,
  type Suit,
  standardDeck,
  suitColor,
} from "@cards/cardlib";
import {
  type ActionDescriptor,
  type CardId,
  type GameModule,
  type Json,
  type JsonObject,
  type PlayerId,
  type ReadContext,
  RuleViolation,
  type StepContext,
  type StepDef,
} from "@cards/engine";
import { HOUSE_RULES } from "./data/houseRules";

export const VANDATTA = "vandatta";
export const hand = (p: PlayerId) => `hand:${p}`;
const STOCK = "stock";
const DISCARD = "discard";
export const HAND_SIZE = 7;
/** Draws allowed per turn (R-VA-DRAW). */
export const MAX_DRAWS = 3;
export const SUITS: readonly Suit[] = ["S", "H", "D", "C"];
/** The total at which a player is out of the game (R-VA-END). */
export const LIMIT = 100;

/** One play: the cards in the order they go down, the suit named for an 8, and the call. */
export interface PlayPayload {
  readonly cards: readonly CardId[];
  readonly suit: Suit | null;
  readonly call: boolean;
}

// ── Cards ─────────────────────────────────────────────────────────────────────

const faceOf = (ctx: ReadContext, id: CardId): StandardFace => asFace(ctx.face(id));
const rankOf = (ctx: ReadContext, id: CardId): number | null => {
  const f = faceOf(ctx, id);
  return isJoker(f) ? null : f.rank;
};
const suitOf = (ctx: ReadContext, id: CardId): Suit | null => {
  const f = faceOf(ctx, id);
  return isJoker(f) ? null : f.suit;
};
type Kind = "eight" | "ace" | "joker" | "ordinary";
const kindOf = (ctx: ReadContext, id: CardId): Kind => {
  const r = rankOf(ctx, id);
  return r === null ? "joker" : r === 8 ? "eight" : r === 1 ? "ace" : "ordinary";
};

/** Penalty points for a card (R-VA-SCORE). */
export function points(face: StandardFace, scoring: Json): number {
  const pagat = scoring === "pagat";
  if (isJoker(face)) return pagat ? 10 : 25;
  if (face.rank === 8) return pagat ? 10 : 25;
  if (face.rank === 1) return pagat ? 5 : 15;
  if (pagat) return 1;
  return face.rank >= 10 ? 10 : 5;
}

/** What the next card must follow: the suit, the top card's rank (if any) and kind. */
export function following(ctx: ReadContext): { suit: Suit; rank: number | null; kind: Kind } {
  const top = ctx.top(DISCARD) as CardId;
  const kind = kindOf(ctx, top);
  return {
    suit: (ctx.gameData("suit") ?? suitOf(ctx, top)) as Suit,
    rank: kind === "ordinary" ? rankOf(ctx, top) : null,
    kind,
  };
}

const canDraw = (ctx: ReadContext) => ctx.cards(STOCK).length > 0 || ctx.cards(DISCARD).length > 1;

/** R-VA-RESHUFFLE, then one card from the stock to `to`. False when nothing can be drawn. */
function drawOne(ctx: StepContext, to: PlayerId): boolean {
  if (ctx.cards(STOCK).length === 0) {
    const under = ctx.cards(DISCARD).slice(0, -1);
    if (under.length === 0) return false;
    ctx.moveCards(under, STOCK);
    ctx.shuffle(STOCK);
    ctx.emit({ type: "reshuffled", count: under.length });
  }
  ctx.moveTop(STOCK, hand(to));
  return true;
}

// ── Legal plays ───────────────────────────────────────────────────────────────

/**
 * Card sequences of one ordinary rank from `cards` (R-VA-MULTI): a first card
 * that `firstOk` accepts, then (with `multi`) any of the others, the last
 * setting the suit. Identical cards (two packs) are interchangeable, so only
 * the lowest IDs of each suit are used, and the middle cards go in suit order:
 * each distinct way to play is listed once.
 */
function sequences(
  ctx: ReadContext,
  cards: readonly CardId[],
  firstOk: (id: CardId) => boolean,
  multi: boolean,
): CardId[][] {
  const bySuit = new Map<Suit, CardId[]>();
  for (const id of [...cards].sort()) {
    const s = suitOf(ctx, id) as Suit;
    bySuit.set(s, [...(bySuit.get(s) ?? []), id]);
  }
  const out: CardId[][] = [];
  for (const fs of SUITS) {
    const first = bySuit.get(fs)?.[0];
    if (first === undefined || !firstOk(first)) continue;
    if (!multi) {
      out.push([first]);
      continue;
    }
    const avail = SUITS.map((s) => (bySuit.get(s) ?? []).filter((id) => id !== first));
    // Every count vector: how many of each suit's remaining cards go along.
    const counts = (i: number): number[][] =>
      i === SUITS.length
        ? [[]]
        : counts(i + 1).flatMap((rest) =>
            Array.from({ length: (avail[i]?.length ?? 0) + 1 }, (_, k) => [k, ...rest]),
          );
    for (const k of counts(0)) {
      const chosen = SUITS.map((_, i) => (avail[i] ?? []).slice(0, k[i] ?? 0));
      if (chosen.every((c) => c.length === 0)) {
        out.push([first]);
        continue;
      }
      for (let ls = 0; ls < SUITS.length; ls++) {
        const lastOfSuit = chosen[ls] ?? [];
        if (lastOfSuit.length === 0) continue;
        const last = lastOfSuit.at(-1) as CardId;
        const middle = chosen.flat().filter((id) => id !== last);
        out.push([first, ...middle, last]);
      }
    }
  }
  return out;
}

/** Lowest-ID card per distinct face among `ids` (identical cards are interchangeable). */
function distinct(ctx: ReadContext, ids: readonly CardId[]): CardId[] {
  const seen = new Set<string>();
  const out: CardId[] = [];
  for (const id of [...ids].sort()) {
    const key = JSON.stringify(ctx.face(id));
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(id);
  }
  return out;
}

/** Does a play that leaves `left` cards need a call (R-VA-LAPPEN, R-VA-VARNING)? */
const needsCall = (ctx: ReadContext, left: number) =>
  left === 1 || (left === 3 && ctx.houseRule("varning") === true);

/** Every legal play for `p` now (R-VA-PLAY…R-VA-GOOUT), with and without a call where one is due. */
export function playOptions(ctx: ReadContext, p: PlayerId): PlayPayload[] {
  const held = ctx.cards(hand(p));
  const n = held.length;
  const top = following(ctx);
  const multi = ctx.houseRule("multiPlay") === true;
  const mayGoOut = ctx.playerData(p, "noGoOut") !== "now";
  const out: PlayPayload[] = [];
  const add = (cards: CardId[], suit: Suit | null) => {
    const left = n - cards.length;
    if (left === 0 && !mayGoOut) return;
    out.push({ cards, suit, call: false });
    if (needsCall(ctx, left)) out.push({ cards, suit, call: true });
  };
  const ordinaryByRank = new Map<number, CardId[]>();
  for (const id of held)
    if (kindOf(ctx, id) === "ordinary") {
      const r = rankOf(ctx, id) as number;
      ordinaryByRank.set(r, [...(ordinaryByRank.get(r) ?? []), id]);
    }
  // Ordinary cards: same suit, or same rank on an ordinary card (after an 8: the named suit only).
  for (const [rank, ids] of ordinaryByRank)
    for (const seq of sequences(
      ctx,
      ids,
      (id) => suitOf(ctx, id) === top.suit || rank === top.rank,
      multi,
    ))
      add(seq, null);
  // R-VA-EIGHT / R-VA-BLOCK: an 8 on anything but an 8 or an ace; never the last card.
  if (top.kind !== "eight" && top.kind !== "ace" && n > 1)
    for (const id of distinct(
      ctx,
      held.filter((c) => kindOf(ctx, c) === "eight"),
    ))
      for (const s of SUITS) add([id], s);
  // R-VA-ACE: an ace of the suit, with its follow-up, never emptying the hand.
  if (top.kind !== "eight" && top.kind !== "ace")
    for (const ace of distinct(
      ctx,
      held.filter((c) => kindOf(ctx, c) === "ace" && suitOf(ctx, c) === top.suit),
    )) {
      const aceSuit = suitOf(ctx, ace) as Suit;
      for (const ids of ordinaryByRank.values())
        for (const seq of sequences(ctx, ids, (id) => suitOf(ctx, id) === aceSuit, multi))
          if (n - 1 - seq.length >= 1) add([ace, ...seq], null);
    }
  // R-VA-JOKER: on the joker's colour, not on a joker or an 8; never the last card.
  if (ctx.houseRule("jokers") === true && top.kind !== "joker" && top.kind !== "eight" && n > 1)
    for (const id of distinct(
      ctx,
      held.filter((c) => kindOf(ctx, c) === "joker"),
    )) {
      const f = faceOf(ctx, id);
      if (isJoker(f) && f.color === suitColor(top.suit)) add([id], null);
    }
  return out;
}

const samePlay = (a: PlayPayload, b: PlayPayload) =>
  a.suit === b.suit &&
  a.call === b.call &&
  a.cards.length === b.cards.length &&
  a.cards.every((id, i) => b.cards[i] === id);

/** R-VA-DRAW: may the player in turn draw now (`plays`: how many plays they have)? */
function mayDraw(ctx: ReadContext, plays: number): boolean {
  if (!canDraw(ctx) || ((ctx.stepData("draws") as number) ?? 0) >= MAX_DRAWS) return false;
  return plays === 0 || ctx.houseRule("voluntaryDraw") === true;
}

/** R-VA-DRAW: may the player in turn pass now (three draws made, or nothing to draw)? */
function mayPass(ctx: ReadContext, plays: number): boolean {
  const drawnOut = ((ctx.stepData("draws") as number) ?? 0) >= MAX_DRAWS || !canDraw(ctx);
  return drawnOut && (plays === 0 || ctx.houseRule("voluntaryDraw") === true);
}

// ── Changing the game ─────────────────────────────────────────────────────────

/** End `p`'s turn: the forgotten-call flag moves on (R-VA-LAPPEN, VA-17), then the next player. */
function nextTurn(ctx: StepContext, p: PlayerId): void {
  const flag = ctx.playerData(p, "noGoOut");
  if (flag === "now") ctx.setPlayerData(p, "noGoOut", null);
  else if (flag === "armed") ctx.setPlayerData(p, "noGoOut", "now");
  ctx.setStepData("draws", 0);
  ctx.endTurn();
}

function play(ctx: StepContext, p: PlayerId, move: PlayPayload): void {
  const [first] = move.cards;
  const kind = kindOf(ctx, first as CardId);
  const before = following(ctx).suit;
  const faces = move.cards.map((id) => ctx.face(id));
  if (kind === "ace") {
    // R-VA-ACE: the ace goes down, everyone else draws one, then the follow-up.
    ctx.moveCards([first as CardId], DISCARD);
    for (const q of ctx.turnOrder(ctx.nextActive(p)))
      if (q !== p && ctx.activePlayers().includes(q)) drawOne(ctx, q);
    ctx.moveCards(move.cards.slice(1), DISCARD);
  } else ctx.moveCards([...move.cards], DISCARD);
  const last = move.cards.at(-1) as CardId;
  if (kind === "eight") ctx.setGameData("suit", move.suit);
  else if (kind === "joker")
    ctx.setGameData("suit", before); // R-VA-JOKER: the suit stays.
  else ctx.setGameData("suit", suitOf(ctx, last));
  ctx.setStepData("stuckPasses", 0);
  ctx.emit({
    type: "played",
    player: p,
    cards: faces,
    suit: ctx.gameData("suit") as Json,
    kind,
  });

  const left = ctx.cards(hand(p)).length;
  if (left === 0) {
    ctx.setGameData("wentOut", p);
    ctx.emit({ type: "wentOut", player: p });
    ctx.completeStep();
    return;
  }
  // R-VA-LAPPEN / R-VA-VARNING.
  ctx.setPlayerData(p, "called", left === 1 && move.call);
  if (needsCall(ctx, left)) {
    const call = left === 1 ? "lappen" : "varning";
    if (move.call) ctx.emit({ type: "called", player: p, call });
    else if (ctx.houseRule("lappenPenalty") === "drawThree") {
      let drawn = 0;
      for (let i = 0; i < 3; i++) if (drawOne(ctx, p)) drawn++;
      ctx.emit({ type: "forgot", player: p, call, penalty: "drawThree", drawn });
    } else {
      ctx.setPlayerData(p, "noGoOut", "armed");
      ctx.emit({ type: "forgot", player: p, call, penalty: "noGoOut" });
    }
  }
  // R-VA-JOKER: reverse; with two players, the same player again.
  if (kind === "joker") {
    if (ctx.activePlayers().length <= 2) {
      ctx.setStepData("draws", 0);
      ctx.emit({ type: "playAgain", player: p });
      return;
    }
    ctx.reverseDirection();
  }
  nextTurn(ctx, p);
}

// ── Steps ────────────────────────────────────────────────────────────────────

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    const order = ctx
      .turnOrder(ctx.nextActive(ctx.dealer))
      .filter((q) => ctx.activePlayers().includes(q));
    ctx.deal(STOCK, order.map(hand), HAND_SIZE); // R-VA-SETUP-2
    // R-VA-FIRST: an 8 (with `pagat`) or a joker goes back; an ace makes everyone draw.
    const pagat = ctx.houseRule("firstCardSpecial") === "pagat";
    for (;;) {
      const [id] = ctx.moveTop(STOCK, DISCARD);
      const kind = kindOf(ctx, id as CardId);
      if (kind === "joker" || (pagat && kind === "eight")) {
        ctx.moveCards([id as CardId], STOCK);
        ctx.shuffle(STOCK);
        ctx.emit({ type: "firstCardBack", card: ctx.face(id as CardId) });
        continue;
      }
      ctx.setGameData("suit", suitOf(ctx, id as CardId));
      if (pagat && kind === "ace") {
        for (const q of order) drawOne(ctx, q);
        ctx.emit({ type: "firstAce" });
      }
      break;
    }
  },
};

const turns: StepDef = {
  id: "play",
  order: 20,
  kind: "turns",
  enter(ctx) {
    ctx.setStepData("draws", 0);
    ctx.setStepData("stuckPasses", 0);
    ctx.setTurn(ctx.nextActive(ctx.dealer) ?? null);
  },
  actions(ctx, p) {
    if (ctx.turn !== p) return [];
    const plays = playOptions(ctx, p);
    const out: ActionDescriptor[] = [];
    if (plays.length > 0)
      out.push({ type: "step", name: "play", payloads: plays as unknown as Json[] });
    if (mayDraw(ctx, plays.length)) out.push({ type: "step", name: "draw", payloads: [null] });
    if (mayPass(ctx, plays.length)) out.push({ type: "step", name: "pass", payloads: [null] });
    return out;
  },
  onAction(ctx, p, name, payload) {
    const plays = playOptions(ctx, p);
    if (name === "play") {
      const move = payload as unknown as PlayPayload;
      const ok =
        move !== null &&
        typeof move === "object" &&
        Array.isArray(move.cards) &&
        plays.some((o) => samePlay(o, move));
      if (!ok) throw new RuleViolation("INVALID_PAYLOAD", "that play isn't allowed now");
      play(ctx, p, move);
      return;
    }
    if (name === "draw") {
      if (!mayDraw(ctx, plays.length))
        throw new RuleViolation("ACTION_NOT_ALLOWED", "no more draws");
      drawOne(ctx, p);
      ctx.setStepData("draws", ((ctx.stepData("draws") as number) ?? 0) + 1);
      ctx.setStepData("stuckPasses", 0);
      ctx.setPlayerData(p, "called", false);
      ctx.emit({ type: "drew", player: p, draws: ctx.stepData("draws") as number });
      return;
    }
    if (name === "pass") {
      if (!mayPass(ctx, plays.length))
        throw new RuleViolation("ACTION_NOT_ALLOWED", "you can still draw");
      // R-VA-STUCK: everyone in the game passed with nothing to draw.
      const stuck = canDraw(ctx) ? 0 : ((ctx.stepData("stuckPasses") as number) ?? 0) + 1;
      ctx.setStepData("stuckPasses", stuck);
      ctx.emit({ type: "passed", player: p });
      if (stuck >= ctx.activePlayers().length) {
        ctx.emit({ type: "stuck" });
        ctx.completeStep();
        return;
      }
      nextTurn(ctx, p);
      return;
    }
    throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
  },
};

const score: StepDef = {
  id: "score",
  order: 30,
  kind: "auto",
  enter(ctx) {
    // R-VA-SCORE: penalty points for every card left in hand.
    const scoring = ctx.houseRule("scoring");
    const dealt: Record<PlayerId, number> = {};
    const hands: Record<PlayerId, Json> = {};
    for (const p of ctx.activePlayers()) {
      const faces = ctx.cards(hand(p)).map((id) => faceOf(ctx, id));
      dealt[p] = faces.reduce((sum, f) => sum + points(f, scoring), 0);
      hands[p] = faces as unknown as Json;
      if (dealt[p]) ctx.addScore(p, dealt[p]);
    }
    ctx.recordRound(dealt);
    ctx.setGameData("lastDeal", {
      round: ctx.round,
      wentOut: (ctx.gameData("wentOut") as Json) ?? null,
      hands,
      points: dealt,
    });
    // R-VA-END: out at 100; if that would leave nobody, the lowest total among them stays.
    if (ctx.houseRule("gameEnd") !== "eliminate100") return;
    const total = (p: PlayerId) => ctx.player(p).score;
    const over = ctx.activePlayers().filter((p) => total(p) >= LIMIT);
    if (over.length === 0) return;
    let out = over;
    if (over.length === ctx.activePlayers().length) {
      const best = Math.min(...over.map(total));
      out = over.filter((p) => total(p) !== best);
      ctx.setGameData("over", true);
    }
    // Worst first: the engine counts elimination places from the bottom.
    for (const p of [...out].sort((a, b) => total(b) - total(a))) {
      ctx.setPlayerData(p, "outRound", ctx.round);
      ctx.eliminatePlayer(p);
    }
  },
};

/** How many deals a fixed-length game has, or null (R-VA-END). */
const dealsInGame = (ctx: ReadContext): number | null =>
  ctx.houseRule("gameEnd") === "fiveDeals"
    ? 5
    : ctx.houseRule("gameEnd") === "tenDeals"
      ? 10
      : null;

// ── The module ────────────────────────────────────────────────────────────────

export const vandatta: GameModule = {
  id: VANDATTA,
  players: { min: 2, max: 8 },
  rounds: null,
  houseRules: HOUSE_RULES,
  setup(ctx) {
    ctx.createZone(STOCK, { visibility: "hidden" });
    ctx.createZone(DISCARD, { visibility: "top" });
    for (const p of ctx.seatOrder) ctx.createZone(hand(p), { owner: p, visibility: "owner" });
    // R-VA-SETUP-1: one pack for 2–5, two for 6–8 (or always two).
    const decks = ctx.houseRule("decks") === "two" || ctx.seatOrder.length > 5 ? 2 : 1;
    const jokers = ctx.houseRule("jokers") === true ? 2 * decks : 0;
    ctx.createCards(standardDeck({ decks, jokers }) as unknown as Json[], STOCK);
  },
  roundStart(ctx) {
    for (const z of [DISCARD, ...ctx.seatOrder.map(hand)]) ctx.moveAll(z, STOCK);
    ctx.shuffle(STOCK);
    if (ctx.direction !== 1) ctx.setDirection(1); // VA-19: every deal starts clockwise.
    ctx.setGameData("suit", null);
    ctx.setGameData("wentOut", null);
    for (const p of ctx.seatOrder) {
      ctx.setPlayerData(p, "noGoOut", null);
      ctx.setPlayerData(p, "called", false);
    }
  },
  steps: [deal, turns, score],
  isGameOver(ctx) {
    const deals = dealsInGame(ctx);
    if (deals !== null) return ctx.round >= deals;
    return ctx.activePlayers().length <= 1 || ctx.gameData("over") === true;
  },
  ranking(ctx) {
    // R-VA-RANKING.
    const total = (p: PlayerId) => ctx.player(p).score;
    const groups = new Map<string, PlayerId[]>();
    const keyOf = (p: PlayerId) => {
      if (dealsInGame(ctx) !== null) return `0:${total(p)}`;
      const outRound =
        ctx.player(p).eliminated === null ? null : (ctx.playerData(p, "outRound") as number);
      return outRound === null ? "0:0" : `1:${outRound}:${total(p)}`;
    };
    for (const p of ctx.seatOrder) groups.set(keyOf(p), [...(groups.get(keyOf(p)) ?? []), p]);
    const rank = (k: string): number[] => k.split(":").map(Number);
    const order = [...groups.keys()].sort((a, b) => {
      const [ga, x1, x2] = rank(a);
      const [gb, y1, y2] = rank(b);
      if (ga !== gb) return (ga ?? 0) - (gb ?? 0);
      if (ga === 0) return (x1 ?? 0) - (y1 ?? 0); // Lower total first.
      return (y1 ?? 0) - (x1 ?? 0) || (x2 ?? 0) - (y2 ?? 0); // Out later first, then lower total.
    });
    return order.map((k) => groups.get(k) as PlayerId[]);
  },
  view(ctx) {
    const inPlay = ctx.state.step?.id === "play";
    const top = ctx.top(DISCARD);
    const called: Record<PlayerId, boolean> = {};
    const noGoOut: Record<PlayerId, boolean> = {};
    for (const p of ctx.seatOrder) {
      called[p] = ctx.playerData(p, "called") === true && ctx.cards(hand(p)).length === 1;
      noGoOut[p] =
        ctx.playerData(p, "noGoOut") === "now" || ctx.playerData(p, "noGoOut") === "armed";
    }
    const out: JsonObject = {
      phase: ctx.state.step?.id ?? null,
      suit: top === undefined ? null : ((ctx.gameData("suit") as Json) ?? null),
      topKind: top === undefined ? null : kindOf(ctx, top),
      direction: ctx.direction,
      draws: inPlay ? ((ctx.stepData("draws") as number) ?? 0) : 0,
      called,
      noGoOut,
      lastDeal: (ctx.gameData("lastDeal") as Json) ?? null,
      deals: dealsInGame(ctx),
      limit: LIMIT,
    };
    return out;
  },
};
