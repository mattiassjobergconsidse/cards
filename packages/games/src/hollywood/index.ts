/**
 * Hollywood (Swedish contract rummy) for 4–6 players: docs/rules/hollywood/RULES_SPEC.md.
 * Rule IDs (R-HW-…) and house-rule keys refer to that spec and OPEN_QUESTIONS.md.
 *
 * Zones: `stock` (hidden), `discard` (top card visible, or all), `hand:<p>`
 * (owner), and one public zone per meld on the table, `meld:<n>`, whose data
 * holds the meld's owner and layout (joker meanings).
 */
import {
  asFace,
  type Card,
  type Contract,
  extendMeld,
  findContract,
  handValue,
  isJoker,
  type Meld,
  type NaturalFace,
  standardDeck,
} from "@cards/cardlib";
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
import { CONTRACTS, ROUNDS } from "./data/contracts";
import { HOUSE_RULES, meldRules } from "./data/houseRules";
import { PENALTIES } from "./data/penalties";
import { fulfils, resolveMeld, resolveMelds } from "./melding";

export const HOLLYWOOD = "hollywood";
export const hand = (p: PlayerId) => `hand:${p}`;
const STOCK = "stock";
const DISCARD = "discard";

// ── Reading helpers ───────────────────────────────────────────────────────────

const cardOf = (ctx: ReadContext, id: CardId): Card => ({ id, face: asFace(ctx.face(id)) });
export const handOf = (ctx: ReadContext, p: PlayerId): Card[] =>
  ctx.cards(hand(p)).map((id) => cardOf(ctx, id));
const meldZones = (ctx: ReadContext) =>
  Object.keys(ctx.state.zones)
    .filter((z) => z.startsWith("meld:"))
    .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));
const layoutOf = (ctx: ReadContext, zone: string) =>
  ctx.zone(zone).data["layout"] as unknown as Meld;
const melded = (ctx: ReadContext, p: PlayerId) => ctx.playerData(p, "melded") === true;
const phase = (ctx: ReadContext) => (ctx.stepData("phase") as string | undefined) ?? "draw";
const isRound6 = (ctx: ReadContext) => ctx.round === ROUNDS;
const flag = (ctx: ReadContext, key: string) => ctx.houseRule(key) === true;

/** The contract of the current round as the solver should see it. */
function contractNow(ctx: ReadContext): Contract {
  const base = CONTRACTS[ctx.round - 1] as Contract;
  return { ...base, useAllCards: isRound6(ctx) };
}

/** Can the stock give a card, possibly after reshuffling the discard pile (R-HW-STOCK)? */
/**
 * How many times a round's stock may be rebuilt from the discard pile
 * (R-HW-STOCK, HW-30). When it runs out once more, the round ends: with some
 * house rules nobody may be able to go out, and the cards would cycle forever.
 */
export const MAX_REFILLS = 3;

const refills = (ctx: ReadContext) => (ctx.gameData("refills") as number | undefined) ?? 0;

function stockCanGive(ctx: ReadContext): boolean {
  if (ctx.cards(STOCK).length > 0) return true;
  return (
    ctx.houseRule("stockEmpty") === "reshuffle" &&
    ctx.cards(DISCARD).length > 1 &&
    refills(ctx) < MAX_REFILLS
  );
}

/** Draw the top stock card into a hand, reshuffling if needed. False if nothing to draw. */
function drawFromStock(ctx: StepContext, p: PlayerId): boolean {
  if (ctx.cards(STOCK).length === 0) {
    if (!stockCanGive(ctx)) return false;
    const below = ctx.cards(DISCARD).slice(0, -1);
    ctx.moveCards([...below], STOCK);
    ctx.shuffle(STOCK);
    ctx.setGameData("refills", refills(ctx) + 1);
    ctx.emit({ type: "stockRefilled", cards: below.length });
  }
  ctx.moveTop(STOCK, hand(p));
  return true;
}

/** Who may buy the discard now (R-HW-BUY, HW-11/12/13). */
function buyers(ctx: ReadContext, p: PlayerId): PlayerId[] {
  const max = ctx.houseRule("maxBuysPerRound") as number;
  const last = ctx.gameData("lastDiscarder") as PlayerId | null | undefined;
  return ctx
    .activePlayers()
    .filter((o) => o !== p && o !== last)
    .filter((o) => max === 0 || ((ctx.playerData(o, "buys") as number | undefined) ?? 0) < max)
    .filter((o) => flag(ctx, "buyAfterMeld") || !melded(ctx, o));
}

/** A solution for laying down the contract now, or null (also used as the UI/bot hint). */
/**
 * Recent `meldHint` results. The engine asks for legal actions both to list
 * them and to check an action against them, so the same hand is solved
 * again and again. Keyed by everything the answer depends on; deterministic,
 * so replays are unaffected.
 */
const hintCache = new Map<string, Meld[] | null>();
const HINT_CACHE_SIZE = 256;

function meldHint(ctx: ReadContext, p: PlayerId): Meld[] | null {
  const cards = handOf(ctx, p);
  const rules = meldRules(ctx);
  const contract = contractNow(ctx);
  const lastDiscard = isRound6(ctx) && !flag(ctx, "round6NoDiscard");
  const key = JSON.stringify([
    ctx.round,
    lastDiscard,
    rules,
    cards.map((c) => [c.id, c.face]).sort((a, b) => ((a[0] as string) < (b[0] as string) ? -1 : 1)),
  ]);
  if (hintCache.has(key)) return hintCache.get(key) ?? null;
  // Round 6 with a final discard: the melds use every card but one.
  const goal = lastDiscard ? { ...contract, useAllCards: false, leaveExactly: 1 } : contract;
  const hint = (findContract(cards, goal, rules)?.melds as Meld[] | undefined) ?? null;
  if (hintCache.size >= HINT_CACHE_SIZE) hintCache.delete(hintCache.keys().next().value as string);
  hintCache.set(key, hint);
  return hint;
}

interface LayOffOption {
  readonly card: CardId;
  readonly zone: string;
  readonly end: "set" | "low" | "high";
  readonly layout: Meld;
}

/** Every card a player can lay off, where, and how (R-HW-LAYOFF). */
function layOffs(ctx: ReadContext, p: PlayerId): LayOffOption[] {
  const rules = meldRules(ctx);
  const out: LayOffOption[] = [];
  for (const zone of meldZones(ctx)) {
    const layout = layoutOf(ctx, zone);
    for (const card of handOf(ctx, p)) {
      for (const grown of extendMeld(layout, card, rules)) {
        const end = grown.kind === "set" ? "set" : grown.cards[0]?.id === card.id ? "low" : "high";
        out.push({ card: card.id, zone, end, layout: grown });
      }
    }
  }
  return out;
}

interface SwapOption {
  readonly card: CardId;
  readonly zone: string;
  readonly joker: CardId;
}

/** Natural cards that could replace a joker on the table (`jokerSwap`, HW-19). */
function jokerSwaps(ctx: ReadContext, p: PlayerId): SwapOption[] {
  const out: SwapOption[] = [];
  const dupes = flag(ctx, "duplicatesInSets");
  for (const zone of meldZones(ctx)) {
    const layout = layoutOf(ctx, zone);
    for (const placed of layout.cards) {
      if (!placed.joker) continue;
      for (const card of handOf(ctx, p)) {
        if (isJoker(card.face)) continue;
        const f = card.face as NaturalFace;
        const fits =
          layout.kind === "run"
            ? f.rank === placed.rank && f.suit === placed.suit
            : f.rank === placed.rank &&
              (dupes || !layout.cards.some((c) => !c.joker && c.suit === f.suit));
        if (fits) out.push({ card: card.id, zone, joker: placed.id });
      }
    }
  }
  return out;
}

// ── Changing the game ─────────────────────────────────────────────────────────

/** Put a meld on the table as a new public zone. */
function layDown(ctx: StepContext, p: PlayerId, meld: Meld): string {
  const n = ((ctx.gameData("meldCount") as number | undefined) ?? 0) + 1;
  ctx.setGameData("meldCount", n);
  const zone = `meld:${n}`;
  ctx.createZone(zone, {
    owner: p,
    visibility: "public",
    data: { layout: meld as unknown as Json },
  });
  ctx.moveCards(
    meld.cards.map((c) => c.id),
    zone,
  );
  return zone;
}

function goOut(ctx: StepContext, p: PlayerId): void {
  ctx.setGameData("wentOut", p);
  ctx.emit({ type: "wentOut", player: p });
  ctx.completeStep();
}

/** End the round without anyone going out (R-HW-STOCK). */
function stuck(ctx: StepContext): void {
  ctx.setGameData("wentOut", null);
  ctx.emit({ type: "roundStuck" });
  ctx.completeStep();
}

/** After cards leave a hand: going out if it is empty (R-HW-OUT). */
function checkOut(ctx: StepContext, p: PlayerId): boolean {
  if (ctx.cards(hand(p)).length > 0) return false;
  goOut(ctx, p);
  return true;
}

function nextTurn(ctx: StepContext): void {
  ctx.endTurn();
  ctx.setStepData("phase", "draw");
  ctx.setStepData("taken", null);
  ctx.setStepData("meldedNow", false);
}

// ── Steps ─────────────────────────────────────────────────────────────────────

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    ctx.deal(STOCK, ctx.turnOrder().map(hand), 10); // R-HW-SETUP-3
    ctx.moveTop(STOCK, DISCARD);
  },
};

const play: StepDef = {
  id: "play",
  order: 20,
  kind: "turns",
  enter(ctx) {
    ctx.setStepData("phase", "draw");
    ctx.setStepData("taken", null);
    ctx.setStepData("meldedNow", false);
  },
  sync(ctx) {
    // R-HW-STOCK: a turn starts and the stock can't give a card, even after
    // reshuffling (or `stockEmpty` is "endRound" and it is empty): the round ends.
    if (ctx.state.step?.complete || ctx.turn === null || phase(ctx) !== "draw" || ctx.reaction)
      return;
    const endNow = ctx.houseRule("stockEmpty") === "endRound" && ctx.cards(STOCK).length === 0;
    if (endNow || !stockCanGive(ctx)) stuck(ctx);
  },

  actions(ctx, p): ActionDescriptor[] {
    const out: ActionDescriptor[] = [];
    if (phase(ctx) === "draw") {
      if (ctx.cards(DISCARD).length > 0)
        out.push({ type: "step", name: "takeDiscard", payloads: [null] });
      if (stockCanGive(ctx)) out.push({ type: "step", name: "drawStock", payloads: [null] });
      return out;
    }
    const cards = ctx.cards(hand(p));
    if (!melded(ctx, p)) {
      const hint = meldHint(ctx, p);
      if (hint) out.push({ type: "step", name: "meld", hint: { melds: hint as unknown as Json } });
    } else {
      const meldedNow = ctx.stepData("meldedNow") === true;
      if (flag(ctx, "layOffSameTurn") || !meldedNow) {
        const options = layOffs(ctx, p);
        if (options.length > 0)
          out.push({
            type: "step",
            name: "layOff",
            payloads: options.map((o) => ({ card: o.card, zone: o.zone, end: o.end })),
          });
      }
      if (flag(ctx, "jokerSwap")) {
        const swaps = jokerSwaps(ctx, p);
        if (swaps.length > 0)
          out.push({
            type: "step",
            name: "swapJoker",
            payloads: swaps.map((s) => ({ card: s.card, zone: s.zone })),
          });
      }
      if (flag(ctx, "newMeldsAfterContract")) out.push({ type: "step", name: "newMeld" });
    }
    // Discard (R-HW-DISCARD): not the card just taken (HW-14) unless it's the only one;
    // not the last card if going out by discarding is off (HW-4) or in round 6 (HW-5).
    const taken = ctx.stepData("taken") as CardId | null | undefined;
    let discards = cards.filter(
      (c) => flag(ctx, "rediscardTaken") || c !== taken || cards.length === 1,
    );
    const lastCardBlocked =
      cards.length === 1 &&
      (!flag(ctx, "goOutByDiscard") || (isRound6(ctx) && flag(ctx, "round6NoDiscard")));
    if (lastCardBlocked) discards = [];
    if (discards.length > 0)
      out.push({ type: "step", name: "discard", payloads: discards.map((c): Json => c) });
    else out.push({ type: "step", name: "endTurn", payloads: [null] });
    return out;
  },

  onAction(ctx, p, name, payload) {
    switch (name) {
      case "takeDiscard": {
        const id = ctx.top(DISCARD) as CardId;
        ctx.moveTop(DISCARD, hand(p));
        ctx.setStepData("taken", id);
        ctx.setStepData("phase", "play");
        return;
      }
      case "drawStock": {
        const top = ctx.top(DISCARD);
        const eligible = buyers(ctx, p);
        if (top !== undefined && eligible.length > 0) {
          // R-HW-BUY: the others may buy the discard.
          ctx.openReaction({
            topic: "buy",
            from: p,
            invited: eligible,
            options: ["pass", "buy"],
            data: { card: top },
          });
          return;
        }
        drawFromStock(ctx, p);
        ctx.setStepData("phase", "play");
        return;
      }
      case "meld": {
        const cards = handOf(ctx, p);
        const rules = meldRules(ctx);
        const melds = resolveMelds(payload, cards, rules);
        const used = melds.reduce((n, m) => n + m.cards.length, 0);
        const round6 = isRound6(ctx);
        const contract = CONTRACTS[ctx.round - 1] as Contract;
        const ok = fulfils(melds, contract, {
          longer: flag(ctx, "contractMeldsMayBeLonger") || round6,
          extra: flag(ctx, "extraMeldsAtFirstMeld") && !round6,
        });
        if (!ok)
          throw new RuleViolation("CONTRACT_NOT_MET", "these melds don't fulfil the contract");
        if (round6) {
          const leave = flag(ctx, "round6NoDiscard") ? 0 : 1;
          if (cards.length - used !== leave)
            throw new RuleViolation(
              "CONTRACT_NOT_MET",
              "in round 6 the melds must use your whole hand (R-HW-R6)",
            );
        }
        const zones = melds.map((m) => layDown(ctx, p, m));
        ctx.setPlayerData(p, "melded", true);
        ctx.setStepData("meldedNow", true);
        ctx.emit({ type: "melded", player: p, zones });
        checkOut(ctx, p);
        return;
      }
      case "layOff": {
        // The engine only passes payloads that actions() listed, so the option exists.
        const want = payload as { card: CardId; zone: string; end: string };
        const option = layOffs(ctx, p).find(
          (o) => o.card === want.card && o.zone === want.zone && o.end === want.end,
        ) as LayOffOption;
        ctx.moveCards([option.card], option.zone, option.end === "low" ? "bottom" : "top");
        ctx.setZoneData(option.zone, "layout", option.layout as unknown as Json);
        ctx.emit({ type: "laidOff", player: p, card: option.card, zone: option.zone });
        checkOut(ctx, p);
        return;
      }
      case "swapJoker": {
        // As for layOff, the option exists. The zone's card order isn't
        // meaningful after a swap: the layout is (UIs draw melds from it).
        const want = payload as { card: CardId; zone: string };
        const option = jokerSwaps(ctx, p).find(
          (o) => o.card === want.card && o.zone === want.zone,
        ) as SwapOption;
        const layout = layoutOf(ctx, option.zone);
        const face = asFace(ctx.face(option.card)) as NaturalFace;
        const cards = layout.cards.map((c) =>
          c.id === option.joker
            ? { id: option.card, joker: false, rank: face.rank, suit: face.suit }
            : c,
        );
        ctx.moveCards([option.card], option.zone);
        ctx.moveCards([option.joker], hand(p));
        ctx.setZoneData(option.zone, "layout", { ...layout, cards } as unknown as Json);
        ctx.emit({ type: "jokerSwapped", player: p, zone: option.zone });
        return;
      }
      case "newMeld": {
        const meld = resolveMeld(payload ?? null, handOf(ctx, p), meldRules(ctx));
        const zone = layDown(ctx, p, meld);
        ctx.emit({ type: "melded", player: p, zones: [zone] });
        checkOut(ctx, p);
        return;
      }
      case "discard": {
        ctx.moveCards([payload as CardId], DISCARD);
        ctx.setGameData("lastDiscarder", p);
        if (!checkOut(ctx, p)) nextTurn(ctx);
        return;
      }
      case "endTurn":
        nextTurn(ctx);
        return;
      // No default: the engine only passes actions that actions() listed.
    }
  },

  onReactionClosed(ctx, reaction, answers) {
    // R-HW-BUY / HW-10: the player in turn draws first, then the nearest buyer.
    const p = reaction.from;
    drawFromStock(ctx, p);
    const wanting = Object.keys(answers).filter((o) => answers[o] === "buy");
    const buyer = ctx.nearestAfter(p, wanting);
    if (buyer !== undefined && ctx.top(DISCARD) !== undefined) {
      // A buy needs a penalty card: from the stock, or a rebuild from what's left of the pile.
      const pile = ctx.cards(DISCARD).length - 1;
      const penaltyOk =
        ctx.cards(STOCK).length > 0 ||
        (ctx.houseRule("stockEmpty") === "reshuffle" && pile > 1 && refills(ctx) < MAX_REFILLS);
      if (!penaltyOk) {
        ctx.emit({ type: "buyRefused", player: buyer });
      } else {
        const card = ctx.top(DISCARD) as CardId;
        ctx.moveTop(DISCARD, hand(buyer));
        drawFromStock(ctx, buyer);
        ctx.setPlayerData(
          buyer,
          "buys",
          ((ctx.playerData(buyer, "buys") as number | undefined) ?? 0) + 1,
        );
        ctx.emit({ type: "bought", player: buyer, card });
      }
    }
    ctx.setStepData("phase", "play");
  },
};

const score: StepDef = {
  id: "score",
  order: 30,
  kind: "auto",
  enter(ctx) {
    // R-HW-SCORE: penalty points for cards in hand; the player who went out scores 0 (− bonus).
    const out = ctx.gameData("wentOut") as PlayerId | null;
    const bonus = ctx.houseRule("goOutBonus") as number;
    const points: Record<PlayerId, number> = {};
    for (const p of ctx.seatOrder) {
      points[p] = p === out ? 0 - bonus : handValue(handOf(ctx, p), PENALTIES);
      if (points[p] !== 0) ctx.addScore(p, points[p] as number);
    }
    ctx.recordRound(points);
    // The hands are shown to everyone when they are counted (R-HW-SCORE). Faces
    // only: card IDs carry over to the next round's shuffle and must not leak.
    ctx.setGameData("lastRound", {
      round: ctx.round,
      wentOut: out,
      hands: Object.fromEntries(
        ctx.seatOrder.map((p) => [p, handOf(ctx, p).map((c) => c.face as unknown as Json)]),
      ),
      points,
    });
  },
};

// ── The module ────────────────────────────────────────────────────────────────

function jokerCount(ctx: ReadContext): number {
  const j = ctx.houseRule("jokers");
  return j === "players" ? ctx.seatOrder.length : (j as number);
}

export const hollywood: GameModule = {
  id: HOLLYWOOD,
  players: { min: 4, max: 6 },
  rounds: ROUNDS,
  houseRules: HOUSE_RULES,
  setup(ctx) {
    ctx.createZone(STOCK, { visibility: "hidden" });
    ctx.createZone(DISCARD, {
      visibility: ctx.houseRule("discardVisible") === "all" ? "public" : "top",
    });
    for (const p of ctx.seatOrder) ctx.createZone(hand(p), { owner: p, visibility: "owner" });
    const faces = standardDeck({ decks: 2, jokers: jokerCount(ctx) }); // R-HW-SETUP-2
    ctx.createCards(faces as unknown as Json[], STOCK);
  },
  roundStart(ctx) {
    // Gather every card (hands, discard, melds) into the stock and shuffle.
    for (const z of Object.keys(ctx.state.zones)) {
      if (z !== STOCK) ctx.moveAll(z, STOCK);
      if (z.startsWith("meld:")) ctx.removeZone(z);
    }
    ctx.shuffle(STOCK);
    ctx.setGameData("wentOut", null);
    ctx.setGameData("lastDiscarder", null);
    ctx.setGameData("refills", 0);
    for (const p of ctx.seatOrder) {
      ctx.setPlayerData(p, "melded", false);
      ctx.setPlayerData(p, "buys", 0);
    }
  },
  steps: [deal, play, score],
  ranking(ctx) {
    // R-HW-END: lowest total first; ties shared or broken by the last rounds (HW-27).
    const lastRounds = ctx.houseRule("tieBreak") === "lastRounds";
    const key = (p: PlayerId): number[] => [
      ctx.player(p).score,
      ...(lastRounds ? [...ctx.state.results].reverse().map((r) => r.points[p] ?? 0) : []),
    ];
    const cmp = (a: PlayerId, b: PlayerId) => {
      const [x, y] = [key(a), key(b)];
      for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0);
      return 0;
    };
    const places: PlayerId[][] = [];
    for (const p of [...ctx.seatOrder].sort(cmp)) {
      const last = places[places.length - 1];
      if (last?.[0] !== undefined && cmp(last[0], p) === 0) last.push(p);
      else places.push([p]);
    }
    return places;
  },
  view(ctx) {
    const contract = CONTRACTS[ctx.round - 1] as Contract;
    return {
      contract: {
        round: ctx.round,
        parts: contract.parts.map((p) => ({ kind: p.kind, min: p.min })),
        runsDistinctSuits: contract.runsDistinctSuits === true,
        wholeHand: contract.useAllCards === true,
      },
      phase: ctx.state.step?.id === "play" ? phase(ctx) : null,
      melded: Object.fromEntries(ctx.seatOrder.map((p) => [p, melded(ctx, p)])),
      buys: Object.fromEntries(
        ctx.seatOrder.map((p) => [p, (ctx.playerData(p, "buys") as number | undefined) ?? 0]),
      ),
      lastDiscarder: (ctx.gameData("lastDiscarder") as PlayerId | null | undefined) ?? null,
      wentOut: (ctx.gameData("wentOut") as PlayerId | null | undefined) ?? null,
      /** The last scored round: who went out, every hand left (faces only) and the points. */
      lastRound: (ctx.gameData("lastRound") as Json | undefined) ?? null,
    };
  },
};
