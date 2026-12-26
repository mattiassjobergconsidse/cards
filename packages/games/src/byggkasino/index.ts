/**
 * Byggkasino for 2–4 players: docs/rules/byggkasino/RULES_SPEC.md. Rule IDs
 * (R-BK-…) and house-rule keys refer to that spec and OPEN_QUESTIONS.md.
 *
 * Zones: `stock` (hidden), `table` (public: the loose cards), one zone per
 * build `build:<n>` (public; zone data `value` and `owners`), per player
 * `hand:<p>` (owner) and `pile:<p>` (hidden: what they took).
 * Game data: `builds` (the build zones in order), `nextBuild`, `lastTaker`,
 * `lastPack`, `packSpades` (spades per player in the last pack, for ties).
 * Player data: `sweeps` (this pack).
 *
 * Packs repeat (`rounds: null`) until the target is reached (R-BK-END).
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

export const BYGGKASINO = "byggkasino";
export const hand = (p: PlayerId) => `hand:${p}`;
export const pile = (p: PlayerId) => `pile:${p}`;
const STOCK = "stock";
export const TABLE = "table";
/** Cards dealt each time, to every player and (first) to the table (R-BK-DEAL). */
export const HAND_SIZE = 4;
/** The highest build (R-BK-BUILD). */
export const MAX_BUILD = 16;

/** A take: the hand card and the table items (loose card IDs and build zones), sorted. */
export interface TakeMove {
  readonly card: CardId;
  readonly items: readonly string[];
}
/** A build: the hand card, the loose cards with it, the build added to (or null), the value. */
export interface BuildMove {
  readonly card: CardId;
  readonly cards: readonly CardId[];
  readonly onto: string | null;
  readonly value: number;
}

// ── Values (R-BK-VALUE) ───────────────────────────────────────────────────────

const isPicture = (f: NaturalFace) => f.rank >= 11;

/** A card's value on the table, or null for a picture card that can only be paired. */
export function tableValue(f: NaturalFace, court: Json): number | null {
  if (isPicture(f)) return court === "pairOnly" ? null : f.rank;
  return f.rank;
}

/** The values a card may count as when played from the hand. */
export function handValues(f: NaturalFace, court: Json): number[] {
  if (f.rank === 1) return [1, 14];
  if (f.rank === 2 && f.suit === "S") return [2, 15];
  if (f.rank === 10 && f.suit === "D") return [10, 16];
  const v = tableValue(f, court);
  return v === null ? [] : [v];
}

const faceOf = (ctx: ReadContext, id: CardId) => asFace(ctx.face(id)) as NaturalFace;
const court = (ctx: ReadContext) => ctx.houseRule("courtValues");

// ── Builds ────────────────────────────────────────────────────────────────────

export interface Build {
  readonly id: string;
  readonly value: number;
  readonly owners: readonly PlayerId[];
}

export function buildsOf(ctx: ReadContext): Build[] {
  const ids = (ctx.gameData("builds") as string[] | null | undefined) ?? [];
  return ids.map((id) => {
    const data = ctx.zone(id).data ?? {};
    return {
      id,
      value: data["value"] as number,
      owners: (data["owners"] as PlayerId[] | undefined) ?? [],
    };
  });
}

/**
 * Can `p` still take every build value in `values` with the hand left after
 * playing `except` — a different card for each value (R-BK-BUILD, BK-5)?
 * Builds of the same value are taken together by one card.
 */
export function covered(
  ctx: ReadContext,
  p: PlayerId,
  values: readonly number[],
  except: CardId | null,
): boolean {
  const need = [...new Set(values)];
  const cards = ctx
    .cards(hand(p))
    .filter((id) => id !== except)
    .map((id) => handValues(faceOf(ctx, id), court(ctx)));
  const used = new Set<number>();
  const assign = (i: number): boolean => {
    if (i === need.length) return true;
    for (let k = 0; k < cards.length; k++)
      if (!used.has(k) && cards[k]?.includes(need[i] as number)) {
        used.add(k);
        if (assign(i + 1)) return true;
        used.delete(k);
      }
    return false;
  };
  return assign(0);
}

/** The values of `p`'s own builds, leaving out `taken`. */
const ownValues = (ctx: ReadContext, p: PlayerId, taken: readonly string[] = []): number[] =>
  buildsOf(ctx)
    .filter((b) => b.owners.includes(p) && !taken.includes(b.id))
    .map((b) => b.value);

// ── Legal moves ───────────────────────────────────────────────────────────────

/** Subsets of `ids` (as index masks) whose values add up to `sum`. */
function subsetsSumming(values: readonly number[], sum: number): number[] {
  const out: number[] = [];
  const n = values.length;
  const walk = (i: number, mask: number, total: number) => {
    if (total === sum && mask !== 0) out.push(mask);
    if (i >= n || total >= sum) return;
    for (let j = i; j < n; j++) {
      const v = values[j] as number;
      if (total + v <= sum) walk(j + 1, mask | (1 << j), total + v);
    }
  };
  walk(0, 0, 0);
  return out;
}

/** Every take with card `c` (R-BK-TAKE): unions of disjoint groups worth its value. */
function takesWith(ctx: ReadContext, c: CardId): TakeMove[] {
  const loose = [...ctx.cards(TABLE)];
  const builds = buildsOf(ctx);
  const items = [...loose, ...builds.map((b) => b.id)];
  const f = faceOf(ctx, c);
  const groupsFor = (v: number | null): number[] => {
    const groups: number[] = [];
    if (v === null) {
      // A picture with no number: only the same rank, one card at a time.
      loose.forEach((id, i) => {
        if (faceOf(ctx, id).rank === f.rank) groups.push(1 << i);
      });
      return groups;
    }
    const values = loose.map((id) => tableValue(faceOf(ctx, id), court(ctx)) ?? 1000);
    groups.push(...subsetsSumming(values, v));
    builds.forEach((b, i) => {
      if (b.value === v) groups.push(1 << (loose.length + i));
    });
    return groups;
  };
  const values = handValues(f, court(ctx));
  const groups = (values.length === 0 ? [groupsFor(null)] : values.map(groupsFor)).flat();
  // Every union of disjoint groups.
  const masks = new Set<number>([0]);
  for (const g of groups) for (const m of [...masks]) if ((m & g) === 0) masks.add(m | g);
  masks.delete(0);
  return [...masks].map((m) => ({
    card: c,
    items: items.filter((_, i) => m & (1 << i)).sort(),
  }));
}

/** Every build with card `c` (R-BK-BUILD). */
function buildsWith(ctx: ReadContext, p: PlayerId, c: CardId): BuildMove[] {
  const f = faceOf(ctx, c);
  const vs = handValues(f, court(ctx));
  if (vs.length === 0) return [];
  const loose = ctx.cards(TABLE).filter((id) => tableValue(faceOf(ctx, id), court(ctx)) !== null);
  const lv = loose.map((id) => tableValue(faceOf(ctx, id), court(ctx)) as number);
  const builds = buildsOf(ctx);
  const own = ownValues(ctx, p);
  const out = new Map<string, BuildMove>();
  for (let mask = 0; mask < 1 << loose.length; mask++) {
    const cards = loose.filter((_, i) => mask & (1 << i)).sort();
    const sum = lv.reduce((s, v, i) => (mask & (1 << i) ? s + v : s), 0);
    for (const v of vs) {
      const total = v + sum;
      if (total > MAX_BUILD || !covered(ctx, p, [...own, total], c)) continue;
      const targets: (string | null)[] = builds.filter((b) => b.value === total).map((b) => b.id);
      if (cards.length > 0) targets.push(null);
      for (const onto of targets) {
        const move = { card: c, cards, onto, value: total };
        out.set(JSON.stringify(move), move);
      }
    }
  }
  return [...out.values()];
}

export interface Moves {
  readonly take: TakeMove[];
  readonly build: BuildMove[];
  readonly lay: CardId[];
}

/** Every legal move of `p` now (R-BK-TURN … R-BK-LAY). */
export function movesOf(ctx: ReadContext, p: PlayerId): Moves {
  const held = [...ctx.cards(hand(p))].sort();
  const owns = buildsOf(ctx).some((b) => b.owners.includes(p));
  // R-BK-LAY: never leave one of your own builds without a card to take it.
  const take = held.flatMap((c) =>
    takesWith(ctx, c).filter((m) => covered(ctx, p, ownValues(ctx, p, m.items), c)),
  );
  const build = held.flatMap((c) => buildsWith(ctx, p, c));
  return { take, build, lay: owns ? [] : held };
}

// ── Applying moves ────────────────────────────────────────────────────────────

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function removeBuild(ctx: StepContext, id: string, to: string): void {
  ctx.moveAll(id, to);
  ctx.removeZone(id);
  ctx.setGameData(
    "builds",
    ((ctx.gameData("builds") as string[]) ?? []).filter((b) => b !== id) as Json,
  );
}

const tableEmpty = (ctx: ReadContext) =>
  ctx.cards(TABLE).length === 0 && buildsOf(ctx).length === 0;

function take(ctx: StepContext, p: PlayerId, move: TakeMove): void {
  const values = move.items.map((id) =>
    ctx.hasZone(id) ? (ctx.zone(id).data?.["value"] as number) : null,
  );
  const faces = move.items.filter((id) => !ctx.hasZone(id)).map((id) => ctx.face(id));
  ctx.moveCards([move.card], pile(p));
  for (const id of move.items)
    if (ctx.hasZone(id)) removeBuild(ctx, id, pile(p));
    else ctx.moveCards([id], pile(p));
  ctx.setGameData("lastTaker", p);
  ctx.emit({
    type: "took",
    player: p,
    card: ctx.face(move.card),
    cards: faces as Json,
    builds: values.filter((v) => v !== null) as Json,
  });
  // R-BK-SWEEP.
  if (tableEmpty(ctx)) {
    ctx.setPlayerData(p, "sweeps", ((ctx.playerData(p, "sweeps") as number) ?? 0) + 1);
    ctx.emit({ type: "sweep", player: p });
  }
}

function build(ctx: StepContext, p: PlayerId, move: BuildMove): void {
  let id = move.onto;
  if (id === null) {
    const n = ((ctx.gameData("nextBuild") as number) ?? 0) + 1;
    ctx.setGameData("nextBuild", n);
    id = `build:${n}`;
    ctx.createZone(id, { visibility: "public" });
    ctx.setGameData("builds", [...((ctx.gameData("builds") as string[]) ?? []), id] as Json);
    ctx.setZoneData(id, "value", move.value);
    ctx.setZoneData(id, "owners", [p]);
  } else {
    const owners = (ctx.zone(id).data?.["owners"] as PlayerId[]) ?? [];
    if (!owners.includes(p)) ctx.setZoneData(id, "owners", [...owners, p] as Json);
  }
  ctx.moveCards([...move.cards, move.card], id);
  ctx.emit({
    type: "built",
    player: p,
    card: ctx.face(move.card),
    value: move.value,
    onto: move.onto !== null,
  });
}

/** Deal `HAND_SIZE` to every player from the dealer's left. */
function dealHands(ctx: StepContext): void {
  const order = ctx.turnOrder(ctx.leftOf(ctx.dealer));
  ctx.deal(STOCK, order.map(hand), HAND_SIZE);
}

// ── Steps ────────────────────────────────────────────────────────────────────

const deal: StepDef = {
  id: "deal",
  order: 10,
  kind: "auto",
  enter(ctx) {
    // R-BK-DEAL.
    dealHands(ctx);
    ctx.moveTop(STOCK, TABLE, HAND_SIZE);
    ctx.emit({ type: "dealt", first: true });
  },
};

const play: StepDef = {
  id: "play",
  order: 20,
  kind: "turns",
  enter(ctx) {
    ctx.setTurn(ctx.leftOf(ctx.dealer));
  },
  actions(ctx, p): ActionDescriptor[] {
    if (ctx.turn !== p) return [];
    const m = movesOf(ctx, p);
    const out: ActionDescriptor[] = [];
    if (m.take.length > 0)
      out.push({ type: "step", name: "take", payloads: m.take as unknown as Json[] });
    if (m.build.length > 0)
      out.push({ type: "step", name: "build", payloads: m.build as unknown as Json[] });
    if (m.lay.length > 0) out.push({ type: "step", name: "lay", payloads: m.lay });
    return out;
  },
  onAction(ctx, p, name, payload) {
    const m = movesOf(ctx, p);
    if (name === "take") {
      if (!m.take.some((x) => sameJson(x, payload)))
        throw new RuleViolation("INVALID_PAYLOAD", "you can't take that");
      take(ctx, p, payload as unknown as TakeMove);
    } else if (name === "build") {
      if (!m.build.some((x) => sameJson(x, payload)))
        throw new RuleViolation("INVALID_PAYLOAD", "you can't build that");
      build(ctx, p, payload as unknown as BuildMove);
    } else if (name === "lay") {
      if (typeof payload !== "string" || !m.lay.includes(payload))
        throw new RuleViolation("INVALID_PAYLOAD", "you can't lay that out");
      ctx.moveCards([payload], TABLE);
      ctx.emit({ type: "laid", player: p, card: ctx.face(payload) });
    } else throw new RuleViolation("ACTION_NOT_ALLOWED", `unknown action ${name}`);
    // Everyone out of cards: new cards, or the end of the pack.
    if (ctx.seatOrder.every((q) => ctx.cards(hand(q)).length === 0)) {
      if (ctx.cards(STOCK).length > 0) {
        dealHands(ctx);
        ctx.emit({ type: "dealt", first: false, last: ctx.cards(STOCK).length === 0 });
      } else {
        // R-BK-LAST: the last taker gets the rest.
        const last = (ctx.gameData("lastTaker") as PlayerId | null) ?? ctx.dealer;
        ctx.moveAll(TABLE, pile(last));
        for (const b of buildsOf(ctx)) removeBuild(ctx, b.id, pile(last));
        ctx.setGameData("lastTaker", last);
        ctx.completeStep();
        return;
      }
    }
    ctx.endTurn();
  },
};

// ── Scoring ──────────────────────────────────────────────────────────────────

/** The scoring sides: partners opposite with 4 players (R-BK-SETUP), else each player. */
export function sidesOf(ctx: ReadContext): PlayerId[][] {
  const seats = ctx.seatOrder;
  if (seats.length === 4 && ctx.houseRule("partners") === true)
    return [
      [seats[0] as PlayerId, seats[2] as PlayerId],
      [seats[1] as PlayerId, seats[3] as PlayerId],
    ];
  return seats.map((p) => [p]);
}

export interface SideScore {
  readonly players: readonly PlayerId[];
  readonly cards: number;
  readonly spades: number;
  readonly aces: number;
  readonly bigCasino: boolean;
  readonly littleCasino: boolean;
  readonly sweeps: number;
  readonly last: boolean;
  readonly points: number;
}

/** The pack's score per side (R-BK-SCORE). */
export function packScore(ctx: ReadContext): SideScore[] {
  const last = ctx.gameData("lastTaker") as PlayerId | null;
  const raw = sidesOf(ctx).map((players) => {
    const faces = players.flatMap((p) => ctx.cards(pile(p)).map((id) => faceOf(ctx, id)));
    return {
      players,
      cards: faces.length,
      spades: faces.filter((f) => f.suit === "S").length,
      aces: faces.filter((f) => f.rank === 1).length,
      bigCasino: faces.some((f) => f.suit === "D" && f.rank === 10),
      littleCasino: faces.some((f) => f.suit === "S" && f.rank === 2),
      sweeps: players.reduce((s, p) => s + ((ctx.playerData(p, "sweeps") as number) ?? 0), 0),
      last: last !== null && players.includes(last),
    };
  });
  const most = (key: "cards" | "spades") => {
    const top = Math.max(...raw.map((r) => r[key]));
    const at = raw.filter((r) => r[key] === top);
    return at.length === 1 ? at[0] : null;
  };
  const mostCards = most("cards");
  const mostSpades = most("spades");
  return raw.map((r) => ({
    ...r,
    points:
      (r === mostCards ? 1 : 0) +
      (r === mostSpades ? (ctx.houseRule("spadesPoints") as number) : 0) +
      r.aces +
      (r.bigCasino ? 2 : 0) +
      (r.littleCasino ? 1 : 0) +
      r.sweeps +
      (r.last ? (ctx.houseRule("lastPoint") as number) : 0),
  }));
}

const score: StepDef = {
  id: "score",
  order: 30,
  kind: "auto",
  enter(ctx) {
    const sides = packScore(ctx);
    const points: Record<PlayerId, number> = {};
    const spades: Record<PlayerId, number> = {};
    for (const s of sides)
      for (const p of s.players) {
        points[p] = s.points;
        spades[p] = s.spades;
        if (s.points) ctx.addScore(p, s.points);
      }
    ctx.recordRound(points);
    ctx.setGameData("packSpades", spades as Json);
    ctx.setGameData("lastPack", { round: ctx.round, sides } as unknown as Json);
  },
};

// ── The module ────────────────────────────────────────────────────────────────

/** Sides in final order: total, then spades in the last pack (R-BK-END). */
function ordered(ctx: ReadContext): { key: string; players: PlayerId[] }[] {
  const spades = (ctx.gameData("packSpades") as Record<PlayerId, number> | null) ?? {};
  return sidesOf(ctx)
    .map((players) => {
      const p = players[0] as PlayerId;
      return { players, total: ctx.player(p).score, spades: spades[p] ?? 0 };
    })
    .sort((a, b) => b.total - a.total || b.spades - a.spades)
    .map((s) => ({ key: `${s.total}:${s.spades}`, players: s.players }));
}

export const byggkasino: GameModule = {
  id: BYGGKASINO,
  players: { min: 2, max: 4 },
  rounds: null,
  houseRules: HOUSE_RULES,
  setup(ctx) {
    ctx.createZone(STOCK, { visibility: "hidden" });
    ctx.createZone(TABLE, { visibility: "public" });
    for (const p of ctx.seatOrder) {
      ctx.createZone(hand(p), { owner: p, visibility: "owner" });
      ctx.createZone(pile(p), { owner: p, visibility: "hidden" });
    }
    ctx.createCards(standardDeck({ decks: 1, jokers: 0 }) as unknown as Json[], STOCK);
  },
  roundStart(ctx) {
    for (const b of buildsOf(ctx)) removeBuild(ctx, b.id, STOCK);
    for (const z of [TABLE, ...ctx.seatOrder.flatMap((p) => [hand(p), pile(p)])])
      ctx.moveAll(z, STOCK);
    ctx.shuffle(STOCK);
    ctx.setGameData("builds", []);
    ctx.setGameData("lastTaker", null);
    for (const p of ctx.seatOrder) ctx.setPlayerData(p, "sweeps", 0);
  },
  steps: [deal, play, score],
  isGameOver(ctx) {
    const target = ctx.houseRule("target");
    if (target === "onePack") return ctx.round >= 1;
    const sides = ordered(ctx);
    const best = ctx.player(sides[0]?.players[0] as PlayerId).score;
    if (best < (target as number)) return false;
    // R-BK-END: a unique leader after spades, or play another pack.
    return sides.length < 2 || sides[0]?.key !== sides[1]?.key;
  },
  ranking(ctx) {
    const groups: PlayerId[][] = [];
    let lastKey: string | null = null;
    for (const s of ordered(ctx)) {
      if (s.key === lastKey) groups[groups.length - 1]?.push(...s.players);
      else groups.push([...s.players]);
      lastKey = s.key;
    }
    return groups;
  },
  view(ctx) {
    const sweeps: Record<PlayerId, number> = {};
    for (const p of ctx.seatOrder) sweeps[p] = (ctx.playerData(p, "sweeps") as number) ?? 0;
    const sides = sidesOf(ctx);
    const out: JsonObject = {
      phase: ctx.state.step?.id ?? null,
      builds: buildsOf(ctx) as unknown as Json,
      sweeps,
      lastTaker: (ctx.gameData("lastTaker") as Json) ?? null,
      partners: sides.some((s) => s.length > 1) ? (sides as Json) : null,
      target: ctx.houseRule("target"),
      lastPack: (ctx.gameData("lastPack") as Json) ?? null,
      court: court(ctx),
    };
    return out;
  },
};
