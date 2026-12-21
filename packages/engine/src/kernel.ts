/**
 * The kernel (PLAN.md §5.4): the only code that mutates game state. It
 * implements the contexts game modules work through; every mutator checks its
 * arguments, emits its event and keeps `where` (card → zone) in step with the
 * zones. A kernel over a frozen state is read-only (legal actions, views).
 */
import type { ReactionOptions, ReadContext, StepContext, ZoneOptions } from "./contexts";
import type { CompiledGame } from "./registry";
import { Rng } from "./rng";
import { leftOf, nearestAfter, nextActive, nextInDirection, turnOrder } from "./seats";
import {
  type CardId,
  type Direction,
  type GameEvent,
  type GameState,
  type Json,
  type PlayerId,
  type PlayerState,
  type PromptSpec,
  type Reaction,
  type SeenBy,
  SPECTATOR,
  type Visibility,
  type Zone,
  type ZoneId,
} from "./types";

/**
 * Who sees the card at `index` of `zone`: "all", or a list of viewers
 * (players, and `SPECTATOR` for zones every non-owner may see).
 */
export function seenAt(
  zone: Readonly<Zone>,
  index: number,
  seatOrder: readonly PlayerId[],
): SeenBy {
  switch (zone.visibility) {
    case "public":
      return "all";
    case "top":
      return index === zone.cards.length - 1 ? "all" : [];
    case "owner":
      return zone.owner === null ? [] : [zone.owner];
    case "others":
      return [...seatOrder.filter((p) => p !== zone.owner), SPECTATOR];
    default:
      return [];
  }
}

function union(a: SeenBy, b: SeenBy): SeenBy {
  if (a === "all" || b === "all") return "all";
  return [...new Set([...a, ...b])].sort();
}

/** Zone visibilities that need an owner. */
const OWNED: readonly Visibility[] = ["owner", "blind", "others"];

export class Kernel implements StepContext {
  readonly rng: Rng;

  constructor(
    readonly draft: GameState,
    readonly game: CompiledGame,
    private readonly events: GameEvent[],
    private readonly writable = true,
  ) {
    this.rng = new Rng(draft);
  }

  private write(): void {
    if (!this.writable) throw new Error("this context is read-only");
  }

  // ── ReadContext ────────────────────────────────────────────────────────────

  get state(): Readonly<GameState> {
    return this.draft;
  }
  get round(): number {
    return this.draft.round;
  }
  get seatOrder(): readonly PlayerId[] {
    return this.draft.seatOrder;
  }
  get dealer(): PlayerId {
    return this.draft.dealer;
  }
  get turn(): PlayerId | null {
    return this.draft.turn;
  }
  get direction(): Direction {
    return this.draft.direction;
  }
  get reaction(): Readonly<Reaction> | null {
    return this.draft.reaction;
  }

  houseRule(key: string): Json {
    if (!Object.hasOwn(this.draft.options.houseRules, key))
      throw new Error(`unknown house rule ${key}`);
    return this.draft.options.houseRules[key] as Json;
  }

  setting(key: string): Json | undefined {
    return Object.hasOwn(this.draft.options.settings, key)
      ? this.draft.options.settings[key]
      : undefined;
  }

  player(id: PlayerId): PlayerState {
    if (!Object.hasOwn(this.draft.players, id)) throw new Error(`unknown player ${id}`);
    return this.draft.players[id] as PlayerState;
  }

  activePlayers(): PlayerId[] {
    return this.draft.seatOrder.filter((p) => this.isActive(p));
  }

  private isActive(p: PlayerId): boolean {
    const st = this.draft.players[p];
    return st !== undefined && st.finished === null && st.eliminated === null;
  }

  zone(id: ZoneId): Zone {
    if (!Object.hasOwn(this.draft.zones, id)) throw new Error(`unknown zone ${id}`);
    return this.draft.zones[id] as Zone;
  }

  hasZone(id: ZoneId): boolean {
    return Object.hasOwn(this.draft.zones, id);
  }

  cards(zone: ZoneId): readonly CardId[] {
    return this.zone(zone).cards;
  }

  top(zone: ZoneId): CardId | undefined {
    const cards = this.zone(zone).cards;
    return cards[cards.length - 1];
  }

  face(card: CardId): Json {
    const record = this.draft.cards[card];
    if (!record || !Object.hasOwn(this.draft.cards, card)) throw new Error(`unknown card ${card}`);
    return record.face;
  }

  whereIs(card: CardId): ZoneId {
    const z = this.draft.where[card];
    if (z === undefined || !Object.hasOwn(this.draft.where, card))
      throw new Error(`unknown card ${card}`);
    return z;
  }

  turnOrder(first?: PlayerId): PlayerId[] {
    const d = this.draft;
    return turnOrder(
      d.seatOrder,
      first ?? nextInDirection(d.seatOrder, d.dealer, d.direction),
      d.direction,
    );
  }

  leftOf(player: PlayerId): PlayerId {
    return leftOf(this.draft.seatOrder, player);
  }

  nextActive(from: PlayerId): PlayerId | undefined {
    return nextActive(this.draft.seatOrder, from, (p) => this.isActive(p), this.draft.direction);
  }

  nearestAfter(from: PlayerId, candidates: readonly PlayerId[]): PlayerId | undefined {
    return nearestAfter(this.draft.seatOrder, from, candidates, this.draft.direction);
  }

  stepData(key: string): Json | undefined {
    const s = this.draft.step;
    return s && Object.hasOwn(s.data, key) ? s.data[key] : undefined;
  }

  gameData(key: string): Json | undefined {
    return Object.hasOwn(this.draft.data, key) ? this.draft.data[key] : undefined;
  }

  playerData(player: PlayerId, key: string): Json | undefined {
    const p = this.player(player);
    return Object.hasOwn(p.data, key) ? p.data[key] : undefined;
  }

  // ── Zones and cards ───────────────────────────────────────────────────────

  createZone(id: ZoneId, options: ZoneOptions): void {
    this.write();
    if (this.hasZone(id)) throw new Error(`zone ${id} already exists`);
    const owner = options.owner ?? null;
    if (owner !== null) this.player(owner);
    if (OWNED.includes(options.visibility) && owner === null)
      throw new Error(`zone ${id}: "${options.visibility}" zones need an owner`);
    this.draft.zones[id] = {
      id,
      owner,
      visibility: options.visibility,
      cards: [],
      data: { ...(options.data ?? {}) },
    };
    this.emit({ type: "zoneCreated", zone: id, owner, visibility: options.visibility });
  }

  removeZone(id: ZoneId): void {
    this.write();
    if (this.zone(id).cards.length > 0) throw new Error(`zone ${id} is not empty`);
    delete this.draft.zones[id];
    this.emit({ type: "zoneRemoved", zone: id });
  }

  createCards(faces: readonly Json[], zone: ZoneId): CardId[] {
    this.write();
    const z = this.zone(zone);
    const ids: CardId[] = [];
    for (const face of faces) {
      this.draft.counters.card += 1;
      const id = `c${this.draft.counters.card}`;
      this.draft.cards[id] = { face };
      this.draft.where[id] = zone;
      ids.push(id);
    }
    z.cards = [...z.cards, ...ids];
    this.emitMoves(
      null,
      zone,
      ids.map((id, i) => ({
        id,
        seen: seenAt(z, z.cards.length - ids.length + i, this.seatOrder),
      })),
    );
    return ids;
  }

  moveCards(cards: readonly CardId[], to: ZoneId, at: "top" | "bottom" = "top"): void {
    this.write();
    if (new Set(cards).size !== cards.length) throw new Error("moveCards: duplicate cards");
    const target = this.zone(to);
    // Who could see each card where it was, grouped by source zone in order.
    const before = cards.map((id) => {
      const from = this.whereIs(id);
      const z = this.zone(from);
      return { id, from, seen: seenAt(z, z.cards.indexOf(id), this.seatOrder) };
    });
    const moving = new Set(cards);
    const sources = new Set(before.map((b) => b.from));
    for (const zid of sources) {
      const z = this.zone(zid);
      z.cards = z.cards.filter((c) => !moving.has(c));
    }
    target.cards = at === "top" ? [...target.cards, ...cards] : [...cards, ...target.cards];
    for (const id of cards) this.draft.where[id] = to;
    // One event per run of cards from the same source with the same visibility.
    const offset = at === "top" ? target.cards.length - cards.length : 0;
    let run: { from: ZoneId; items: { id: CardId; seen: SeenBy }[] } | null = null;
    const flush = () => {
      if (run) this.emitMoves(run.from, to, run.items);
      run = null;
    };
    before.forEach((b, i) => {
      const seen = union(b.seen, seenAt(target, offset + i, this.seatOrder));
      if (!run || run.from !== b.from) {
        flush();
        run = { from: b.from, items: [] };
      }
      run.items.push({ id: b.id, seen });
    });
    flush();
  }

  moveTop(from: ZoneId, to: ZoneId, n = 1): CardId[] {
    const cards = this.zone(from).cards;
    if (!Number.isInteger(n) || n < 0 || n > cards.length)
      throw new Error(`moveTop: zone ${from} has ${cards.length} cards, asked for ${n}`);
    const taken = cards.slice(cards.length - n).reverse();
    if (taken.length > 0) this.moveCards(taken, to);
    return taken;
  }

  moveAll(from: ZoneId, to: ZoneId): CardId[] {
    const cards = [...this.zone(from).cards];
    if (cards.length > 0) this.moveCards(cards, to);
    return cards;
  }

  shuffle(zone: ZoneId): void {
    this.write();
    const z = this.zone(zone);
    z.cards = this.rng.shuffle(z.cards);
    this.emit({ type: "shuffled", zone });
  }

  deal(from: ZoneId, to: readonly ZoneId[], count: number): void {
    this.write();
    for (const z of to) this.zone(z);
    if (this.zone(from).cards.length < count * to.length)
      throw new Error(`deal: not enough cards in ${from}`);
    for (let i = 0; i < count; i++) for (const z of to) this.moveTop(from, z, 1);
  }

  setVisibility(zone: ZoneId, visibility: Visibility): void {
    this.write();
    const z = this.zone(zone);
    if (OWNED.includes(visibility) && z.owner === null)
      throw new Error(`zone ${zone}: "${visibility}" zones need an owner`);
    const revealed = z.cards.filter((_, i) => {
      const was = seenAt(z, i, this.seatOrder);
      return was !== "all";
    });
    z.visibility = visibility;
    this.emit({ type: "visibilityChanged", zone, visibility });
    // Cards that became visible are announced like a move in place, so views can animate them.
    const now = z.cards
      .map((id, i) => ({ id, seen: seenAt(z, i, this.seatOrder) }))
      .filter((c) => revealed.includes(c.id));
    const shown = now.filter((c) => c.seen === "all" || c.seen.length > 0);
    if (shown.length > 0) this.emitReveal(zone, shown);
  }

  setZoneData(zone: ZoneId, key: string, value: Json): void {
    this.write();
    this.zone(zone).data[key] = value;
    this.emit({ type: "zoneData", zone, key, value });
  }

  private emitMoves(
    from: ZoneId | null,
    to: ZoneId,
    items: readonly { id: CardId; seen: SeenBy }[],
  ): void {
    // Split into runs of equal visibility, so each event has a single `seenBy`.
    let i = 0;
    while (i < items.length) {
      const seen = items[i]?.seen ?? [];
      const key = JSON.stringify(seen);
      let j = i;
      while (j < items.length && JSON.stringify(items[j]?.seen) === key) j++;
      const ids = items.slice(i, j).map((x) => x.id);
      this.emit({
        type: "cardsMoved",
        from,
        to,
        cards: ids,
        faces: ids.map((id) => this.face(id)),
        seenBy: seen,
      });
      i = j;
    }
  }

  private emitReveal(zone: ZoneId, items: readonly { id: CardId; seen: SeenBy }[]): void {
    for (const item of items) {
      this.emit({
        type: "cardsRevealed",
        zone,
        cards: [item.id],
        faces: [this.face(item.id)],
        seenBy: item.seen,
      });
    }
  }

  // ── Turns, players and scores ─────────────────────────────────────────────

  setTurn(player: PlayerId | null): void {
    this.write();
    if (player !== null) this.player(player);
    this.draft.turn = player;
    this.emit({ type: "turnChanged", player });
  }

  endTurn(): PlayerId | null {
    const current = this.draft.turn;
    if (current === null) throw new Error("endTurn: nobody has the turn");
    const next = this.nextActive(current) ?? null;
    this.setTurn(next);
    return next;
  }

  addScore(player: PlayerId, points: number): void {
    this.write();
    if (!Number.isFinite(points)) throw new Error("addScore: points must be finite");
    const p = this.player(player);
    p.score += points;
    this.emit({ type: "scoreChanged", player, points, score: p.score });
  }

  finishPlayer(player: PlayerId): number {
    this.write();
    const p = this.player(player);
    if (p.finished !== null) throw new Error(`${player} has already finished`);
    if (p.eliminated !== null) throw new Error(`${player} is out of the game`);
    const place = Object.values(this.draft.players).filter((x) => x.finished !== null).length + 1;
    p.finished = place;
    this.emit({ type: "playerFinished", player, place });
    return place;
  }

  resetFinished(): void {
    this.write();
    for (const p of Object.values(this.draft.players)) p.finished = null;
    this.emit({ type: "finishesReset" });
  }

  eliminatePlayer(player: PlayerId): number {
    this.write();
    const p = this.player(player);
    if (p.eliminated !== null) throw new Error(`${player} is already out of the game`);
    const all = Object.values(this.draft.players);
    const place = all.length - all.filter((x) => x.eliminated !== null).length;
    p.eliminated = place;
    p.finished = null;
    this.emit({ type: "playerEliminated", player, place });
    return place;
  }

  reverseDirection(): Direction {
    this.setDirection(this.draft.direction === 1 ? -1 : 1);
    return this.draft.direction;
  }

  setDirection(direction: Direction): void {
    this.write();
    if (direction !== 1 && direction !== -1) throw new Error("direction must be 1 or -1");
    this.draft.direction = direction;
    this.emit({ type: "directionChanged", direction });
  }

  recordRound(points: Readonly<Record<PlayerId, number>>): void {
    this.write();
    for (const p of Object.keys(points)) this.player(p);
    this.draft.results.push({ round: this.draft.round, points: { ...points } });
    this.emit({ type: "roundScored", round: this.draft.round, points: { ...points } });
  }

  // ── Step flow ─────────────────────────────────────────────────────────────

  done(player: PlayerId): void {
    this.write();
    const ps = this.draft.step?.players[player];
    if (!ps) throw new Error(`done: ${player} is not in the current step`);
    ps.done = true;
  }

  completeStep(): void {
    this.write();
    const s = this.draft.step;
    if (!s) throw new Error("completeStep: no step in progress");
    s.complete = true;
  }

  openReaction(options: ReactionOptions): void {
    this.write();
    const s = this.draft.step;
    if (!s) throw new Error("openReaction: no step in progress");
    if (this.draft.reaction) throw new Error("openReaction: a reaction is already open");
    if (options.invited.length === 0) throw new Error("openReaction: nobody is invited");
    if (options.options.length === 0) throw new Error("openReaction: no options");
    for (const p of options.invited) this.player(p);
    this.player(options.from);
    this.draft.counters.reaction += 1;
    const id = `r${this.draft.counters.reaction}`;
    this.draft.reaction = {
      id,
      step: s.id,
      topic: options.topic,
      from: options.from,
      invited: [...options.invited],
      options: [...options.options],
      answers: Object.fromEntries(options.invited.map((p) => [p, null])),
      data: options.data ?? null,
    };
    this.emit({
      type: "reactionOpened",
      reaction: id,
      topic: options.topic,
      from: options.from,
      invited: [...options.invited],
    });
  }

  prompt(player: PlayerId, spec: PromptSpec, topic: string, data: Json = null): void {
    this.write();
    const s = this.draft.step;
    if (!s) throw new Error("prompt: no step in progress");
    const p = this.player(player);
    if (spec.kind === "chooseOne" && spec.options.length === 0)
      throw new Error("prompt: chooseOne needs options");
    if (
      spec.kind === "chooseCards" &&
      (spec.min < 0 || spec.max < spec.min || spec.max > spec.cards.length)
    )
      throw new Error("prompt: invalid chooseCards bounds");
    if (spec.kind === "chooseNumber" && spec.max < spec.min)
      throw new Error("prompt: invalid chooseNumber bounds");
    if (spec.kind === "chooseZone" && spec.zones.length === 0)
      throw new Error("prompt: chooseZone needs zones");
    this.draft.counters.prompt += 1;
    const id = `q${this.draft.counters.prompt}`;
    p.prompts.push({ ...spec, id, step: s.id, topic, data });
    this.emit({ type: "promptRaised", player, prompt: id, topic, only: [player] });
  }

  // ── Data and events ───────────────────────────────────────────────────────

  setStepData(key: string, value: Json): void {
    this.write();
    const s = this.draft.step;
    if (!s) throw new Error("setStepData: no step in progress");
    s.data[key] = value;
  }

  setGameData(key: string, value: Json): void {
    this.write();
    this.draft.data[key] = value;
  }

  setPlayerData(player: PlayerId, key: string, value: Json): void {
    this.write();
    this.player(player).data[key] = value;
  }

  emit(event: GameEvent): void {
    this.write();
    this.events.push(JSON.parse(JSON.stringify(event)));
  }
}

/** A read-only context over a (frozen) state. */
export function readContext(state: GameState, game: CompiledGame): ReadContext {
  return new Kernel(state, game, [], false);
}
