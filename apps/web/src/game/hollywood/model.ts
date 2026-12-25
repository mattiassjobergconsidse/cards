/**
 * The Hollywood table as the UI needs it (PLAN.md Phase 9), computed from the
 * player's own view and legal actions only. Everything here is pure, so the
 * screen stays thin and the rules for what the player may do come from the
 * engine (every button maps to a listed action).
 */
import {
  asFace,
  type Card,
  type Contract,
  type ContractPart,
  cardValue,
  isJoker,
  type Meld,
  type MeldRules,
  meldLayouts,
  type Rank,
  type StandardFace,
  type Suit,
  sortCards,
} from "@cards/cardlib";
import type { ActionDescriptor, CardId, Json, PlayerId, PlayerView, ZoneView } from "@cards/engine";
import { HOLLYWOOD_PENALTIES, hollywoodMeldRules } from "@cards/games";
import type { MeldCard } from "../../cards/Meld";

export const STOCK = "stock";
export const DISCARD = "discard";
export const handZone = (p: PlayerId): string => `hand:${p}`;

export interface LayOffMove {
  readonly card: CardId;
  readonly zone: string;
  readonly end: string;
}
export interface SwapMove {
  readonly card: CardId;
  readonly zone: string;
}

export interface TableMeld {
  readonly zone: string;
  readonly owner: PlayerId | null;
  readonly kind: "set" | "run";
  readonly cards: readonly MeldCard[];
}

export interface Seat {
  readonly id: PlayerId;
  readonly name: string;
  readonly cards: number;
  readonly score: number;
  readonly melded: boolean;
  readonly turn: boolean;
  readonly dealer: boolean;
}

export interface BuyQuestion {
  readonly reaction: string;
  /** Who drew from the stock (and so opened the question). */
  readonly from: PlayerId;
  readonly card: StandardFace | null;
  readonly invited: readonly PlayerId[];
  readonly answered: readonly PlayerId[];
  /** This player may still answer. */
  readonly canAnswer: boolean;
  readonly mine: Json | null;
}

export interface Table {
  readonly me: PlayerId | null;
  readonly round: number;
  readonly rounds: number;
  readonly contract: Contract;
  readonly turn: PlayerId | null;
  readonly myTurn: boolean;
  readonly phase: "draw" | "play" | null;
  readonly finished: boolean;
  readonly hand: readonly Card[];
  readonly stock: number;
  readonly discard: { readonly count: number; readonly top: StandardFace | null };
  /** Every player in seat order, starting with the one after this player. */
  readonly seats: readonly Seat[];
  readonly melds: readonly TableMeld[];
  readonly iMelded: boolean;
  readonly rules: MeldRules;
  readonly can: {
    readonly drawStock: boolean;
    readonly takeDiscard: boolean;
    /** A solution to lay the contract down now (the engine's hint), or null. */
    readonly meld: readonly Meld[] | null;
    readonly newMeld: boolean;
    readonly endTurn: boolean;
    readonly discard: ReadonlySet<CardId>;
    readonly layOff: readonly LayOffMove[];
    readonly swap: readonly SwapMove[];
    readonly arrange: boolean;
  };
  readonly buy: BuyQuestion | null;
}

const step = (actions: readonly ActionDescriptor[], name: string) =>
  actions.find(
    (a): a is Extract<ActionDescriptor, { type: "step" }> => a.type === "step" && a.name === name,
  );

const isObj = (x: unknown): x is Record<string, Json> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

function cardsOf(zone: ZoneView | undefined): Card[] {
  return (zone?.cards ?? []).flatMap((c) => (c ? [{ id: c.id, face: asFace(c.face) }] : []));
}

function contractOf(extras: Record<string, Json>): Contract {
  const c = isObj(extras["contract"]) ? extras["contract"] : {};
  const parts = Array.isArray(c["parts"])
    ? (c["parts"] as Json[]).flatMap((p) =>
        isObj(p) && (p["kind"] === "set" || p["kind"] === "run") && typeof p["min"] === "number"
          ? [{ kind: p["kind"], min: p["min"] } as ContractPart]
          : [],
      )
    : [];
  return {
    parts,
    runsDistinctSuits: c["runsDistinctSuits"] === true,
    useAllCards: c["wholeHand"] === true,
  };
}

/** A meld on the table, drawn from its layout (joker meanings) and its zone's cards. */
export function meldOf(zone: ZoneView): TableMeld | null {
  const layout = zone.data["layout"];
  if (!isObj(layout) || !Array.isArray(layout["cards"])) return null;
  const faces = new Map(cardsOf(zone).map((c) => [c.id, c.face]));
  const cards: MeldCard[] = (layout["cards"] as Json[]).flatMap((p) => {
    if (!isObj(p) || typeof p["id"] !== "string") return [];
    const face = faces.get(p["id"]);
    if (!face) return [];
    const standsFor =
      p["joker"] === true && typeof p["rank"] === "number"
        ? {
            rank: p["rank"] as Rank,
            suit: typeof p["suit"] === "string" ? (p["suit"] as Suit) : null,
          }
        : undefined;
    return [{ id: p["id"], face, ...(standsFor ? { standsFor } : {}) }];
  });
  return {
    zone: zone.id,
    owner: zone.owner,
    kind: layout["kind"] === "run" ? "run" : "set",
    cards,
  };
}

export function tableOf(
  view: PlayerView,
  me: PlayerId | null,
  actions: readonly ActionDescriptor[],
): Table {
  const extras = view.extras as Record<string, Json>;
  const melded = isObj(extras["melded"]) ? extras["melded"] : {};
  const phase = extras["phase"] === "draw" || extras["phase"] === "play" ? extras["phase"] : null;
  const zones = view.zones;
  const order = view.seatOrder;
  const start = me ? (order.indexOf(me) + 1) % order.length : 0;
  const rotated = [...order.slice(start), ...order.slice(0, start)];
  const seats = rotated.map((id) => ({
    id,
    name: view.players[id]?.name ?? id,
    cards: zones[handZone(id)]?.count ?? 0,
    score: view.players[id]?.score ?? 0,
    melded: melded[id] === true,
    turn: view.turn === id,
    dealer: view.dealer === id,
  }));
  const discardCards = cardsOf(zones[DISCARD]);
  const melds = Object.values(zones)
    .filter((z) => z.id.startsWith("meld:"))
    .sort((a, b) => Number(a.id.slice(5)) - Number(b.id.slice(5)))
    .flatMap((z) => meldOf(z) ?? []);
  const discard = step(actions, "discard");
  const layOff = step(actions, "layOff");
  const swap = step(actions, "swapJoker");
  const hint = step(actions, "meld")?.hint;
  const reaction = view.reaction;
  let buy: BuyQuestion | null = null;
  if (reaction?.topic === "buy") {
    const data = isObj(reaction.data) ? reaction.data : {};
    const top =
      discardCards.find((c) => c.id === data["card"]) ?? discardCards[discardCards.length - 1];
    buy = {
      reaction: reaction.id,
      from: reaction.from,
      card: top?.face ?? null,
      invited: reaction.invited,
      answered: reaction.invited.filter((p) => reaction.answered[p]),
      canAnswer: actions.some((a) => a.type === "react" && a.reaction === reaction.id),
      mine: reaction.mine,
    };
  }
  const roundsExtra = view.rounds ?? 6;
  return {
    me,
    round: view.round,
    rounds: roundsExtra,
    contract: contractOf(extras),
    turn: view.turn,
    myTurn: me !== null && view.turn === me,
    phase,
    finished: view.status === "finished",
    hand: me ? cardsOf(zones[handZone(me)]) : [],
    stock: zones[STOCK]?.count ?? 0,
    discard: {
      count: zones[DISCARD]?.count ?? 0,
      top: discardCards[discardCards.length - 1]?.face ?? null,
    },
    seats,
    melds,
    iMelded: me !== null && melded[me] === true,
    rules: hollywoodMeldRules({ houseRule: (k: string) => view.houseRules[k] as Json }),
    can: {
      drawStock: !!step(actions, "drawStock"),
      takeDiscard: !!step(actions, "takeDiscard"),
      meld:
        isObj(hint) && Array.isArray(hint["melds"]) ? (hint["melds"] as unknown as Meld[]) : null,
      newMeld: !!step(actions, "newMeld"),
      endTurn: !!step(actions, "endTurn"),
      discard: new Set((discard?.payloads ?? []).filter((p): p is string => typeof p === "string")),
      layOff: (layOff?.payloads ?? []).filter(isObj) as unknown as LayOffMove[],
      swap: (swap?.payloads ?? []).filter(isObj) as unknown as SwapMove[],
      arrange: actions.some((a) => a.type === "arrange"),
    },
    buy,
  };
}

// ── Meld drafts (the meld builder) ───────────────────────────────────────────

export interface Draft {
  readonly cards: readonly CardId[];
  /** Which of the possible layouts (joker meanings) the player chose. */
  readonly choice: number;
}

/** The ways a draft's cards can be laid out (empty: not a valid meld). */
export function layoutsOf(draft: Draft, hand: readonly Card[], rules: MeldRules): Meld[] {
  const cards = draft.cards.flatMap((id) => hand.find((c) => c.id === id) ?? []);
  if (cards.length !== draft.cards.length || cards.length === 0) return [];
  return meldLayouts(cards, rules);
}

/** The layout a draft would be laid down as, or null if it isn't a valid meld. */
export function chosenLayout(draft: Draft, hand: readonly Card[], rules: MeldRules): Meld | null {
  const options = layoutsOf(draft, hand, rules);
  return options[Math.min(draft.choice, options.length - 1)] ?? null;
}

/** Drafts from the engine's suggestion (its hint solution). */
export function draftsFromHint(
  hint: readonly Meld[],
  hand: readonly Card[],
  rules: MeldRules,
): Draft[] {
  return hint.map((m) => {
    const draft = { cards: m.cards.map((c) => c.id), choice: 0 };
    const options = layoutsOf(draft, hand, rules);
    const i = options.findIndex((o) => JSON.stringify(o) === JSON.stringify(m));
    return { ...draft, choice: Math.max(0, i) };
  });
}

/**
 * Which contract parts the melds fulfil (a ✓ per part), trying every way to
 * match melds to parts. The host checks again when they are laid down.
 */
export function checklist(
  contract: Contract,
  melds: readonly Meld[],
  options: { readonly longer: boolean; readonly extra: boolean },
): { readonly parts: readonly boolean[]; readonly complete: boolean } {
  const fits = (part: ContractPart, m: Meld) =>
    m.kind === part.kind &&
    (options.longer ? m.cards.length >= part.min : m.cards.length === part.min);
  let best: boolean[] = contract.parts.map(() => false);
  let complete = false;
  const assign = (i: number, used: Set<number>, got: boolean[]) => {
    if (i === contract.parts.length) {
      const n = got.filter(Boolean).length;
      if (n > best.filter(Boolean).length) best = [...got];
      const suits = [...used]
        .map((u) => melds[u])
        .flatMap((m) => (m?.kind === "run" ? [m.suit] : []));
      const distinct = !contract.runsDistinctSuits || new Set(suits).size === suits.length;
      if (n === contract.parts.length && distinct && (options.extra || used.size === melds.length))
        complete = true;
      return;
    }
    const part = contract.parts[i] as ContractPart;
    let placed = false;
    melds.forEach((m, j) => {
      if (used.has(j) || !fits(part, m)) return;
      placed = true;
      assign(i + 1, new Set([...used, j]), [...got, true]);
    });
    if (!placed) assign(i + 1, used, [...got, false]);
  };
  assign(0, new Set(), []);
  return { parts: best, complete };
}

/** The hand's order after sorting by suit or by rank (aces high, jokers last). */
export function sortedOrder(hand: readonly Card[], by: "suit" | "rank"): CardId[] {
  return sortCards(hand, { by }).map((c) => c.id);
}

/** What a selected card can do with a meld: lay it off (at an end) or swap it for a joker. */
export function movesOnto(
  table: Pick<Table, "can">,
  card: CardId,
  zone: string,
): { readonly layOff: readonly LayOffMove[]; readonly swap: SwapMove | null } {
  return {
    layOff: table.can.layOff.filter((m) => m.card === card && m.zone === zone),
    swap: table.can.swap.find((m) => m.card === card && m.zone === zone) ?? null,
  };
}

export const isJokerCard = (c: Card): boolean => isJoker(c.face);

// ── Round end (Phase 10) ─────────────────────────────────────────────────────

export interface RoundSummary {
  readonly round: number;
  readonly wentOut: PlayerId | null;
  /** Every player in seat order: the cards left (with their penalty) and the round's points. */
  readonly players: readonly {
    readonly id: PlayerId;
    readonly cards: readonly { readonly face: StandardFace; readonly penalty: number }[];
    readonly points: number;
  }[];
}

/** The last scored round from the view (the module shows every hand when it is counted). */
export function lastRoundOf(view: PlayerView): RoundSummary | null {
  const last = (view.extras as Record<string, Json>)["lastRound"];
  if (!isObj(last) || typeof last["round"] !== "number") return null;
  const hands = isObj(last["hands"]) ? last["hands"] : {};
  const points = isObj(last["points"]) ? last["points"] : {};
  return {
    round: last["round"],
    wentOut: typeof last["wentOut"] === "string" ? last["wentOut"] : null,
    players: view.seatOrder.map((id) => {
      const faces = Array.isArray(hands[id]) ? (hands[id] as Json[]) : [];
      return {
        id,
        cards: faces.map((f) => {
          const face = asFace(f);
          return { face, penalty: cardValue(face, HOLLYWOOD_PENALTIES) };
        }),
        points: typeof points[id] === "number" ? points[id] : 0,
      };
    }),
  };
}

/** Final places from the view's ranking: 1, 2, 2, 4 … (tied players share a place). */
export function placesOf(view: PlayerView): ReadonlyMap<PlayerId, number> {
  const places = new Map<PlayerId, number>();
  let place = 1;
  for (const group of view.ranking ?? []) {
    for (const p of group) places.set(p, place);
    place += group.length;
  }
  return places;
}
