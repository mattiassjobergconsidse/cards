/**
 * miniCards: a small MADE-UP card game for engine tests (PLAN.md Phase 2). It
 * is not a real game. It exists to exercise every engine feature that
 * Hollywood and Skitgubbe need, without either game's rules:
 *
 * - zones of every visibility: hidden stock, top-visible discard, public pile,
 *   secret burned cards, owner-visible hands, one blind card per player;
 * - every step kind: auto (deal, score), lockstep (bid), sequential (announce),
 *   simultaneous (ready), turns (play);
 * - a reaction (others may claim the discard when the player in turn draws
 *   from the stock; nearest in turn order wins; penalty card as a house rule);
 * - prompts (chooseOne after a 1, chooseCards after a 7);
 * - playing a blind card (revealed by moving it to the public pile), burning
 *   the pile with an 8 and playing again, moving whole zones;
 * - two rounds: round 1 ends when someone empties their hand; in round 2
 *   players finish one by one until one is left;
 * - refilling the stock from the discard pile, keeping its top card.
 *
 * Faces are `{ r: 1–8, s: 0–2 }` (24 cards).
 */
import type { ReadContext, StepContext } from "../contexts";
import type { GameModule, StepDef } from "../registry";
import type { ActionDescriptor, CardId, Json, PlayerId } from "../types";
import { RuleViolation } from "../types";

export interface MiniFace {
  readonly r: number;
  readonly s: number;
}

export const MINI_FACES: MiniFace[] = Array.from({ length: 24 }, (_, i) => ({
  r: (i % 8) + 1,
  s: Math.floor(i / 8),
}));

export const hand = (p: PlayerId) => `hand:${p}`;
export const down = (p: PlayerId) => `down:${p}`;

const rank = (ctx: ReadContext, card: CardId) => (ctx.face(card) as unknown as MiniFace).r;

const phase = (ctx: ReadContext) => (ctx.stepData("phase") as string | undefined) ?? "draw";

/** Cards left to play: hand plus the blind card. */
const cardsLeft = (ctx: ReadContext, p: PlayerId) =>
  ctx.cards(hand(p)).length + ctx.cards(down(p)).length;

/** Refill an empty stock from the discard pile, keeping its top card. */
function refillStock(ctx: StepContext): void {
  if (ctx.cards("stock").length > 0) return;
  const below = ctx.cards("discard").slice(0, -1);
  if (below.length === 0) return;
  ctx.moveCards([...below], "stock");
  ctx.shuffle("stock");
}

function canDrawStock(ctx: ReadContext): boolean {
  return ctx.cards("stock").length > 0 || ctx.cards("discard").length > 1;
}

/** After a card leaves a player: in round 2 they may finish; the step may end. */
function afterShedding(ctx: StepContext, p: PlayerId): boolean {
  if (cardsLeft(ctx, p) > 0) return false;
  if (ctx.round === 1) {
    ctx.emit({ type: "wentOut", player: p });
    ctx.completeStep();
    return true;
  }
  ctx.finishPlayer(p);
  if (ctx.activePlayers().length <= 1) ctx.completeStep();
  else ctx.endTurn();
  ctx.setStepData("phase", "draw");
  return true;
}

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    const n = ctx.houseRule("handSize") as number;
    const players = ctx.turnOrder();
    ctx.deal("stock", players.map(hand), n);
    ctx.deal("stock", players.map(down), 1);
    ctx.moveTop("stock", "discard", 1);
  },
};

const bid: StepDef = {
  id: "bid",
  order: 20,
  kind: "lockstep",
  commitOptions: () => [0, 1],
  onCommits(ctx, commits) {
    for (const [p, b] of Object.entries(commits)) {
      ctx.setPlayerData(p, "bid", b);
      ctx.done(p);
    }
    ctx.emit({ type: "bidsRevealed", bids: commits as Record<string, Json> });
  },
};

const announce: StepDef = {
  id: "announce",
  order: 30,
  kind: "sequential",
  onTurn(ctx, p) {
    ctx.emit({ type: "yourTurnToAnnounce", only: [p] });
  },
  actions: () => [{ type: "step", name: "announce", payloads: [null] }],
  onAction(ctx, p) {
    ctx.done(p);
  },
};

const ready: StepDef = {
  id: "ready",
  order: 35,
  kind: "simultaneous",
  actions: () => [{ type: "step", name: "ready", payloads: [null] }],
  onAction(ctx, p) {
    ctx.done(p);
  },
};

const play: StepDef = {
  id: "play",
  order: 40,
  kind: "turns",
  enter(ctx) {
    ctx.setStepData("phase", "draw");
  },
  actions(ctx, p): ActionDescriptor[] {
    const out: ActionDescriptor[] = [];
    if (phase(ctx) === "draw") {
      if (canDrawStock(ctx)) out.push({ type: "step", name: "drawStock", payloads: [null] });
      if (ctx.cards("discard").length > 0)
        out.push({ type: "step", name: "takeDiscard", payloads: [null] });
      if (out.length === 0) out.push({ type: "step", name: "skipDraw", payloads: [null] });
      return out;
    }
    const cards = ctx.cards(hand(p)).map((c): Json => c);
    if (cards.length > 0) {
      out.push({ type: "step", name: "play", payloads: cards });
      out.push({ type: "step", name: "discard", payloads: cards });
    }
    if (ctx.cards(down(p)).length > 0) out.push({ type: "step", name: "flip", payloads: [null] });
    return out;
  },
  onAction(ctx, p, name, payload) {
    switch (name) {
      case "skipDraw":
        ctx.setStepData("phase", "play");
        return;
      case "takeDiscard":
        ctx.moveTop("discard", hand(p));
        ctx.setStepData("phase", "play");
        return;
      case "drawStock": {
        const others = ctx.activePlayers().filter((o) => o !== p);
        const top = ctx.top("discard");
        if (top !== undefined && others.length > 0) {
          ctx.openReaction({
            topic: "claim",
            from: p,
            invited: others,
            options: ["pass", "claim"],
            data: { card: top },
          });
          return;
        }
        refillStock(ctx);
        ctx.moveTop("stock", hand(p));
        ctx.setStepData("phase", "play");
        return;
      }
      case "play": {
        const card = payload as CardId;
        ctx.moveCards([card], "pile");
        const r = rank(ctx, card);
        if (r === 8) {
          ctx.moveAll("pile", "burned");
          ctx.emit({ type: "burned", player: p });
        } else if (r === 1) {
          ctx.prompt(p, { kind: "chooseOne", options: [1, 2] }, "bonus");
        } else if (r === 7 && ctx.cards(hand(p)).length > 0) {
          ctx.prompt(
            p,
            { kind: "chooseCards", cards: [...ctx.cards(hand(p))], min: 0, max: 1 },
            "giveAway",
          );
        }
        afterShedding(ctx, p);
        return;
      }
      case "flip":
        ctx.moveTop(down(p), "pile");
        afterShedding(ctx, p);
        return;
      case "discard":
        ctx.moveCards([payload as CardId], "discard");
        if (!afterShedding(ctx, p)) {
          ctx.endTurn();
          ctx.setStepData("phase", "draw");
        }
        return;
      default:
        throw new RuleViolation("ACTION_NOT_ALLOWED", name);
    }
  },
  onPrompt(ctx, p, prompt, answer) {
    if (prompt.topic === "bonus" && prompt.kind === "chooseOne") {
      ctx.addScore(p, prompt.options[answer as number] as number);
      return;
    }
    const picked = answer as CardId[];
    const to = ctx.nextActive(p);
    if (picked.length > 0 && to !== undefined) {
      ctx.moveCards(picked, hand(to));
      ctx.emit({ type: "gaveAway", from: p, to });
      // Giving away the last card can empty the player's hand.
      afterShedding(ctx, p);
    }
  },
  onReactionClosed(ctx, reaction, answers) {
    const p = reaction.from;
    const claimants = Object.keys(answers).filter((o) => answers[o] === "claim");
    const winner = ctx.nearestAfter(p, claimants);
    refillStock(ctx);
    if (ctx.cards("stock").length > 0) ctx.moveTop("stock", hand(p));
    if (winner !== undefined && ctx.top("discard") !== undefined) {
      ctx.moveTop("discard", hand(winner));
      refillStock(ctx);
      if (ctx.houseRule("claimPenalty") === true && ctx.cards("stock").length > 0)
        ctx.moveTop("stock", hand(winner));
      ctx.emit({ type: "claimed", player: winner });
    }
    ctx.setStepData("phase", "play");
  },
};

const score: StepDef = {
  id: "score",
  order: 50,
  kind: "auto",
  enter(ctx) {
    const points: Record<PlayerId, number> = {};
    for (const p of ctx.seatOrder) {
      points[p] = cardsLeft(ctx, p);
      if (points[p] > 0) ctx.addScore(p, points[p]);
    }
    ctx.recordRound(points);
  },
};

export const miniCards: GameModule = {
  id: "mini",
  players: { min: 2, max: 4 },
  rounds: 2,
  houseRules: [
    { key: "claimPenalty", values: [true, false], default: true, source: "test" },
    { key: "handSize", values: [2, 3], default: 3, source: "test" },
  ],
  setup(ctx) {
    ctx.createZone("stock", { visibility: "hidden" });
    ctx.createZone("discard", { visibility: "top" });
    ctx.createZone("pile", { visibility: "public" });
    ctx.createZone("burned", { visibility: "secret" });
    for (const p of ctx.seatOrder) {
      ctx.createZone(hand(p), { owner: p, visibility: "owner" });
      ctx.createZone(down(p), { owner: p, visibility: "blind" });
    }
    ctx.createCards(MINI_FACES as unknown as Json[], "stock");
  },
  roundStart(ctx) {
    // Gather every card back into the stock and shuffle.
    for (const z of Object.keys(ctx.state.zones)) if (z !== "stock") ctx.moveAll(z, "stock");
    ctx.shuffle("stock");
  },
  steps: [deal, bid, announce, ready, play, score],
  ranking(ctx) {
    const byScore = [...ctx.seatOrder].sort(
      (a, b) =>
        ctx.player(a).score - ctx.player(b).score ||
        (ctx.player(a).finished ?? 99) - (ctx.player(b).finished ?? 99),
    );
    const places: PlayerId[][] = [];
    for (const p of byScore) {
      const last = places[places.length - 1];
      const prev = last?.[0];
      if (
        prev !== undefined &&
        ctx.player(prev).score === ctx.player(p).score &&
        ctx.player(prev).finished === ctx.player(p).finished
      )
        last?.push(p);
      else places.push([p]);
    }
    return places;
  },
  view(ctx) {
    return { phase: ctx.state.step?.id === "play" ? phase(ctx) : null };
  },
};
