/**
 * 31 (Trettioett) for 2–8 players: docs/rules/trettioett/RULES_SPEC.md. Rule
 * IDs (R-TT-…) and house-rule keys refer to that spec and OPEN_QUESTIONS.md.
 *
 * Zones: `stock` (hidden), `discard` (top card only) and `hand:<p>` (owner).
 * A player's score is their points ("lives") left; it never goes below 0.
 * Step data of `play`: `phase` ("draw" | "discard"), `took` (the card just
 * taken from the discard pile, which may not go straight back), `final`
 * (players still to have their last turn, or null).
 * Game data: `knocker`, `ended` (a 31 ended the deal: dealt or made, and by
 * whom), `lastDeal`.
 * Player data: `outRound` (the deal a player went out in).
 *
 * Deals repeat (`rounds: null`) until one player is left (R-TT-END).
 */
import { asFace, type NaturalFace, standardDeck } from "@cards/cardlib";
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

export const TRETTIOETT = "trettioett";
export const hand = (p: PlayerId) => `hand:${p}`;
export const STOCK = "stock";
export const DISCARD = "discard";
export const HAND_SIZE = 3;
/** The best hand (R-TT-VALUE). */
export const BEST = 31;

// ── Hand values ───────────────────────────────────────────────────────────────

/** A card's points (R-TT-VALUE): ace 11, pictures 10, the rest their number. */
export const cardValue = (f: NaturalFace): number => (f.rank === 1 ? 11 : Math.min(f.rank, 10));

/** What three of a kind is worth under the `threeOfAKind` house rule (0: nothing special). */
export const tripleValue = (rule: Json): number =>
  rule === "none" ? 0 : rule === "thirtyHalf" ? 30.5 : 30;

/**
 * A hand's value (R-TT-VALUE): the best total in one suit, or three of a
 * kind when that is worth more. Works for any number of cards; with four
 * (mid-turn) it is the value of the cards together, not of a best three.
 */
export function handValue(faces: readonly NaturalFace[], triple: number): number {
  const bySuit = new Map<string, number>();
  for (const f of faces) bySuit.set(f.suit, (bySuit.get(f.suit) ?? 0) + cardValue(f));
  const suit = Math.max(0, ...bySuit.values());
  const ranks = new Set(faces.map((f) => f.rank));
  const isTriple = faces.length === HAND_SIZE && ranks.size === 1;
  return isTriple ? Math.max(suit, triple) : suit;
}

/** The best value of three cards out of `faces` (for a hand of four, mid-turn). */
export function bestThree(faces: readonly NaturalFace[], triple: number): number {
  if (faces.length <= HAND_SIZE) return handValue(faces, triple);
  return Math.max(
    ...faces.map((_, i) =>
      handValue(
        faces.filter((__, j) => j !== i),
        triple,
      ),
    ),
  );
}

const faceOf = (ctx: ReadContext, id: CardId) => asFace(ctx.face(id)) as NaturalFace;
const handOf = (ctx: ReadContext, p: PlayerId): number =>
  handValue(
    ctx.cards(hand(p)).map((id) => faceOf(ctx, id)),
    tripleValue(ctx.houseRule("threeOfAKind")),
  );

// ── Turn state ───────────────────────────────────────────────────────────────

type Phase = "draw" | "discard";
const phaseOf = (ctx: ReadContext): Phase =>
  ((ctx.stepData("phase") as Phase | undefined) ?? "draw") as Phase;
const knockerOf = (ctx: ReadContext): PlayerId | null =>
  (ctx.gameData("knocker") as PlayerId | null | undefined) ?? null;
const finalOf = (ctx: ReadContext): PlayerId[] | null =>
  (ctx.stepData("final") as PlayerId[] | null | undefined) ?? null;

/** May `p` knock now (R-TT-KNOCK)? */
function mayKnock(ctx: ReadContext, p: PlayerId): boolean {
  return (
    phaseOf(ctx) === "draw" &&
    finalOf(ctx) === null &&
    handOf(ctx, p) >= (ctx.houseRule("knockMinimum") as number)
  );
}

/** The other players still in, in turn order after `p`: who has a last turn. */
const othersAfter = (ctx: ReadContext, p: PlayerId): PlayerId[] =>
  ctx.turnOrder(ctx.leftOf(p)).filter((q) => q !== p && ctx.activePlayers().includes(q));

/** The cards `p` may throw away now (R-TT-TURN: not the card just taken from the pile). */
export function discardOptions(ctx: ReadContext, p: PlayerId): CardId[] {
  const took = ctx.stepData("took") as CardId | null | undefined;
  return [...ctx.cards(hand(p))].filter((id) => id !== took).sort();
}

/** After a turn: a 31 ends the deal; then last turns, or the next player. */
function afterTurn(ctx: StepContext, p: PlayerId): void {
  // R-TT-31.
  if (handOf(ctx, p) === BEST) {
    ctx.setGameData("ended", { reason: "made31", players: [p] });
    ctx.emit({ type: "thirtyOne", player: p });
    ctx.completeStep();
    return;
  }
  let final = finalOf(ctx);
  if (final !== null) final = final.filter((q) => q !== p);
  else if (ctx.cards(STOCK).length === 0) {
    // R-TT-STOCK: everyone else has one more turn.
    final = othersAfter(ctx, p);
    ctx.emit({ type: "stockOut" });
  }
  if (final !== null && final.length === 0) {
    ctx.completeStep();
    return;
  }
  ctx.setStepData("final", final as Json);
  ctx.setStepData("phase", "draw");
  ctx.setStepData("took", null);
  ctx.setTurn(ctx.nextActive(p) ?? null);
}

// ── Steps ────────────────────────────────────────────────────────────────────

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    // R-TT-DEAL.
    const order = othersAfter(ctx, ctx.dealer);
    if (ctx.activePlayers().includes(ctx.dealer)) order.push(ctx.dealer);
    ctx.deal(STOCK, order.map(hand), HAND_SIZE);
    ctx.moveTop(STOCK, DISCARD);
    ctx.emit({ type: "dealt" });
    // R-TT-31: a 31 in the dealt hand ends the deal at once.
    const holders = order.filter((p) => handOf(ctx, p) === BEST);
    if (holders.length > 0) {
      ctx.setGameData("ended", { reason: "dealt31", players: holders });
      ctx.emit({ type: "thirtyOne", player: holders[0] as PlayerId, dealt: true });
    }
  },
};

const play: StepDef = {
  id: "play",
  order: 20,
  kind: "turns",
  appliesTo: (ctx) => ctx.gameData("ended") == null,
  enter(ctx) {
    ctx.setStepData("phase", "draw");
    ctx.setStepData("took", null);
    ctx.setStepData("final", null);
    ctx.setTurn(ctx.nextActive(ctx.dealer) ?? null);
  },
  actions(ctx, p): ActionDescriptor[] {
    if (ctx.turn !== p) return [];
    if (phaseOf(ctx) === "discard")
      return [{ type: "step", name: "discard", payloads: discardOptions(ctx, p) }];
    const from: Json[] = [];
    if (ctx.cards(STOCK).length > 0) from.push("stock");
    if (ctx.cards(DISCARD).length > 0) from.push("discard");
    const out: ActionDescriptor[] = [{ type: "step", name: "draw", payloads: from }];
    if (mayKnock(ctx, p)) out.push({ type: "step", name: "knock", payloads: [null] });
    return out;
  },
  onAction(ctx, p, name, payload) {
    if (name === "draw") {
      if (phaseOf(ctx) !== "draw") throw new RuleViolation("ACTION_NOT_ALLOWED", "discard first");
      const zone = payload === "stock" ? STOCK : payload === "discard" ? DISCARD : null;
      if (zone === null || ctx.cards(zone).length === 0)
        throw new RuleViolation("INVALID_PAYLOAD", "nothing to take there");
      const [id] = ctx.moveTop(zone, hand(p));
      ctx.setStepData("took", zone === DISCARD ? (id as CardId) : null);
      ctx.setStepData("phase", "discard");
      ctx.emit(
        zone === DISCARD
          ? { type: "drew", player: p, from: "discard", card: ctx.face(id as CardId) }
          : { type: "drew", player: p, from: "stock" },
      );
      return;
    }
    if (name === "discard") {
      if (phaseOf(ctx) !== "discard") throw new RuleViolation("ACTION_NOT_ALLOWED", "draw first");
      if (typeof payload !== "string" || !discardOptions(ctx, p).includes(payload))
        throw new RuleViolation("INVALID_PAYLOAD", "you can't throw that card");
      ctx.moveCards([payload], DISCARD);
      ctx.emit({ type: "discarded", player: p, card: ctx.face(payload) });
      afterTurn(ctx, p);
      return;
    }
    if (name === "knock") {
      if (!mayKnock(ctx, p)) throw new RuleViolation("ACTION_NOT_ALLOWED", "you can't knock now");
      // R-TT-KNOCK: everyone else has one more turn.
      ctx.setGameData("knocker", p);
      ctx.setStepData("final", othersAfter(ctx, p) as Json);
      ctx.emit({ type: "knocked", player: p });
      ctx.setTurn(ctx.nextActive(p) ?? null);
      return;
    }
    throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
  },
};

/** How many points each player still in loses this deal (R-TT-31, R-TT-SHOW). */
export function losses(ctx: ReadContext): Record<PlayerId, number> {
  const players = ctx.activePlayers();
  const lost: Record<PlayerId, number> = {};
  for (const p of players) lost[p] = 0;
  const ended = ctx.gameData("ended") as { players: PlayerId[] } | null | undefined;
  if (ended) {
    for (const p of players) if (!ended.players.includes(p)) lost[p] = 1;
    return lost;
  }
  const values = players.map((p) => handOf(ctx, p));
  const low = Math.min(...values);
  let losers = players.filter((_, i) => values[i] === low);
  const knocker = knockerOf(ctx);
  if (knocker !== null && losers.includes(knocker)) {
    if (losers.length === 1) {
      lost[knocker] = ctx.houseRule("knockerPenalty") as number;
      return lost;
    }
    if (ctx.houseRule("knockerTie") === "safe") losers = losers.filter((p) => p !== knocker);
  }
  for (const p of losers) lost[p] = 1;
  return lost;
}

const score: StepDef = {
  id: "score",
  order: 30,
  kind: "auto",
  enter(ctx) {
    const players = ctx.activePlayers();
    const lost = losses(ctx);
    const brink = ctx.houseRule("brink") === true;
    const left = (p: PlayerId) => ctx.player(p).score - (lost[p] as number);
    // R-TT-BRINK: out below zero on the brink, otherwise at zero.
    const isOut = (p: PlayerId) => (lost[p] as number) > 0 && (brink ? left(p) < 0 : left(p) <= 0);
    const out = players.filter(isOut);
    const replay = out.length === players.length;
    const hands: Record<PlayerId, Json> = {};
    const values: Record<PlayerId, number> = {};
    for (const p of players) {
      hands[p] = ctx.cards(hand(p)).map((id) => ctx.face(id)) as Json;
      values[p] = handOf(ctx, p);
    }
    const dealt: Record<PlayerId, number> = {};
    for (const p of players) {
      dealt[p] = replay || lost[p] === 0 ? 0 : -(lost[p] as number);
      const take = Math.min(lost[p] as number, ctx.player(p).score);
      if (!replay && take > 0) ctx.addScore(p, -take);
    }
    ctx.recordRound(dealt);
    const ended = ctx.gameData("ended") as { reason: string; players: PlayerId[] } | null;
    const knocker = knockerOf(ctx);
    ctx.setGameData("lastDeal", {
      round: ctx.round,
      reason: ended?.reason ?? (knocker === null ? "stockOut" : "knock"),
      thirtyOne: ended?.players ?? [],
      knocker,
      hands,
      values,
      lost: dealt,
      out: replay ? [] : out,
      replay,
    } as unknown as Json);
    if (replay) {
      ctx.emit({ type: "replay" });
      return;
    }
    for (const p of out) {
      ctx.setPlayerData(p, "outRound", ctx.round);
      ctx.eliminatePlayer(p);
    }
  },
};

// ── The module ────────────────────────────────────────────────────────────────

export const trettioett: GameModule = {
  id: TRETTIOETT,
  players: { min: 2, max: 8 },
  rounds: null,
  houseRules: HOUSE_RULES,
  setup(ctx) {
    ctx.createZone(STOCK, { visibility: "hidden" });
    ctx.createZone(DISCARD, { visibility: "top" });
    for (const p of ctx.seatOrder) ctx.createZone(hand(p), { owner: p, visibility: "owner" });
    ctx.createCards(standardDeck({ decks: 1, jokers: 0 }) as unknown as Json[], STOCK);
    for (const p of ctx.seatOrder) ctx.addScore(p, ctx.houseRule("lives") as number); // R-TT-SETUP
  },
  roundStart(ctx) {
    for (const z of [DISCARD, ...ctx.seatOrder.map(hand)]) ctx.moveAll(z, STOCK);
    ctx.shuffle(STOCK);
    ctx.setGameData("ended", null);
    ctx.setGameData("knocker", null);
  },
  steps: [deal, play, score],
  isGameOver: (ctx) => ctx.activePlayers().length <= 1,
  ranking(ctx) {
    // R-TT-END: the last player in first, then by the deal they went out in (later first).
    const key = (p: PlayerId) =>
      ctx.player(p).eliminated === null
        ? Number.POSITIVE_INFINITY
        : (ctx.playerData(p, "outRound") as number);
    const groups = new Map<number, PlayerId[]>();
    for (const p of ctx.seatOrder) groups.set(key(p), [...(groups.get(key(p)) ?? []), p]);
    return [...groups.keys()].sort((a, b) => b - a).map((k) => groups.get(k) as PlayerId[]);
  },
  view(ctx) {
    const inPlay = ctx.state.step?.id === "play";
    const brink: Record<PlayerId, boolean> = {};
    for (const p of ctx.seatOrder)
      brink[p] =
        ctx.houseRule("brink") === true &&
        ctx.player(p).eliminated === null &&
        ctx.player(p).score === 0;
    const out: JsonObject = {
      phase: ctx.state.step?.id ?? null,
      turnPhase: inPlay ? phaseOf(ctx) : null,
      took: inPlay ? ((ctx.stepData("took") as Json) ?? null) : null,
      knocker: knockerOf(ctx),
      final: inPlay ? (finalOf(ctx) as Json) : null,
      brink,
      lives: ctx.houseRule("lives") as number,
      pot: (ctx.houseRule("lives") as number) * ctx.seatOrder.length,
      triple: tripleValue(ctx.houseRule("threeOfAKind")),
      lastDeal: (ctx.gameData("lastDeal") as Json) ?? null,
    };
    return out;
  },
};
