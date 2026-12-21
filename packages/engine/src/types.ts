/**
 * Core engine types (PLAN.md §5.2). Everything in GameState is plain JSON: no
 * classes, Maps, Sets or functions, so states can be persisted, sent, diffed
 * and replayed. The engine knows no game: card faces, zone names and step
 * names are chosen by game modules.
 */

// ── JSON ──────────────────────────────────────────────────────────────────────

export type Json =
  null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
export type JsonObject = { readonly [key: string]: Json };

// ── IDs ───────────────────────────────────────────────────────────────────────

export type PlayerId = string;
export type CardId = string;
export type ZoneId = string;
export type PromptId = string;
export type StepId = string;
export type GameId = string;

/** The actor for system actions; only the host runtime may send them (PLAN.md §5.4). */
export const HOST: PlayerId = "@host";

export type RngState = readonly [number, number, number, number];

// ── Cards and zones ───────────────────────────────────────────────────────────

/** An immutable card. The face is game-defined (cardlib's standard deck: `{ suit, rank }`). */
export interface CardRecord {
  readonly face: Json;
}

/**
 * Who may see the faces of a zone's cards (PLAN.md §5.2):
 * - `hidden`: nobody; the count is public (the stock).
 * - `owner`: the zone's owner; others see the count (a hand).
 * - `blind`: owned, but nobody sees the faces, not even the owner (face-down table cards).
 * - `public`: everyone (melds, a face-up play pile).
 * - `top`: everyone sees the top card; the rest is hidden, the count public (a discard pile).
 * - `others`: everyone except the owner, spectators included (Plump's "forehead" card).
 * - `secret`: nobody, and not even the count is shown (cards out of play).
 */
export type Visibility = "hidden" | "owner" | "blind" | "public" | "top" | "others" | "secret";

/** Who may see something: "all", or a list of players (and possibly `SPECTATOR`). */
export type SeenBy = "all" | readonly string[];

/** The viewer ID of spectators (TV mode); never a player ID. */
export const SPECTATOR = "spectator";

/** Direction of play: 1 = clockwise (to the left), −1 = counter-clockwise. */
export type Direction = 1 | -1;

export interface Zone {
  readonly id: ZoneId;
  readonly owner: PlayerId | null;
  visibility: Visibility;
  /** Bottom first: the last card is the top. */
  cards: CardId[];
  /** Game-owned public facts about the zone (e.g. a meld's kind). Shown in views. */
  data: Record<string, Json>;
}

// ── Players ───────────────────────────────────────────────────────────────────

export interface SetupPlayer {
  readonly id: PlayerId;
  readonly name: string;
}

export interface PlayerState {
  readonly id: PlayerId;
  readonly name: string;
  /** Running score (meaning is game-defined: Hollywood counts penalty points). */
  score: number;
  /** Finishing place in the current deal (1 = first out), else null. */
  finished: number | null;
  /**
   * Knocked out of the game for good (e.g. Vändåtta at 100 points): place
   * counted from the bottom (the first out gets the last place), else null.
   */
  eliminated: number | null;
  /** Open prompts, oldest first; only the first can be answered. */
  prompts: Prompt[];
  /** Game-owned per-player data. Never shown in views. */
  data: Record<string, Json>;
}

// ── Prompts ───────────────────────────────────────────────────────────────────

export type PromptSpec =
  | { readonly kind: "chooseOne"; readonly options: readonly Json[] }
  | { readonly kind: "chooseNumber"; readonly min: number; readonly max: number }
  | { readonly kind: "confirm" }
  | {
      readonly kind: "chooseCards";
      /** The cards the player may pick from (they must be able to see them). */
      readonly cards: readonly CardId[];
      readonly min: number;
      readonly max: number;
    }
  | { readonly kind: "chooseZone"; readonly zones: readonly ZoneId[] };

export type PromptAnswer = Json;

export type Prompt = PromptSpec & {
  readonly id: PromptId;
  /** The step that raised it; its `onPrompt` gets the answer. */
  readonly step: StepId;
  /** A game-chosen topic so UIs and bots know what is being asked. */
  readonly topic: string;
  readonly data: Json;
};

// ── Steps and reactions ────────────────────────────────────────────────

export type StepKind = "auto" | "simultaneous" | "sequential" | "lockstep" | "turns";

export interface StepPlayerState {
  done: boolean;
  /** Lockstep: this tick's commit (hidden from others), or null. */
  commit: Json | null;
}

export interface StepState {
  readonly id: StepId;
  readonly kind: StepKind;
  readonly involved: PlayerId[];
  players: Record<PlayerId, StepPlayerState>;
  /** Sequential: index into `involved` of the player whose turn it is. */
  turn: number;
  /** Lockstep: number of resolved ticks. */
  tick: number;
  /** Turns steps: set by `completeStep()`. */
  complete: boolean;
  data: Record<string, Json>;
}

/**
 * A reaction (PLAN.md §5.1.10): during one player's turn, other players
 * may each answer (e.g. claim the discard). It closes when every invited player
 * has answered, or when the host sends `closeReaction` (a timeout).
 */
export interface Reaction {
  readonly id: string;
  readonly step: StepId;
  readonly topic: string;
  /** The player whose turn it is; distance in turn order is measured from here. */
  readonly from: PlayerId;
  readonly invited: PlayerId[];
  /** The answers a player may give (the first is the "pass" used on timeout). */
  readonly options: readonly Json[];
  /** Per invited player: their answer, or null while undecided. Hidden from others. */
  answers: Record<PlayerId, Json | null>;
  readonly data: Json;
}

// ── Setup and options ─────────────────────────────────────────────────────────

export interface GameSetup {
  readonly game: GameId;
  readonly players: readonly SetupPlayer[];
  /** The first dealer; random (from the seed) if omitted. */
  readonly dealer?: PlayerId;
  readonly options?: {
    /** Only the rules that differ from the defaults. */
    readonly houseRules?: Readonly<Record<string, Json>>;
    /** Game-specific settings (e.g. number of jokers); validated by the game's setup. */
    readonly settings?: JsonObject;
  };
}

export interface GameOptions {
  readonly houseRules: Readonly<Record<string, Json>>;
  readonly settings: JsonObject;
}

// ── State ─────────────────────────────────────────────────────────────────────

export interface RoundResult {
  readonly round: number;
  /** Points scored in this round (game-defined meaning). */
  readonly points: Readonly<Record<PlayerId, number>>;
}

export interface GameState {
  readonly schemaVersion: 1;
  readonly seed: string;
  rng: RngState;
  readonly game: GameId;
  readonly options: GameOptions;
  status: "playing" | "finished";
  /** 1-based. */
  round: number;
  /** Fixed number of rounds, or null if the game decides (`isGameOver`). */
  readonly rounds: number | null;
  readonly seatOrder: readonly PlayerId[];
  dealer: PlayerId;
  /** Direction of play (the deal itself always passes to the left). */
  direction: Direction;
  /** Whose turn it is in a `turns` step (null elsewhere). */
  turn: PlayerId | null;
  players: Record<PlayerId, PlayerState>;
  cards: Record<CardId, CardRecord>;
  /** Which zone each card is in (kept in step with `zones[*].cards`). */
  where: Record<CardId, ZoneId>;
  zones: Record<ZoneId, Zone>;
  step: StepState | null;
  reaction: Reaction | null;
  results: RoundResult[];
  /** Final ranking once finished: places, best first; a place may hold tied players. */
  ranking: PlayerId[][] | null;
  counters: { card: number; prompt: number; reaction: number };
  /** Game-owned data. Never shown in views. */
  data: Record<string, Json>;
}

// ── Actions ───────────────────────────────────────────────────────────────────

export type Action =
  | {
      readonly type: "step";
      readonly player: PlayerId;
      readonly name: string;
      readonly payload?: Json;
    }
  | { readonly type: "commit"; readonly player: PlayerId; readonly payload: Json }
  | {
      readonly type: "answerPrompt";
      readonly player: PlayerId;
      readonly prompt: PromptId;
      readonly answer: PromptAnswer;
    }
  | {
      readonly type: "react";
      readonly player: PlayerId;
      readonly reaction: string;
      readonly answer: Json;
    }
  /** Reorder a zone the player owns and can see (hand sorting); always allowed. */
  | {
      readonly type: "arrange";
      readonly player: PlayerId;
      readonly zone: ZoneId;
      readonly order: readonly CardId[];
    }
  /** Host-only (`player: "@host"`): close the open reaction (timeout). */
  | { readonly type: "closeReaction"; readonly player: PlayerId; readonly reaction: string };

/** What a player may do now (drives UIs and bots). */
export type ActionDescriptor =
  | { readonly type: "answerPrompt"; readonly prompt: Prompt }
  | {
      readonly type: "step";
      readonly name: string;
      /**
       * The allowed payloads when they can be listed (a bot or UI picks one).
       * Omitted for free-form payloads (e.g. a meld), which the step validates.
       */
      readonly payloads?: readonly Json[];
      /** Optional extra information for UIs (e.g. which cards could be played). */
      readonly hint?: Json;
    }
  | {
      readonly type: "commit";
      /** The allowed commits, or omitted for free-form commits the step validates. */
      readonly payloads?: readonly Json[];
      /** Optional information for UIs and bots (e.g. the cards that may be chosen). */
      readonly hint?: Json;
    }
  | { readonly type: "react"; readonly reaction: string; readonly options: readonly Json[] }
  | { readonly type: "arrange"; readonly zones: readonly ZoneId[] }
  | { readonly type: "closeReaction"; readonly reaction: string };

// ── Events ────────────────────────────────────────────────────────────────────

/**
 * Domain events (PLAN.md §5.1.8). Engine events have fixed shapes; games add
 * their own with any `type`. `only` limits an event to some players (e.g. "you
 * may claim"); spectators never get such events. Card moves are redacted per
 * viewer by `eventsFor`.
 */
export type GameEvent = {
  readonly type: string;
  readonly only?: readonly PlayerId[];
  readonly [key: string]: Json | undefined;
};

/** The event for cards changing zones. `seenBy` decides who gets ids and faces. */
export interface CardsMovedEvent {
  readonly type: "cardsMoved";
  readonly from: ZoneId | null;
  readonly to: ZoneId;
  readonly cards: readonly CardId[];
  readonly faces: readonly Json[];
  /** "all", or the viewers who may see the faces (players and possibly the spectator). */
  readonly seenBy: SeenBy;
  readonly [key: string]: Json | undefined;
}

// ── Errors ────────────────────────────────────────────────────────────────────

export type EngineErrorCode =
  | "MALFORMED_ACTION"
  | "UNKNOWN_PLAYER"
  | "GAME_FINISHED"
  | "NOT_YOUR_TURN"
  | "ACTION_NOT_ALLOWED"
  | "PROMPT_PENDING"
  | "NO_SUCH_PROMPT"
  | "INVALID_ANSWER"
  | "INVALID_PAYLOAD"
  | "REACTION_OPEN"
  | "NO_SUCH_REACTION"
  | "HOST_ONLY"
  | (string & {});

export interface EngineError {
  readonly code: EngineErrorCode;
  readonly message: string;
}

/** Thrown by steps and the kernel to reject a player action (the action changes nothing). */
export class RuleViolation extends Error {
  constructor(
    readonly code: EngineErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RuleViolation";
  }
}
