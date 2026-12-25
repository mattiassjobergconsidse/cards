/**
 * Lobby types and schemas: who is in the room, the seat order and the game
 * settings the host has chosen. Ported from brew and made game-generic
 * (PLAN.md §6.2): the settings name a game from the registry, and its house
 * rules are checked against that game's metadata (`settingsProblem`).
 */
import { gameOf, type Json, type PlayerId, type Registry, resolveHouseRules } from "@cards/engine";
import { z } from "zod";

export const MAX_NAME_LENGTH = 20;
/** The most seats any game may have (Plump: 7). */
export const MAX_SEATS = 8;

export const playerNameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);
export const playerIdSchema = z.string().min(1).max(32);
const gameIdSchema = z.string().min(1).max(32);

/** Buy questions and other reactions: seconds to answer (PLAN.md §6.4); null waits for everyone. */
export const DEFAULT_CLAIM_SECONDS = 8;
export const MIN_CLAIM_SECONDS = 3;
export const MAX_CLAIM_SECONDS = 60;

export interface LobbySettings {
  /** The game to play (a module in the registry). */
  readonly game: string;
  /** Only the rules the host changed; the rest are the game's defaults. */
  readonly houseRules: Readonly<Record<string, Json>>;
  /** The first dealer: a seated player, or "random" (the game seed picks). */
  readonly dealer: PlayerId | "random";
  /** Seconds to answer a reaction (e.g. a buy question), or null to wait for everyone. */
  readonly claimSeconds: number | null;
}

const houseRulesSchema = z
  .record(z.string().min(1).max(64), z.json())
  .refine((r) => Object.keys(r).length <= 64);

export const lobbySettingsSchema = z
  .object({
    game: gameIdSchema,
    houseRules: houseRulesSchema,
    dealer: z.union([z.literal("random"), playerIdSchema]),
    claimSeconds: z.number().int().min(MIN_CLAIM_SECONDS).max(MAX_CLAIM_SECONDS).nullable(),
  })
  .strict();

/** A new room's settings for `game`: the game's own rules, a random dealer, 8 seconds to answer. */
export function defaultLobbySettings(game: string): LobbySettings {
  return { game, houseRules: {}, dealer: "random", claimSeconds: DEFAULT_CLAIM_SECONDS };
}

/**
 * Why these settings can't be used with this registry, or null if they can:
 * the shape, a known game, and house rules the game knows with allowed values.
 */
export function settingsProblem(settings: unknown, registry: Registry): string | null {
  const parsed = lobbySettingsSchema.safeParse(settings);
  if (!parsed.success) return "malformed settings";
  const s = parsed.data;
  if (!Object.hasOwn(registry.games, s.game)) return `unknown game ${s.game}`;
  try {
    resolveHouseRules(gameOf(registry, s.game), s.houseRules as Record<string, Json>);
  } catch (e) {
    return (e as Error).message;
  }
  return null;
}

/** How many players the chosen game takes. */
export function seatRange(
  settings: LobbySettings,
  registry: Registry,
): { min: number; max: number } {
  return gameOf(registry, settings.game).module.players;
}

/** Computer players: run by the host's device. */
export const BOT_LEVELS = ["easy", "normal"] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
export const botLevelSchema = z.enum(BOT_LEVELS);

export interface LobbyPlayer {
  readonly id: PlayerId;
  readonly name: string;
  readonly ready: boolean;
  readonly connected: boolean;
  /** The player whose device hosts the game. */
  readonly host: boolean;
  /** A computer player and its level, or null for a person. */
  readonly bot: BotLevel | null;
  /** A person who is away: a computer is playing for them until they're back (Phase 12). */
  readonly standIn?: boolean;
  /** A person away long enough (mid-game) that the host may let a computer stand in. */
  readonly canStandIn?: boolean;
}

export const lobbyPlayerSchema = z
  .object({
    id: playerIdSchema,
    name: z.string().max(MAX_NAME_LENGTH),
    ready: z.boolean(),
    connected: z.boolean(),
    host: z.boolean(),
    bot: botLevelSchema.nullable(),
    standIn: z.boolean().optional(),
    canStandIn: z.boolean().optional(),
  })
  .strict();

export interface LobbyView {
  /** Players in seat order (clockwise). */
  readonly players: readonly LobbyPlayer[];
  readonly settings: LobbySettings;
  readonly started: boolean;
  /** The chosen game's player range. */
  readonly minPlayers: number;
  readonly maxPlayers: number;
  /** TV / table screens watching; they take no seat. */
  readonly watchers: number;
  /**
   * Host migration: which player's device takes over if the host disappears
   * during a game (it gets the host's backups), or null.
   */
  readonly successor: PlayerId | null;
  /** How many times the host has moved to another device in this room (0 = the original host). */
  readonly epoch: number;
}

export const lobbyViewSchema = z
  .object({
    players: z.array(lobbyPlayerSchema).max(MAX_SEATS),
    settings: lobbySettingsSchema,
    started: z.boolean(),
    minPlayers: z.number().int().min(1),
    maxPlayers: z.number().int().min(1),
    watchers: z.number().int().min(0),
    successor: playerIdSchema.nullable(),
    epoch: z.number().int().min(0),
  })
  .strict();

/** Names compare without case and surrounding spaces ("Bo" and " bo" are the same name). */
export function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

/**
 * `name`, or "name 2", "name 3" … — the first that none of `taken` has
 * (each player's name is unique in a room).
 */
export function uniqueName(name: string, taken: readonly string[]): string {
  if (!taken.some((t) => sameName(t, name))) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = `${name.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`;
    if (!taken.some((t) => sameName(t, candidate))) return candidate;
  }
}

/** A lobby change sent by a player. All but name and ready are accepted from the host only. */
export type LobbyChange =
  | { readonly kind: "name"; readonly name: string }
  | { readonly kind: "ready"; readonly ready: boolean }
  | { readonly kind: "seatOrder"; readonly order: readonly PlayerId[] }
  /** Remove a player (or a computer player) before the game starts. */
  | { readonly kind: "kick"; readonly player: PlayerId }
  /** Change settings; choosing another game resets the house rules unless they are given too. */
  | { readonly kind: "settings"; readonly settings: Partial<LobbySettings> }
  | { readonly kind: "start" }
  /** Add a computer player (before the start; kick removes it). */
  | { readonly kind: "addBot"; readonly name: string; readonly level: BotLevel }
  /** After the game is over: back to the lobby with the same players and settings. */
  | { readonly kind: "playAgain" }
  /**
   * Mid-game, host only: let a computer play for a person who has been away a
   * while (on), or stop (off). It also stops by itself when they're back.
   */
  | { readonly kind: "standIn"; readonly player: PlayerId; readonly on: boolean };

export const lobbyChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("name"), name: playerNameSchema }).strict(),
  z.object({ kind: z.literal("ready"), ready: z.boolean() }).strict(),
  z
    .object({ kind: z.literal("seatOrder"), order: z.array(playerIdSchema).max(MAX_SEATS) })
    .strict(),
  z.object({ kind: z.literal("kick"), player: playerIdSchema }).strict(),
  z.object({ kind: z.literal("settings"), settings: lobbySettingsSchema.partial() }).strict(),
  z.object({ kind: z.literal("start") }).strict(),
  z.object({ kind: z.literal("addBot"), name: playerNameSchema, level: botLevelSchema }).strict(),
  z.object({ kind: z.literal("playAgain") }).strict(),
  z.object({ kind: z.literal("standIn"), player: playerIdSchema, on: z.boolean() }).strict(),
]);
