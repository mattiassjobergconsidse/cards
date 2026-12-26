/**
 * Plump for 2–8 players: docs/rules/plump/RULES_SPEC.md. Rule IDs (R-PL-…)
 * and house-rule keys refer to that spec and OPEN_QUESTIONS.md.
 *
 * Zones: `deck` (hidden: the cards not dealt), `trick` (public), `won`
 * (hidden: tricks taken, counted per player in player data) and per player
 * `hand:<p>` (owner; in a 1-card deal `others` for the forehead, `blind`
 * for blind).
 * Game data: `bids` (player → bid, once known to all), `lastTrick`,
 * `lastDeal`. Step data of `play`: `trickNo`, `plays`. Player data: `tricks`
 * (taken this deal), `plumps` (missed bids so far).
 *
 * Deals repeat (`rounds: null`) through the sequence of deal sizes (R-PL-DEALS).
 */
import { asFace, type NaturalFace, type Suit, standardDeck } from "@cards/cardlib";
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

export const PLUMP = "plump";
export const hand = (p: PlayerId) => `hand:${p}`;
const DECK = "deck";
const TRICK = "trick";
const WON = "won";
/** The most cards a deal has (R-PL-DEALS). */
export const MAX_CARDS = 10;
/** Points for a met bid on top of the tricks ("a 1 in front", R-PL-SCORE). */
export const BONUS = 10;

// ── Deals ─────────────────────────────────────────────────────────────────────

/** The card count of every deal in order (R-PL-DEALS). */
export function dealSizes(players: number, sequence: Json): number[] {
  const start = Math.min(MAX_CARDS, Math.floor(52 / players));
  const down = Array.from({ length: start }, (_, i) => start - i);
  const up = (from: number) => Array.from({ length: start - from + 1 }, (_, i) => from + i);
  if (sequence === "down") return down;
  if (sequence === "downUp") return [...down, ...up(2)];
  return [...down, 1, 1, 1, ...up(2)];
}

const sizes = (ctx: ReadContext) => dealSizes(ctx.seatOrder.length, ctx.houseRule("sequence"));
/** Cards per player this deal. */
export const cardsThisDeal = (ctx: ReadContext): number =>
  sizes(ctx)[Math.min(ctx.round, sizes(ctx).length) - 1] ?? 1;

// ── Cards ─────────────────────────────────────────────────────────────────────

const faceOf = (ctx: ReadContext, id: CardId) => asFace(ctx.face(id)) as NaturalFace;
const suitOf = (ctx: ReadContext, id: CardId): Suit => faceOf(ctx, id).suit;
/** Rank for winning a trick: ace high. */
const highOf = (ctx: ReadContext, id: CardId): number => {
  const r = faceOf(ctx, id).rank;
  return r === 1 ? 14 : r;
};

// ── Bids ──────────────────────────────────────────────────────────────────────

const bidsOf = (ctx: ReadContext): Record<PlayerId, number> => ({
  ...((ctx.gameData("bids") as Record<PlayerId, number> | null | undefined) ?? {}),
});

/** Bidding order: from the dealer's left, the dealer last (R-PL-BID). */
const biddingOrder = (ctx: ReadContext): PlayerId[] => ctx.turnOrder(ctx.leftOf(ctx.dealer));

/**
 * The number `p` may not bid now (R-PL-UNEVEN): when `p` is the last to bid,
 * the one that would make the bids add up to the tricks; otherwise null.
 */
export function forbiddenBid(ctx: ReadContext, p: PlayerId): number | null {
  const bids = bidsOf(ctx);
  const others = ctx.seatOrder.filter((q) => q !== p);
  if (!others.every((q) => bids[q] !== undefined)) return null;
  const rest = cardsThisDeal(ctx) - others.reduce((s, q) => s + (bids[q] as number), 0);
  return rest >= 0 ? rest : null;
}

/** The bids `p` may make now. */
export function bidOptions(ctx: ReadContext, p: PlayerId): number[] {
  const no = forbiddenBid(ctx, p);
  return Array.from({ length: cardsThisDeal(ctx) + 1 }, (_, i) => i).filter((b) => b !== no);
}

/** Who leads the first trick (R-PL-LEAD). */
function firstLeader(ctx: ReadContext): PlayerId {
  const order = biddingOrder(ctx);
  if (ctx.houseRule("firstLead") === "leftOfDealer") return order[0] as PlayerId;
  const bids = bidsOf(ctx);
  const top = Math.max(...order.map((p) => bids[p] ?? 0));
  return order.find((p) => (bids[p] ?? 0) === top) as PlayerId;
}

// ── Legal plays ───────────────────────────────────────────────────────────────

type Play = { player: PlayerId; card: CardId };
const playsSoFar = (ctx: ReadContext): Play[] =>
  ((ctx.stepData("plays") as unknown as Play[] | undefined) ?? []).map((x) => ({ ...x }));
const trickNo = (ctx: ReadContext): number => (ctx.stepData("trickNo") as number | undefined) ?? 1;

/** The cards `p` may play now (R-PL-FOLLOW). */
export function playOptions(ctx: ReadContext, p: PlayerId): CardId[] {
  const held = [...ctx.cards(hand(p))].sort();
  const lead = playsSoFar(ctx)[0];
  if (!lead) return held;
  const led = suitOf(ctx, lead.card);
  const follow = held.filter((id) => suitOf(ctx, id) === led);
  return follow.length > 0 ? follow : held;
}

// ── Steps ────────────────────────────────────────────────────────────────────

/** The hands' visibility for this deal (R-PL-ONE). */
function handVisibility(ctx: ReadContext): "owner" | "others" | "blind" {
  if (cardsThisDeal(ctx) !== 1) return "owner";
  const v = ctx.houseRule("oneCardRound");
  return v === "normal" ? "owner" : v === "blind" ? "blind" : "others";
}

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    // R-PL-DEAL, R-PL-ONE.
    const vis = handVisibility(ctx);
    for (const p of ctx.seatOrder) {
      ctx.setVisibility(hand(p), vis);
      ctx.setPlayerData(p, "tricks", 0);
    }
    ctx.deal(DECK, biddingOrder(ctx).map(hand), cardsThisDeal(ctx));
    ctx.emit({ type: "dealt", cards: cardsThisDeal(ctx), visibility: vis });
  },
};

/** After a bid: record it; when everyone has bid, start the tricks. */
function setBid(ctx: StepContext, p: PlayerId, bid: number): void {
  const bids = bidsOf(ctx);
  bids[p] = bid;
  ctx.setGameData("bids", bids as Json);
  ctx.emit({ type: "bid", player: p, bid });
}

const bidInTurn: StepDef = {
  id: "bid",
  order: 20,
  kind: "turns",
  appliesTo: (ctx) => ctx.houseRule("bidding") !== "simultaneous",
  enter(ctx) {
    ctx.setTurn(biddingOrder(ctx)[0] as PlayerId);
  },
  actions(ctx, p): ActionDescriptor[] {
    if (ctx.turn !== p) return [];
    return [{ type: "step", name: "bid", payloads: bidOptions(ctx, p) }];
  },
  onAction(ctx, p, name, payload) {
    if (name !== "bid") throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
    if (typeof payload !== "number" || !bidOptions(ctx, p).includes(payload))
      throw new RuleViolation("INVALID_PAYLOAD", "that bid isn't allowed");
    setBid(ctx, p, payload);
    if (p === ctx.dealer) ctx.completeStep();
    else ctx.endTurn();
  },
};

const bidAll: StepDef = {
  id: "bidAll",
  order: 21,
  kind: "lockstep",
  appliesTo: (ctx) => ctx.houseRule("bidding") === "simultaneous",
  commitOptions: (ctx) => Array.from({ length: cardsThisDeal(ctx) + 1 }, (_, i) => i),
  onCommits(ctx, commits) {
    // R-PL-BIDALL: shown together, in bidding order.
    for (const p of biddingOrder(ctx)) setBid(ctx, p, commits[p] as number);
    for (const p of Object.keys(commits)) ctx.done(p);
    const total = Object.values(bidsOf(ctx)).reduce((s, b) => s + b, 0);
    ctx.setGameData("adjust", total === cardsThisDeal(ctx));
    if (total === cardsThisDeal(ctx)) ctx.emit({ type: "bidsEven", player: ctx.dealer });
  },
};

const adjust: StepDef = {
  id: "adjust",
  order: 22,
  kind: "turns",
  appliesTo: (ctx) => ctx.gameData("adjust") === true,
  enter(ctx) {
    ctx.setTurn(ctx.dealer);
  },
  actions(ctx, p): ActionDescriptor[] {
    if (ctx.turn !== p) return [];
    return [{ type: "step", name: "bid", payloads: bidOptions(ctx, p) }];
  },
  onAction(ctx, p, name, payload) {
    if (name !== "bid") throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
    if (typeof payload !== "number" || !bidOptions(ctx, p).includes(payload))
      throw new RuleViolation("INVALID_PAYLOAD", "that bid isn't allowed");
    setBid(ctx, p, payload);
    ctx.setGameData("adjust", false);
    ctx.completeStep();
  },
};

const play: StepDef = {
  id: "play",
  order: 30,
  kind: "turns",
  enter(ctx) {
    ctx.setStepData("trickNo", 1);
    ctx.setStepData("plays", []);
    ctx.setTurn(firstLeader(ctx));
  },
  actions(ctx, p): ActionDescriptor[] {
    if (ctx.turn !== p) return [];
    return [{ type: "step", name: "play", payloads: playOptions(ctx, p) }];
  },
  onAction(ctx, p, name, payload) {
    if (name !== "play") throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
    if (typeof payload !== "string" || !playOptions(ctx, p).includes(payload))
      throw new RuleViolation("INVALID_PAYLOAD", "that card isn't allowed now");
    const plays = playsSoFar(ctx);
    ctx.moveCards([payload], TRICK);
    plays.push({ player: p, card: payload });
    ctx.setStepData("plays", plays as unknown as Json);
    ctx.emit({ type: "played", player: p, card: ctx.face(payload) });
    if (plays.length < ctx.seatOrder.length) {
      ctx.endTurn();
      return;
    }
    // R-PL-FOLLOW: the highest card of the led suit takes the trick.
    const led = suitOf(ctx, (plays[0] as Play).card);
    let best = plays[0] as Play;
    for (const pl of plays)
      if (suitOf(ctx, pl.card) === led && highOf(ctx, pl.card) > highOf(ctx, best.card)) best = pl;
    const winner = best.player;
    ctx.moveAll(TRICK, WON);
    ctx.setPlayerData(winner, "tricks", ((ctx.playerData(winner, "tricks") as number) ?? 0) + 1);
    ctx.setGameData("lastTrick", {
      trick: trickNo(ctx),
      winner,
      plays: plays.map((pl) => ({ player: pl.player, card: ctx.face(pl.card) })),
    } as unknown as Json);
    ctx.emit({ type: "trickWon", player: winner, trick: trickNo(ctx) });
    if (ctx.cards(hand(winner)).length === 0) {
      ctx.completeStep();
      return;
    }
    ctx.setStepData("trickNo", trickNo(ctx) + 1);
    ctx.setStepData("plays", []);
    ctx.setTurn(winner);
  },
};

/** Points for a bid and the tricks taken (R-PL-SCORE). */
export function scoreFor(bid: number, tricks: number, zeroBidScore: Json): number {
  if (bid !== tricks) return 0;
  return bid === 0 ? (zeroBidScore as number) : BONUS + tricks;
}

const score: StepDef = {
  id: "score",
  order: 40,
  kind: "auto",
  enter(ctx) {
    const bids = bidsOf(ctx);
    const tricks: Record<PlayerId, number> = {};
    const points: Record<PlayerId, number> = {};
    const plumps: PlayerId[] = [];
    for (const p of ctx.seatOrder) {
      tricks[p] = (ctx.playerData(p, "tricks") as number) ?? 0;
      points[p] = scoreFor(bids[p] ?? 0, tricks[p] as number, ctx.houseRule("zeroBidScore"));
      if (bids[p] !== tricks[p]) {
        plumps.push(p);
        ctx.setPlayerData(p, "plumps", ((ctx.playerData(p, "plumps") as number) ?? 0) + 1);
      }
      if (points[p]) ctx.addScore(p, points[p] as number);
    }
    ctx.recordRound(points);
    if (plumps.length > 0) ctx.emit({ type: "plumps", players: plumps });
    ctx.setGameData("lastDeal", {
      round: ctx.round,
      cards: cardsThisDeal(ctx),
      bids,
      tricks,
      points,
      plumps,
    } as unknown as Json);
  },
};

// ── The module ────────────────────────────────────────────────────────────────

export const plump: GameModule = {
  id: PLUMP,
  players: { min: 2, max: 8 },
  rounds: null,
  houseRules: HOUSE_RULES,
  setup(ctx) {
    ctx.createZone(DECK, { visibility: "hidden" });
    ctx.createZone(TRICK, { visibility: "public" });
    ctx.createZone(WON, { visibility: "hidden" });
    for (const p of ctx.seatOrder) ctx.createZone(hand(p), { owner: p, visibility: "owner" });
    ctx.createCards(standardDeck({ decks: 1, jokers: 0 }) as unknown as Json[], DECK);
  },
  roundStart(ctx) {
    for (const z of [TRICK, WON, ...ctx.seatOrder.map(hand)]) ctx.moveAll(z, DECK);
    ctx.shuffle(DECK);
    ctx.setGameData("bids", {});
    ctx.setGameData("adjust", false);
    ctx.setGameData("lastTrick", null);
  },
  steps: [deal, bidInTurn, bidAll, adjust, play, score],
  isGameOver: (ctx) => ctx.round >= sizes(ctx).length,
  ranking(ctx) {
    // R-PL-END: the highest total first; equal totals share.
    const groups = new Map<number, PlayerId[]>();
    for (const p of ctx.seatOrder) {
      const s = ctx.player(p).score;
      groups.set(s, [...(groups.get(s) ?? []), p]);
    }
    return [...groups.keys()].sort((a, b) => b - a).map((s) => groups.get(s) as PlayerId[]);
  },
  view(ctx) {
    const step = ctx.state.step?.id ?? null;
    const inPlay = step === "play";
    const tricks: Record<PlayerId, number> = {};
    const plumps: Record<PlayerId, number> = {};
    for (const p of ctx.seatOrder) {
      tricks[p] = (ctx.playerData(p, "tricks") as number) ?? 0;
      plumps[p] = (ctx.playerData(p, "plumps") as number) ?? 0;
    }
    const out: JsonObject = {
      phase: step,
      cards: cardsThisDeal(ctx),
      deals: sizes(ctx).length,
      sizes: sizes(ctx),
      bids: bidsOf(ctx) as Json,
      forbidden:
        (step === "bid" || step === "adjust") && ctx.turn ? forbiddenBid(ctx, ctx.turn) : null,
      tricks,
      plumps,
      trickNo: inPlay ? trickNo(ctx) : 0,
      plays: inPlay
        ? (playsSoFar(ctx).map((pl) => ({ player: pl.player, card: ctx.face(pl.card) })) as Json)
        : [],
      lastTrick: (ctx.gameData("lastTrick") as Json) ?? null,
      lastDeal: (ctx.gameData("lastDeal") as Json) ?? null,
      oneCard: handVisibility(ctx),
    };
    return out;
  },
};
