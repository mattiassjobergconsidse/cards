/**
 * The contexts game modules work through (PLAN.md §5.4). Modules never touch
 * GameState directly: they read through a `ReadContext` and change the game
 * through a `StepContext`, whose mutators are implemented by the kernel. Each
 * mutator emits its event, so UIs animate from events and views stay
 * consistent.
 */
import type { Rng } from "./rng";
import type {
  CardId,
  Direction,
  GameEvent,
  GameState,
  Json,
  JsonObject,
  PlayerId,
  PlayerState,
  PromptSpec,
  Reaction,
  Visibility,
  Zone,
  ZoneId,
} from "./types";

/** Read-only access (used for legal actions, `appliesTo`, views). */
export interface ReadContext {
  readonly state: Readonly<GameState>;
  readonly round: number;
  readonly seatOrder: readonly PlayerId[];
  readonly dealer: PlayerId;
  /** Whose turn it is in a `turns` step, or null. */
  readonly turn: PlayerId | null;
  /** Direction of play: 1 = to the left (clockwise), −1 = to the right. */
  readonly direction: Direction;
  /** The value of a house rule (always set: defaults are filled in at setup). */
  houseRule(key: string): Json;
  /** A game setting from the lobby (undefined if not given). */
  setting(key: string): Json | undefined;
  player(id: PlayerId): Readonly<PlayerState>;
  /** Players who haven't finished this deal or been knocked out, in seat order. */
  activePlayers(): PlayerId[];
  zone(id: ZoneId): Readonly<Zone>;
  hasZone(id: ZoneId): boolean;
  /** The card IDs in a zone, bottom first. */
  cards(zone: ZoneId): readonly CardId[];
  /** The top card of a zone, or undefined if empty. */
  top(zone: ZoneId): CardId | undefined;
  face(card: CardId): Json;
  /** The zone a card is in. */
  whereIs(card: CardId): ZoneId;
  /** Everyone in play order starting with `first` (default: the dealer's neighbour in the direction of play). */
  turnOrder(first?: PlayerId): PlayerId[];
  leftOf(player: PlayerId): PlayerId;
  /** The next active player after `from` in the direction of play, or undefined. */
  nextActive(from: PlayerId): PlayerId | undefined;
  /** Of `candidates`, the nearest after `from` in play order. */
  nearestAfter(from: PlayerId, candidates: readonly PlayerId[]): PlayerId | undefined;
  readonly reaction: Readonly<Reaction> | null;
  stepData(key: string): Json | undefined;
  gameData(key: string): Json | undefined;
  playerData(player: PlayerId, key: string): Json | undefined;
}

export interface ZoneOptions {
  readonly owner?: PlayerId | null;
  readonly visibility: Visibility;
  readonly data?: JsonObject;
}

export interface ReactionOptions {
  readonly topic: string;
  /** The player whose turn it is (distances are measured from here). */
  readonly from: PlayerId;
  readonly invited: readonly PlayerId[];
  /** Possible answers; the first is the "pass" used when the reaction times out. */
  readonly options: readonly Json[];
  readonly data?: Json;
}

/** Full access for steps and setup hooks. All changes go through these methods. */
export interface StepContext extends ReadContext {
  /** The only source of randomness (seeded, in state). */
  readonly rng: Rng;

  // Zones and cards
  createZone(id: ZoneId, options: ZoneOptions): void;
  /** Remove an empty zone (e.g. a round's melds). */
  removeZone(id: ZoneId): void;
  /** Create new cards on top of `zone`; returns their IDs in order. */
  createCards(faces: readonly Json[], zone: ZoneId): CardId[];
  /** Move cards (in the given order) onto the top (or bottom) of `to`. */
  moveCards(cards: readonly CardId[], to: ZoneId, at?: "top" | "bottom"): void;
  /** Move the top `n` cards of `from` (top first) to `to`; returns them. */
  moveTop(from: ZoneId, to: ZoneId, n?: number): CardId[];
  /** Move every card of `from` onto `to`, keeping their order. */
  moveAll(from: ZoneId, to: ZoneId): CardId[];
  shuffle(zone: ZoneId): void;
  /** Deal `count` cards to each zone in turn, one at a time, from the top of `from`. */
  deal(from: ZoneId, to: readonly ZoneId[], count: number): void;
  setVisibility(zone: ZoneId, visibility: Visibility): void;
  setZoneData(zone: ZoneId, key: string, value: Json): void;

  // Turns, players and scores
  setTurn(player: PlayerId | null): void;
  /** Pass the turn to the next active player (null if nobody is left). */
  endTurn(): PlayerId | null;
  addScore(player: PlayerId, points: number): void;
  /** The player leaves play for this deal; returns their finishing place (1 = first). */
  finishPlayer(player: PlayerId): number;
  /** Clear every finishing place (for games where finishing is per deal). */
  resetFinished(): void;
  /**
   * The player is knocked out of the game for good; returns their place
   * counted from the bottom (the first player out gets the last place).
   */
  eliminatePlayer(player: PlayerId): number;
  /** Reverse the direction of play; returns the new direction. */
  reverseDirection(): Direction;
  setDirection(direction: Direction): void;
  /** Record this round's points per player (for score sheets). */
  recordRound(points: Readonly<Record<PlayerId, number>>): void;

  // Step flow
  /** Simultaneous/sequential steps: this player is done with the step. */
  done(player: PlayerId): void;
  /** Turns steps: the step is over (e.g. someone went out). */
  completeStep(): void;
  openReaction(options: ReactionOptions): void;
  prompt(player: PlayerId, spec: PromptSpec, topic: string, data?: Json): void;

  // Data and events
  setStepData(key: string, value: Json): void;
  setGameData(key: string, value: Json): void;
  setPlayerData(player: PlayerId, key: string, value: Json): void;
  emit(event: GameEvent): void;
}
