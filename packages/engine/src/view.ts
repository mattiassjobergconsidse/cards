/**
 * Redacted views (PLAN.md §5.6). Views are built from a whitelist: a card's
 * ID and face appear only if the viewer may see it, so a new zone or field is
 * hidden unless declared visible. Card IDs are treated as secret too, because
 * they are assigned in creation order and would give faces away.
 */
import { readContext, seenAt } from "./kernel";
import { gameOf, type Registry } from "./registry";
import type {
  CardId,
  Direction,
  GameEvent,
  GameState,
  Json,
  JsonObject,
  PlayerId,
  Prompt,
  RoundResult,
  SeenBy,
  StepKind,
  Visibility,
  ZoneId,
} from "./types";

export type Viewer = PlayerId | "spectator";

export interface CardView {
  readonly id: CardId;
  readonly face: Json;
}

export interface ZoneView {
  readonly id: ZoneId;
  readonly owner: PlayerId | null;
  readonly visibility: Visibility;
  /** Null for `secret` zones. */
  readonly count: number | null;
  /** Bottom first; null = a face-down card the viewer can't see. Empty for `secret` zones. */
  readonly cards: readonly (CardView | null)[];
  readonly data: JsonObject;
}

export interface PublicPlayerView {
  readonly id: PlayerId;
  readonly name: string;
  readonly score: number;
  readonly finished: number | null;
  /** Knocked out of the game: place counted from the bottom. */
  readonly eliminated: number | null;
  /** The player has an open prompt (what it asks is private). */
  readonly deciding: boolean;
}

export interface StepView {
  readonly id: string;
  readonly kind: StepKind;
  readonly involved: readonly PlayerId[];
  readonly done: Readonly<Record<PlayerId, boolean>>;
  /** Lockstep: who has committed (never what). */
  readonly committed: Readonly<Record<PlayerId, boolean>>;
  /** Sequential steps: whose turn it is. */
  readonly current: PlayerId | null;
}

export interface ReactionView {
  readonly id: string;
  readonly topic: string;
  readonly from: PlayerId;
  readonly invited: readonly PlayerId[];
  /** Who has answered (never what, until the reaction closes). */
  readonly answered: Readonly<Record<PlayerId, boolean>>;
  readonly options: readonly Json[];
  readonly data: Json;
  /** The viewer's own answer, if invited and answered. */
  readonly mine: Json | null;
}

export interface PlayerView {
  readonly game: string;
  readonly viewer: Viewer;
  readonly status: GameState["status"];
  readonly round: number;
  readonly rounds: number | null;
  readonly seatOrder: readonly PlayerId[];
  readonly dealer: PlayerId;
  readonly direction: Direction;
  readonly turn: PlayerId | null;
  readonly houseRules: Readonly<Record<string, Json>>;
  readonly settings: JsonObject;
  readonly players: Readonly<Record<PlayerId, PublicPlayerView>>;
  readonly zones: Readonly<Record<ZoneId, ZoneView>>;
  readonly step: StepView | null;
  readonly reaction: ReactionView | null;
  /** The viewer's own open prompts (empty for spectators). */
  readonly prompts: readonly Prompt[];
  readonly results: readonly RoundResult[];
  readonly ranking: readonly (readonly PlayerId[])[] | null;
  /** The game module's public extras. */
  readonly extras: JsonObject;
}

const sees = (seen: SeenBy, viewer: Viewer) => seen === "all" || seen.includes(viewer);

/**
 * A deep copy of plain JSON data, so views never share objects with the state.
 * Much faster than a JSON round trip (views are built for every player after
 * every action); like one, it drops `undefined` object values.
 */
function clone<T>(x: T): T {
  if (x === null || typeof x !== "object") return x;
  if (Array.isArray(x)) return x.map(clone) as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) if (v !== undefined) out[k] = clone(v);
  return out as T;
}

export function viewFor(state: GameState, viewer: Viewer, registry: Registry): PlayerView {
  if (viewer !== "spectator" && !Object.hasOwn(state.players, viewer))
    throw new RangeError(`unknown viewer ${viewer}`);
  const game = gameOf(registry, state.game);

  const zones: Record<ZoneId, ZoneView> = {};
  for (const z of Object.values(state.zones)) {
    const secret = z.visibility === "secret";
    const whole = z.cards.length > 0 && sees(seenAt(z, 0, state.seatOrder), viewer);
    zones[z.id] = {
      id: z.id,
      owner: z.owner,
      visibility: z.visibility,
      count: secret ? null : z.cards.length,
      cards: secret
        ? []
        : z.cards.map((id, i, all) =>
            // Visibility is the same for every position except in `top` zones: ask once per zone.
            (
              z.visibility === "top"
                ? i === all.length - 1 && sees(seenAt(z, i, state.seatOrder), viewer)
                : whole
            )
              ? { id, face: clone(state.cards[id]?.face ?? null) }
              : null,
          ),
      data: clone(z.data),
    };
  }

  const players: Record<PlayerId, PublicPlayerView> = {};
  for (const p of Object.values(state.players)) {
    players[p.id] = {
      id: p.id,
      name: p.name,
      score: p.score,
      finished: p.finished,
      eliminated: p.eliminated,
      deciding: p.prompts.length > 0,
    };
  }

  const s = state.step;
  const step: StepView | null = s && {
    id: s.id,
    kind: s.kind,
    involved: [...s.involved],
    done: Object.fromEntries(s.involved.map((p) => [p, s.players[p]?.done ?? false])),
    committed: Object.fromEntries(
      s.involved.map((p) => [p, (s.players[p]?.commit ?? null) !== null]),
    ),
    current: s.kind === "sequential" ? (s.involved[s.turn] ?? null) : null,
  };

  const w = state.reaction;
  const reaction: ReactionView | null = w && {
    id: w.id,
    topic: w.topic,
    from: w.from,
    invited: [...w.invited],
    answered: Object.fromEntries(w.invited.map((p) => [p, w.answers[p] !== null])),
    options: clone(w.options),
    data: clone(w.data),
    mine:
      viewer !== "spectator" && w.invited.includes(viewer)
        ? clone(w.answers[viewer] ?? null)
        : null,
  };

  const own = viewer === "spectator" ? [] : (state.players[viewer]?.prompts ?? []);
  return {
    game: state.game,
    viewer,
    status: state.status,
    round: state.round,
    rounds: state.rounds,
    seatOrder: [...state.seatOrder],
    dealer: state.dealer,
    direction: state.direction,
    turn: state.turn,
    houseRules: clone(state.options.houseRules),
    settings: clone(state.options.settings),
    players,
    zones,
    step,
    reaction,
    prompts: clone(own),
    results: clone(state.results),
    ranking: clone(state.ranking),
    extras: clone(game.module.view?.(readContext(state, game), viewer) ?? {}),
  };
}

/**
 * The events a viewer may see. Events with `only` go only to those players (never to spectators). Card moves and reveals keep their IDs and faces
 * only for viewers in `seenBy`; others get just the zones and a count.
 */
export function eventsFor(events: readonly GameEvent[], viewer: Viewer): GameEvent[] {
  const out: GameEvent[] = [];
  for (const e of events) {
    if (e.only !== undefined && (viewer === "spectator" || !e.only.includes(viewer))) continue;
    if (e.type === "cardsMoved" || e.type === "cardsRevealed") {
      const seenBy = e["seenBy"] as SeenBy;
      if (!sees(seenBy, viewer)) {
        const { cards, faces: _faces, seenBy: _seen, ...rest } = e;
        out.push({ ...rest, count: Array.isArray(cards) ? cards.length : 0 });
        continue;
      }
      const { seenBy: _seen, ...rest } = e;
      out.push(clone(rest));
      continue;
    }
    out.push(clone(e));
  }
  return out;
}
