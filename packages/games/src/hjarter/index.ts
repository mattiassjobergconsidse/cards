/**
 * Hjärter (Hearts) for 3–5 players: docs/rules/hjarter/RULES_SPEC.md. Rule
 * IDs (R-HJ-…) and house-rule keys refer to that spec and OPEN_QUESTIONS.md.
 *
 * Zones: `deck` (hidden: the pack between deals), `out` (hidden: 2s removed
 * by `threePlayer` / `fivePlayer`), `trick` (public: the trick in progress),
 * and per player `hand:<p>` (owner) and `taken:<p>` (hidden: tricks taken;
 * their points are public through the view).
 * Step data of `play`: `trickNo`, `plays` (who played which cards, in order).
 * Game data: `broken` (hearts broken this deal), `lastTrick`, `lastDeal`.
 * Player data: `extra` (extra cards to play in the first trick), `points`
 * (taken this deal).
 *
 * Deals repeat (`rounds: null`) until a total reaches 100 (R-HJ-END).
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
  type StepDef,
} from "@cards/engine";
import { HOUSE_RULES } from "./data/houseRules";

export const HJARTER = "hjarter";
export const hand = (p: PlayerId) => `hand:${p}`;
export const taken = (p: PlayerId) => `taken:${p}`;
const DECK = "deck";
const OUT = "out";
const TRICK = "trick";
/** Cards passed each deal (R-HJ-PASS). */
export const PASS_COUNT = 3;
/** The total that ends the game (R-HJ-END). */
export const LIMIT = 100;
/** Points in every deal (R-HJ-POINTS). */
export const ALL_POINTS = 26;

export type PassDirection = "left" | "right" | "across" | "hold";

// ── Cards ─────────────────────────────────────────────────────────────────────

const faceOf = (ctx: ReadContext, id: CardId) => asFace(ctx.face(id)) as NaturalFace;
const suitOf = (ctx: ReadContext, id: CardId): Suit => faceOf(ctx, id).suit;
/** Rank for winning a trick: ace high. */
const highOf = (ctx: ReadContext, id: CardId): number => {
  const r = faceOf(ctx, id).rank;
  return r === 1 ? 14 : r;
};
const isQueenOfSpades = (f: NaturalFace) => f.suit === "S" && f.rank === 12;
/** Penalty points of a card (R-HJ-POINTS). */
export const pointsOf = (f: NaturalFace): number =>
  f.suit === "H" ? 1 : isQueenOfSpades(f) ? 13 : 0;
const isPoint = (ctx: ReadContext, id: CardId) => pointsOf(faceOf(ctx, id)) > 0;

/** The cards removed for this player count (R-HJ-DEAL, pagat's way), as `{rank, suit}`. */
function removed(ctx: ReadContext): NaturalFace[] {
  const n = ctx.seatOrder.length;
  if (n === 3 && ctx.houseRule("threePlayer") === "removeTwo") return [{ rank: 2, suit: "D" }];
  if (n === 5 && ctx.houseRule("fivePlayer") === "removeTwos")
    return [
      { rank: 2, suit: "C" },
      { rank: 2, suit: "D" },
    ];
  return [];
}

/** R-HJ-PASS: where this deal's cards go. */
export function passDirection(ctx: ReadContext): PassDirection {
  const deal = (ctx.round - 1) % 4;
  if (ctx.seatOrder.length !== 4)
    return (["left", "right", "hold"] as const)[(ctx.round - 1) % 3] ?? "hold";
  const order: readonly PassDirection[] =
    ctx.houseRule("passOrder") === "pagat"
      ? ["left", "right", "across", "hold"]
      : ["right", "left", "across", "hold"];
  return order[deal] ?? "hold";
}

/** The player `p` passes to. Play goes to the left (the next seat). */
function passTarget(ctx: ReadContext, p: PlayerId, dir: PassDirection): PlayerId {
  const seats = ctx.seatOrder;
  const i = seats.indexOf(p);
  const step = dir === "left" ? 1 : dir === "right" ? -1 : 2;
  return seats[(i + step + seats.length) % seats.length] as PlayerId;
}

// ── Legal plays ───────────────────────────────────────────────────────────────

type Play = { player: PlayerId; cards: CardId[] };
const playsSoFar = (ctx: ReadContext): Play[] =>
  ((ctx.stepData("plays") as unknown as Play[] | undefined) ?? []).map((x) => ({ ...x }));
const trickNo = (ctx: ReadContext): number => (ctx.stepData("trickNo") as number | undefined) ?? 1;

/** The card that must open the first trick: the lowest club in play (R-HJ-LEAD). */
export function leadCard(ctx: ReadContext): NaturalFace {
  const gone = removed(ctx);
  for (let r = 2; r <= 14; r++) {
    const rank = r === 14 ? 1 : r;
    if (!gone.some((f) => f.suit === "C" && f.rank === rank))
      return { rank, suit: "C" } as NaturalFace;
  }
  return { rank: 2, suit: "C" } as NaturalFace;
}

/** Every way to choose `k` cards from `ids` (sorted ids, sorted choices). */
function choose(ids: readonly CardId[], k: number): CardId[][] {
  if (k === 0) return [[]];
  const sorted = [...ids].sort();
  const out: CardId[][] = [];
  sorted.forEach((id, i) => {
    for (const rest of choose(sorted.slice(i + 1), k - 1)) out.push([id, ...rest]);
  });
  return out;
}

/** How many cards `p` plays to the current trick (R-HJ-EXTRA). */
const cardsToPlay = (ctx: ReadContext, p: PlayerId): number =>
  trickNo(ctx) === 1 ? 1 + ((ctx.playerData(p, "extra") as number | undefined) ?? 0) : 1;

/** Every legal play for `p` now: sorted card-ID lists (R-HJ-LEAD…R-HJ-BREAK). */
export function playOptions(ctx: ReadContext, p: PlayerId): CardId[][] {
  const held = [...ctx.cards(hand(p))];
  const k = Math.min(cardsToPlay(ctx, p), held.length);
  const plays = playsSoFar(ctx);
  const first = trickNo(ctx) === 1;
  let options: CardId[][];
  if (plays.length === 0 && first) {
    // R-HJ-LEAD: the lowest club, and with an extra card one more following the same rules.
    const lead = leadCard(ctx);
    const opener = held.find((id) => {
      const f = faceOf(ctx, id);
      return f.suit === lead.suit && f.rank === lead.rank;
    });
    if (!opener) return [];
    const rest = held.filter((id) => id !== opener);
    options = follow(ctx, rest, "C", k - 1).map((c) => [opener, ...c]);
  } else if (plays.length === 0) {
    // R-HJ-BREAK: no heart lead before hearts are broken, unless only hearts are left.
    const broken = ctx.gameData("broken") === true || ctx.houseRule("heartsBroken") === false;
    const leads = held.filter((id) => broken || suitOf(ctx, id) !== "H");
    options = (leads.length > 0 ? leads : held).map((id) => [id]);
  } else {
    const led = suitOf(ctx, plays[0]?.cards[0] as CardId);
    options = follow(ctx, held, led, k);
  }
  // R-HJ-FIRST: no point cards in the first trick while there is another choice (HJ-2).
  if (first) {
    const clean = options.filter((o) => o.every((id) => !isPoint(ctx, id)));
    if (clean.length > 0) options = clean;
  }
  return options.map((o) => [...o].sort());
}

/**
 * R-HJ-FOLLOW for `k` cards: as many as possible of the led suit — `k` of
 * them when there are enough, otherwise all of them and any others.
 */
function follow(ctx: ReadContext, cards: readonly CardId[], led: Suit, k: number): CardId[][] {
  const ofSuit = cards.filter((id) => suitOf(ctx, id) === led);
  if (ofSuit.length >= k) return choose(ofSuit, k);
  const others = cards.filter((id) => suitOf(ctx, id) !== led);
  return choose(others, k - ofSuit.length).map((c) => [...ofSuit, ...c]);
}

/** Is `cards` (in any order) one of the listed plays? */
function legal(ctx: ReadContext, p: PlayerId, cards: readonly CardId[]): boolean {
  const want = [...cards].sort().join();
  return playOptions(ctx, p).some((o) => o.join() === want);
}

// ── Steps ────────────────────────────────────────────────────────────────────

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    // R-HJ-DEAL: one at a time from the dealer's left; the first ones get any extra card.
    const order = ctx.turnOrder(ctx.leftOf(ctx.dealer));
    const total = ctx.cards(DECK).length;
    const each = Math.floor(total / order.length);
    const extra = total - each * order.length;
    ctx.deal(DECK, order.map(hand), each);
    order.forEach((p, i) => {
      const gets = i < extra ? 1 : 0;
      if (gets) ctx.moveTop(DECK, hand(p));
      ctx.setPlayerData(p, "extra", gets);
      ctx.setPlayerData(p, "points", 0);
    });
    ctx.emit({ type: "dealt", pass: passDirection(ctx) });
  },
};

const pass: StepDef = {
  id: "pass",
  order: 20,
  kind: "lockstep",
  appliesTo: (ctx) => passDirection(ctx) !== "hold",
  validateCommit(ctx, p, payload) {
    const held = ctx.cards(hand(p));
    if (
      !Array.isArray(payload) ||
      payload.length !== PASS_COUNT ||
      new Set(payload).size !== PASS_COUNT ||
      !payload.every((id) => typeof id === "string" && held.includes(id))
    )
      throw new RuleViolation("INVALID_PAYLOAD", `pass ${PASS_COUNT} of your own cards`);
  },
  // A valid commit: the three highest cards.
  commitHint: (ctx, p) =>
    [...ctx.cards(hand(p))].sort((a, b) => highOf(ctx, b) - highOf(ctx, a)).slice(0, PASS_COUNT),
  onCommits(ctx, commits) {
    const dir = passDirection(ctx);
    for (const [p, cards] of Object.entries(commits))
      ctx.moveCards(cards as CardId[], hand(passTarget(ctx, p, dir)));
    for (const p of Object.keys(commits)) ctx.done(p);
    ctx.emit({ type: "cardsPassed", direction: dir });
  },
};

const play: StepDef = {
  id: "play",
  order: 30,
  kind: "turns",
  enter(ctx) {
    ctx.setStepData("trickNo", 1);
    ctx.setStepData("plays", []);
    const lead = leadCard(ctx);
    const holder = ctx.seatOrder.find((p) =>
      ctx.cards(hand(p)).some((id) => {
        const f = faceOf(ctx, id);
        return f.suit === lead.suit && f.rank === lead.rank;
      }),
    );
    ctx.setTurn(holder ?? ctx.leftOf(ctx.dealer));
  },
  actions(ctx, p): ActionDescriptor[] {
    if (ctx.turn !== p) return [];
    const options = playOptions(ctx, p);
    return options.length > 0 ? [{ type: "step", name: "play", payloads: options }] : [];
  },
  onAction(ctx, p, name, payload) {
    if (name !== "play") throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
    const cards = payload as CardId[];
    if (!Array.isArray(cards) || !legal(ctx, p, cards))
      throw new RuleViolation("INVALID_PAYLOAD", "that play isn't allowed now");
    const plays = playsSoFar(ctx);
    // The opening club first, so the led suit is the first card's suit.
    const lead = leadCard(ctx);
    const isLead = (id: CardId) =>
      suitOf(ctx, id) === lead.suit && faceOf(ctx, id).rank === lead.rank;
    const ordered =
      plays.length === 0 && trickNo(ctx) === 1
        ? [...cards.filter(isLead), ...cards.filter((id) => !isLead(id))]
        : [...cards];
    ctx.moveCards(ordered, TRICK);
    plays.push({ player: p, cards: ordered });
    ctx.setStepData("plays", plays as unknown as Json);
    ctx.emit({ type: "played", player: p, cards: ordered.map((id) => ctx.face(id)) });
    if (ctx.gameData("broken") !== true && ordered.some((id) => suitOf(ctx, id) === "H")) {
      ctx.setGameData("broken", true);
      ctx.emit({ type: "heartsBroken", player: p });
    }
    if (plays.length < ctx.activePlayers().length) {
      ctx.endTurn();
      return;
    }
    // R-HJ-FOLLOW: the highest card of the led suit takes the trick.
    const led = suitOf(ctx, plays[0]?.cards[0] as CardId);
    let best: { player: PlayerId; high: number } | null = null;
    for (const pl of plays)
      for (const id of pl.cards)
        if (suitOf(ctx, id) === led && (!best || highOf(ctx, id) > best.high))
          best = { player: pl.player, high: highOf(ctx, id) };
    const winner = (best as { player: PlayerId }).player;
    const trickCards = [...ctx.cards(TRICK)];
    const pts = trickCards.reduce((s, id) => s + pointsOf(faceOf(ctx, id)), 0);
    ctx.moveCards(trickCards, taken(winner));
    ctx.setPlayerData(winner, "points", ((ctx.playerData(winner, "points") as number) ?? 0) + pts);
    const record = {
      trick: trickNo(ctx),
      winner,
      points: pts,
      plays: plays.map((pl) => ({ player: pl.player, cards: pl.cards.map((id) => ctx.face(id)) })),
    };
    ctx.setGameData("lastTrick", record as unknown as Json);
    ctx.emit({ type: "trickWon", player: winner, points: pts, trick: trickNo(ctx) });
    if (ctx.cards(hand(winner)).length === 0) {
      ctx.completeStep();
      return;
    }
    ctx.setStepData("trickNo", trickNo(ctx) + 1);
    ctx.setStepData("plays", []);
    ctx.setTurn(winner);
  },
};

const score: StepDef = {
  id: "score",
  order: 40,
  kind: "auto",
  enter(ctx) {
    const pts: Record<PlayerId, number> = {};
    for (const p of ctx.seatOrder) pts[p] = (ctx.playerData(p, "points") as number) ?? 0;
    // R-HJ-MOON.
    const shooter = ctx.seatOrder.find((p) => pts[p] === ALL_POINTS) ?? null;
    const dealt: Record<PlayerId, number> = {};
    for (const p of ctx.seatOrder) {
      if (shooter === null) dealt[p] = pts[p] as number;
      else if (ctx.houseRule("moon") === "minus26") dealt[p] = p === shooter ? -ALL_POINTS : 0;
      else dealt[p] = p === shooter ? 0 : ALL_POINTS;
      if (dealt[p]) ctx.addScore(p, dealt[p] as number);
    }
    if (shooter) ctx.emit({ type: "moon", player: shooter });
    ctx.recordRound(dealt);
    ctx.setGameData("lastDeal", { round: ctx.round, taken: pts, points: dealt, moon: shooter });
  },
};

// ── The module ────────────────────────────────────────────────────────────────

const totals = (ctx: ReadContext) => ctx.seatOrder.map((p) => ctx.player(p).score);

export const hjarter: GameModule = {
  id: HJARTER,
  players: { min: 3, max: 5 },
  rounds: null,
  houseRules: HOUSE_RULES,
  setup(ctx) {
    ctx.createZone(DECK, { visibility: "hidden" });
    ctx.createZone(OUT, { visibility: "hidden" });
    ctx.createZone(TRICK, { visibility: "public" });
    for (const p of ctx.seatOrder) {
      ctx.createZone(hand(p), { owner: p, visibility: "owner" });
      ctx.createZone(taken(p), { owner: p, visibility: "hidden" });
    }
    const ids = ctx.createCards(standardDeck({ decks: 1, jokers: 0 }) as unknown as Json[], DECK);
    const gone = removed(ctx);
    ctx.moveCards(
      ids.filter((id) =>
        gone.some((f) => f.suit === suitOf(ctx, id) && f.rank === faceOf(ctx, id).rank),
      ),
      OUT,
    );
  },
  roundStart(ctx) {
    for (const p of ctx.seatOrder) {
      ctx.moveAll(hand(p), DECK);
      ctx.moveAll(taken(p), DECK);
    }
    ctx.moveAll(TRICK, DECK);
    ctx.shuffle(DECK);
    ctx.setGameData("broken", false);
    ctx.setGameData("lastTrick", null);
  },
  steps: [deal, pass, play, score],
  isGameOver(ctx) {
    // R-HJ-END: someone at 100 or more; with `playOn`, only once one total is lowest.
    const t = totals(ctx);
    if (Math.max(...t) < LIMIT) return false;
    if (ctx.houseRule("tieBreak") !== "playOn") return true;
    const low = Math.min(...t);
    return t.filter((x) => x === low).length === 1;
  },
  ranking(ctx) {
    const groups = new Map<number, PlayerId[]>();
    for (const p of ctx.seatOrder) {
      const s = ctx.player(p).score;
      groups.set(s, [...(groups.get(s) ?? []), p]);
    }
    return [...groups.keys()].sort((a, b) => a - b).map((s) => groups.get(s) as PlayerId[]);
  },
  view(ctx) {
    const inPlay = ctx.state.step?.id === "play";
    const points: Record<PlayerId, number> = {};
    for (const p of ctx.seatOrder) points[p] = (ctx.playerData(p, "points") as number) ?? 0;
    const out: JsonObject = {
      phase: ctx.state.step?.id ?? null,
      pass: passDirection(ctx),
      trickNo: inPlay ? trickNo(ctx) : 0,
      plays: inPlay
        ? (playsSoFar(ctx).map((pl) => ({
            player: pl.player,
            cards: pl.cards.map((id) => ctx.face(id)),
          })) as unknown as Json)
        : [],
      broken: ctx.gameData("broken") === true,
      points,
      lastTrick: (ctx.gameData("lastTrick") as Json) ?? null,
      lastDeal: (ctx.gameData("lastDeal") as Json) ?? null,
      limit: LIMIT,
    };
    return out;
  },
};
