/**
 * Network messages (PLAN.md §6). Ported from brew. Every message is
 * validated with Zod on receipt; anything that doesn't parse is dropped.
 * Views and events come from the host (the authority) and are only checked
 * for shape at the top level; actions from clients are checked here and
 * again by the engine.
 *
 * Changes from brew: no player colours; no "lockstep" message (lockstep
 * steps use ordinary `commit` actions); clients may send `react` (answer a
 * buy question) and `arrange` (sort their hand); `state` carries the open
 * reaction's `deadline` (the state itself has no clock).
 */
import type {
  Action,
  ActionDescriptor,
  EngineError,
  GameEvent,
  PlayerId,
  PlayerView,
} from "@cards/engine";
import { z } from "zod";
import {
  type LobbyChange,
  type LobbyView,
  lobbyChangeSchema,
  lobbyViewSchema,
  playerIdSchema,
  playerNameSchema,
} from "./lobby";

// ── Shared pieces ─────────────────────────────────────────────────────────────

const json = z.json();
const object = <T>() =>
  z.custom<T>(
    (v) => typeof v === "object" && v !== null && !Array.isArray(v),
    "expected an object",
  );
const cardIdSchema = z.string().min(1).max(32);

/** The actions a client may send (closing a reaction is the host's own system action). */
export const actionSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("step"),
      player: playerIdSchema,
      name: z.string().max(64),
      payload: json.optional(),
    })
    .strict(),
  z.object({ type: z.literal("commit"), player: playerIdSchema, payload: json }).strict(),
  z
    .object({
      type: z.literal("answerPrompt"),
      player: playerIdSchema,
      prompt: z.string().max(64),
      answer: json,
    })
    .strict(),
  z
    .object({
      type: z.literal("react"),
      player: playerIdSchema,
      reaction: z.string().max(64),
      answer: json,
    })
    .strict(),
  z
    .object({
      type: z.literal("arrange"),
      player: playerIdSchema,
      zone: z.string().max(64),
      order: z.array(cardIdSchema).max(256),
    })
    .strict(),
]);

export const engineErrorSchema = z
  .object({ code: z.string().max(64), message: z.string() })
  .strict();

/**
 * Why the host turned a client away:
 * - version: another protocol or app build (reload the page);
 * - full / started: no seat for a new player;
 * - bad-secret: wrong room secret;
 * - kicked: the host removed the player from the lobby;
 * - replaced: the same player connected from another tab or device.
 */
export const REJECT_REASONS = [
  "version",
  "full",
  "started",
  "bad-secret",
  "kicked",
  "replaced",
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

// ── Client → host ─────────────────────────────────────────────────────────────

export type ClientMessage =
  | {
      readonly t: "hello";
      readonly protocol: number;
      readonly build: string;
      readonly playerToken: string;
      readonly name: string;
    }
  /** A TV / table screen: it joins without a seat and gets only the spectator view. */
  | { readonly t: "watch"; readonly protocol: number; readonly build: string }
  /** A look at the lobby before joining; the host answers with one "lobby" message and keeps no record. */
  | { readonly t: "peek"; readonly protocol: number; readonly build: string }
  | { readonly t: "intent"; readonly seq: number; readonly action: Action }
  | { readonly t: "lobby"; readonly change: LobbyChange }
  | { readonly t: "ping"; readonly ts: number }
  /**
   * Host migration, host → host: "I took over this room as host number
   * `epoch`". A host with a lower epoch (the old host, back after the
   * takeover) stops hosting and rejoins as a player.
   */
  | { readonly t: "takeover"; readonly epoch: number };

export const clientMessageSchema = z.discriminatedUnion("t", [
  z
    .object({
      t: z.literal("hello"),
      protocol: z.number().int(),
      build: z.string().max(64),
      playerToken: z.string().min(16).max(128),
      name: playerNameSchema,
    })
    .strict(),
  z
    .object({ t: z.literal("watch"), protocol: z.number().int(), build: z.string().max(64) })
    .strict(),
  z
    .object({ t: z.literal("peek"), protocol: z.number().int(), build: z.string().max(64) })
    .strict(),
  z.object({ t: z.literal("intent"), seq: z.number().int().min(1), action: actionSchema }).strict(),
  z.object({ t: z.literal("lobby"), change: lobbyChangeSchema }).strict(),
  z.object({ t: z.literal("ping"), ts: z.number() }).strict(),
  z.object({ t: z.literal("takeover"), epoch: z.number().int().min(1) }).strict(),
]);

// ── Host → client ─────────────────────────────────────────────────────────────

/** An open reaction's time limit: milliseconds left when the message was sent (no clocks to compare). */
export interface Deadline {
  readonly reaction: string;
  readonly msLeft: number;
}

export type HostMessage =
  /**
   * Accepted. `lastSeq` is the last intent sequence number the host has from
   * this player, so a reloaded client carries on numbering after it.
   */
  | {
      readonly t: "welcome";
      readonly seat: PlayerId | null;
      readonly lobby: LobbyView;
      readonly lastSeq: number;
    }
  | { readonly t: "reject"; readonly reason: RejectReason }
  /** The lobby changed (players, readiness, settings, seat order). */
  | { readonly t: "lobby"; readonly lobby: LobbyView }
  /**
   * The game changed: the full redacted view, the events of the change
   * (redacted for this player), what this player may do now, and the open
   * reaction's time limit if it has one.
   */
  | {
      readonly t: "state";
      readonly version: number;
      readonly view: PlayerView;
      readonly events: readonly GameEvent[];
      readonly actions: readonly ActionDescriptor[];
      readonly deadline: Deadline | null;
    }
  | { readonly t: "ack"; readonly seq: number; readonly ok: boolean; readonly error?: EngineError }
  | { readonly t: "pong"; readonly ts: number }
  /** Host migration: the host's latest backup of the room, sent only to the successor's device. */
  | { readonly t: "backup"; readonly backup: Readonly<Record<string, unknown>> };

export const hostMessageSchema = z.discriminatedUnion("t", [
  z
    .object({
      t: z.literal("welcome"),
      seat: playerIdSchema.nullable(),
      lobby: lobbyViewSchema,
      lastSeq: z.number().int().min(0),
    })
    .strict(),
  z.object({ t: z.literal("reject"), reason: z.enum(REJECT_REASONS) }).strict(),
  z.object({ t: z.literal("lobby"), lobby: lobbyViewSchema }).strict(),
  z
    .object({
      t: z.literal("state"),
      version: z.number().int().min(0),
      view: object<PlayerView>(),
      events: z.array(object<GameEvent>()),
      actions: z.array(object<ActionDescriptor>()),
      deadline: z
        .object({ reaction: z.string().max(64), msLeft: z.number().min(0) })
        .strict()
        .nullable(),
    })
    .strict(),
  z
    .object({
      t: z.literal("ack"),
      seq: z.number().int(),
      ok: z.boolean(),
      error: engineErrorSchema.optional(),
    })
    .strict(),
  z.object({ t: z.literal("pong"), ts: z.number() }).strict(),
  z
    .object({ t: z.literal("backup"), backup: object<Readonly<Record<string, unknown>>>() })
    .strict(),
]);

/** Parse an incoming client message; null if it isn't a valid one. */
export function parseClientMessage(data: unknown): ClientMessage | null {
  const r = clientMessageSchema.safeParse(data);
  return r.success ? (r.data as ClientMessage) : null;
}

/** Parse an incoming host message; null if it isn't a valid one. */
export function parseHostMessage(data: unknown): HostMessage | null {
  const r = hostMessageSchema.safeParse(data);
  return r.success ? (r.data as HostMessage) : null;
}
