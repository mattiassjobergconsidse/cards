/**
 * Public engine API (PLAN.md §5.3): createGame, applyAction, legalActions,
 * replay. Every call is pure: it returns a new state and never mutates its
 * input. The round/step flow is ported from brew; `turns` steps and reaction
 * reactions are new for card games.
 */
import { produce } from "immer";
import { Kernel, readContext } from "./kernel";
import { validateAnswer } from "./prompts";
import {
  type CompiledGame,
  gameOf,
  type Registry,
  resolveHouseRules,
  type StepDef,
} from "./registry";
import { seedRng } from "./rng";
import { leftOf } from "./seats";
import {
  type Action,
  type ActionDescriptor,
  type EngineError,
  type GameEvent,
  type GameSetup,
  type GameState,
  HOST,
  type Json,
  type PlayerId,
  RuleViolation,
  SPECTATOR,
  type StepState,
  type ZoneId,
} from "./types";

/** Bumped when the game-module API changes incompatibly. */
export const ENGINE_API_VERSION = 1;

export type ActionResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly GameEvent[] }
  | { readonly ok: false; readonly error: EngineError };

/** Guard against steps that never complete. */
const MAX_TRANSITIONS = 10_000;

const sameJson = (a: Json | undefined, b: Json | undefined) =>
  JSON.stringify(a) === JSON.stringify(b);

// ── Setup ─────────────────────────────────────────────────────────────────────

/**
 * Start a new game. Throws on an invalid setup (a lobby bug, not a player
 * error): unknown game, wrong player count, duplicate IDs, unknown dealer, or
 * house rules the game doesn't allow.
 */
export function createGame(setup: GameSetup, registry: Registry, seed: string): GameState {
  return createGameWithEvents(setup, registry, seed).state;
}

/** Like `createGame`, also returning the events of setup and round 1's start. */
export function createGameWithEvents(
  setup: GameSetup,
  registry: Registry,
  seed: string,
): { state: GameState; events: GameEvent[] } {
  const game = gameOf(registry, setup.game);
  const ids = setup.players.map((p) => p.id);
  const { min, max } = game.module.players;
  if (ids.length < min || ids.length > max)
    throw new RangeError(`${setup.game} needs ${min}–${max} players, got ${ids.length}`);
  if (new Set(ids).size !== ids.length) throw new RangeError("player IDs must be unique");
  if (ids.some((id) => id === HOST || id === SPECTATOR || id.length === 0))
    throw new RangeError("invalid player ID");
  if (setup.dealer !== undefined && !ids.includes(setup.dealer))
    throw new RangeError(`unknown dealer ${setup.dealer}`);

  const initial: GameState = {
    schemaVersion: 1,
    seed,
    rng: seedRng(seed),
    game: setup.game,
    options: {
      houseRules: resolveHouseRules(game, setup.options?.houseRules),
      settings: { ...(setup.options?.settings ?? {}) },
    },
    status: "playing",
    round: 1,
    rounds: game.module.rounds,
    seatOrder: ids,
    dealer: setup.dealer ?? (ids[0] as PlayerId),
    direction: 1,
    turn: null,
    players: Object.fromEntries(
      setup.players.map((p) => [
        p.id,
        {
          id: p.id,
          name: p.name,
          score: 0,
          finished: null,
          eliminated: null,
          prompts: [],
          data: {},
        },
      ]),
    ),
    cards: {},
    where: {},
    zones: {},
    step: null,
    reaction: null,
    results: [],
    ranking: null,
    counters: { card: 0, prompt: 0, reaction: 0 },
    data: {},
  };

  const events: GameEvent[] = [];
  const state = produce(initial, (draft) => {
    const k = new Kernel(draft, game, events);
    if (setup.dealer === undefined) draft.dealer = ids[k.rng.int(ids.length)] as PlayerId;
    game.module.setup(k);
    k.emit({ type: "gameStarted", game: setup.game, dealer: draft.dealer });
    startRound(k);
    settle(k);
  });
  return { state, events };
}

// ── Round and step flow ───────────────────────────────────────────────────────

function startRound(k: Kernel): void {
  const d = k.draft;
  k.emit({ type: "roundStarted", round: d.round, dealer: d.dealer });
  k.game.module.roundStart?.(k);
  enterStepFrom(k, 0);
}

function endRound(k: Kernel): void {
  const d = k.draft;
  d.step = null;
  if (d.turn !== null) k.setTurn(null);
  k.game.module.roundEnd?.(k);
  k.emit({ type: "roundEnded", round: d.round });
  const over =
    (d.rounds !== null && d.round >= d.rounds) || (k.game.module.isGameOver?.(k) ?? false);
  if (over) {
    d.ranking = k.game.module.ranking(k);
    d.status = "finished";
    k.emit({ type: "gameFinished", ranking: d.ranking });
    return;
  }
  // The deal passes to the left.
  d.dealer = leftOf(d.seatOrder, d.dealer);
  d.round += 1;
  startRound(k);
}

function stepDef(game: CompiledGame, id: string): StepDef {
  const def = game.pipeline.find((s) => s.id === id);
  if (!def) throw new Error(`step ${id} is not in the pipeline`);
  return def;
}

/** Enter the first applicable step at or after pipeline index `from`. */
function enterStepFrom(k: Kernel, from: number): void {
  const d = k.draft;
  const pipeline = k.game.pipeline;
  for (let i = from; i < pipeline.length; i++) {
    const def = pipeline[i] as StepDef;
    // Provisional step so appliesTo/involves can read step data.
    d.step = emptyStep(def, []);
    if (def.appliesTo && !def.appliesTo(k)) continue;
    const active = new Set(k.activePlayers());
    const involved = k
      .turnOrder()
      .filter((p) => active.has(p) && (!def.involves || def.involves(k, p)));
    d.step = emptyStep(def, involved);
    k.emit({ type: "stepStarted", step: def.id });
    def.enter?.(k);
    if (def.kind === "auto") for (const p of involved) k.done(p);
    else if (def.kind === "sequential") beginTurn(k, def);
    else if (def.kind === "turns" && d.turn === null) {
      const first = involved[0];
      const step = d.step;
      if (step && first === undefined) step.complete = true;
      else if (step && !step.complete && first !== undefined) k.setTurn(first);
    }
    return;
  }
  endRound(k);
}

function emptyStep(def: StepDef, involved: PlayerId[]): StepState {
  return {
    id: def.id,
    kind: def.kind,
    involved,
    players: Object.fromEntries(involved.map((p) => [p, { done: false, commit: null }])),
    turn: 0,
    tick: 0,
    complete: false,
    data: {},
  };
}

/** Sequential steps: skip done players and announce whose turn it is. */
function beginTurn(k: Kernel, def: StepDef): void {
  const s = k.draft.step;
  if (!s) return;
  while (s.turn < s.involved.length && s.players[s.involved[s.turn] as PlayerId]?.done) s.turn += 1;
  const current = s.involved[s.turn];
  if (current !== undefined) def.onTurn?.(k, current);
}

function anyPrompts(state: Readonly<GameState>): boolean {
  return Object.values(state.players).some((p) => p.prompts.length > 0);
}

function stepComplete(k: Kernel): boolean {
  const d = k.draft;
  const s = d.step;
  if (!s || anyPrompts(d) || d.reaction) return false;
  if (s.kind === "turns") return s.complete;
  return s.involved.every((p) => s.players[p]?.done);
}

/** Lockstep: resolve the tick once every waiting player has committed. */
function resolveLockstepTick(k: Kernel, def: StepDef): boolean {
  const s = k.draft.step;
  if (!s || def.kind !== "lockstep") return false;
  const waiting = s.involved.filter((p) => !s.players[p]?.done);
  if (waiting.length === 0 || !waiting.every((p) => s.players[p]?.commit !== null)) return false;
  const commits = Object.fromEntries(waiting.map((p) => [p, s.players[p]?.commit ?? null]));
  for (const p of waiting) {
    const st = s.players[p];
    if (st) st.commit = null;
  }
  s.tick += 1;
  def.onCommits?.(k, commits);
  return true;
}

/** A reaction closes once everyone has answered (or the host timed it out). */
function closeReactionIfAnswered(k: Kernel): boolean {
  const d = k.draft;
  const w = d.reaction;
  if (!w?.invited.every((p) => w.answers[p] !== null)) return false;
  const reaction = JSON.parse(JSON.stringify(w)) as typeof w;
  const answers = Object.fromEntries(reaction.invited.map((p) => [p, reaction.answers[p] as Json]));
  d.reaction = null;
  k.emit({ type: "reactionClosed", reaction: reaction.id, topic: reaction.topic, answers });
  const def = stepDef(k.game, reaction.step);
  if (!def.onReactionClosed)
    throw new Error(`step ${def.id} opened a reaction but has no onReactionClosed()`);
  def.onReactionClosed(k, reaction, answers);
  return true;
}

/** Advance reactions, ticks, turns and steps until the game waits for input. */
function settle(k: Kernel): void {
  for (let n = 0; n < MAX_TRANSITIONS; n++) {
    const d = k.draft;
    if (d.status === "finished" || !d.step) return;
    if (closeReactionIfAnswered(k)) continue;
    if (d.reaction) return;
    const def = stepDef(k.game, d.step.id);
    def.sync?.(k);
    if (d.reaction) continue;
    if (resolveLockstepTick(k, def)) continue;
    if (def.kind === "sequential") {
      const before = d.step.turn;
      const current = d.step.involved[d.step.turn];
      if (current !== undefined && d.step.players[current]?.done && !anyPrompts(d)) {
        d.step.turn += 1;
        beginTurn(k, def);
        if (d.step.turn !== before) continue;
      }
    }
    if (!stepComplete(k)) return;
    def.exit?.(k);
    k.emit({ type: "stepCompleted", step: def.id });
    if (d.turn !== null) k.setTurn(null);
    enterStepFrom(k, k.game.pipeline.indexOf(def) + 1);
  }
  throw new Error("engine: too many transitions (a step never completes?)");
}

// ── Actions ───────────────────────────────────────────────────────────────────

function sequentialTurn(state: Readonly<GameState>): PlayerId | undefined {
  return state.step?.involved[state.step.turn];
}

/** Zones `player` may rearrange: their own hands (owner-visible, 2+ cards). */
function arrangeableZones(state: Readonly<GameState>, player: PlayerId): ZoneId[] {
  return Object.values(state.zones)
    .filter((z) => z.owner === player && z.visibility === "owner" && z.cards.length > 1)
    .map((z) => z.id);
}

function dispatch(k: Kernel, action: Action): void {
  const d = k.draft;

  if (action.type === "closeReaction") {
    const w = d.reaction;
    if (!w || w.id !== action.reaction)
      throw new RuleViolation("NO_SUCH_REACTION", "no such reaction");
    for (const p of w.invited) if (w.answers[p] === null) w.answers[p] = w.options[0] as Json;
    k.emit({ type: "reactionTimedOut", reaction: w.id });
    return;
  }

  const player = k.player(action.player);

  if (action.type === "arrange") {
    const zone = d.zones[action.zone];
    if (!zone || !arrangeableZones(d, action.player).includes(action.zone))
      throw new RuleViolation("ACTION_NOT_ALLOWED", `you can't rearrange ${action.zone}`);
    const same =
      action.order.length === zone.cards.length &&
      new Set(action.order).size === action.order.length &&
      action.order.every((c) => zone.cards.includes(c));
    if (!same) throw new RuleViolation("INVALID_PAYLOAD", "the order must list the zone's cards");
    zone.cards = [...action.order];
    k.emit({ type: "arranged", zone: action.zone, only: [action.player] });
    return;
  }

  if (action.type === "react") {
    const w = d.reaction;
    if (!w || w.id !== action.reaction)
      throw new RuleViolation("NO_SUCH_REACTION", "no such reaction");
    if (!w.invited.includes(action.player))
      throw new RuleViolation("ACTION_NOT_ALLOWED", `${action.player} is not invited`);
    if (w.answers[action.player] !== null)
      throw new RuleViolation("ACTION_NOT_ALLOWED", `${action.player} has already answered`);
    if (!w.options.some((o) => sameJson(o, action.answer)))
      throw new RuleViolation(
        "INVALID_ANSWER",
        `answer must be one of ${JSON.stringify(w.options)}`,
      );
    w.answers[action.player] = action.answer;
    k.emit({ type: "reactionAnswered", reaction: w.id, player: action.player });
    return;
  }

  if (action.type === "answerPrompt") {
    const head = player.prompts[0];
    if (!player.prompts.some((p) => p.id === action.prompt))
      throw new RuleViolation("NO_SUCH_PROMPT", `no open prompt ${action.prompt}`);
    if (!head || head.id !== action.prompt)
      throw new RuleViolation("PROMPT_PENDING", `answer prompt ${head?.id} first`);
    validateAnswer(head, action.answer);
    const prompt = JSON.parse(JSON.stringify(head));
    player.prompts.shift();
    k.emit({ type: "promptAnswered", player: action.player, prompt: prompt.id });
    const def = stepDef(k.game, prompt.step);
    if (!def.onPrompt) throw new Error(`step ${def.id} raised a prompt but has no onPrompt()`);
    def.onPrompt(k, action.player, prompt, action.answer);
    return;
  }

  // step / commit
  if (d.reaction) throw new RuleViolation("REACTION_OPEN", "wait until the reaction closes");
  if (player.prompts.length > 0)
    throw new RuleViolation("PROMPT_PENDING", `answer prompt ${player.prompts[0]?.id} first`);
  const s = d.step;
  if (!s) throw new RuleViolation("ACTION_NOT_ALLOWED", "no step in progress");
  const def = stepDef(k.game, s.id);

  if (action.type === "commit") {
    const ps = s.players[action.player];
    if (def.kind !== "lockstep" || !ps || ps.done)
      throw new RuleViolation("ACTION_NOT_ALLOWED", `step ${s.id} takes no commit from you`);
    if (ps.commit !== null)
      throw new RuleViolation("ACTION_NOT_ALLOWED", `${action.player} already committed`);
    if (def.commitOptions) {
      const options = def.commitOptions(k, action.player);
      if (!options.some((o) => sameJson(o, action.payload)))
        throw new RuleViolation(
          "INVALID_PAYLOAD",
          `commit must be one of ${JSON.stringify(options)}`,
        );
    } else if (def.validateCommit) {
      def.validateCommit(k, action.player, action.payload);
    } else {
      throw new Error(`lockstep step ${def.id} has neither commitOptions() nor validateCommit()`);
    }
    ps.commit = action.payload;
    k.emit({ type: "committed", player: action.player });
    return;
  }

  // step action
  if (def.kind === "turns" && d.turn !== action.player)
    throw new RuleViolation("NOT_YOUR_TURN", `it is ${d.turn}'s turn`);
  if (def.kind === "sequential" && sequentialTurn(d) !== action.player)
    throw new RuleViolation("NOT_YOUR_TURN", `it is ${sequentialTurn(d)}'s turn`);
  const legal = stepActions(k, def, action.player).filter((a) => a.name === action.name);
  if (legal.length === 0 || !def.onAction)
    throw new RuleViolation("ACTION_NOT_ALLOWED", `${action.name} is not possible now`);
  const listed = legal.flatMap((a) => (a.payloads === undefined ? [] : a.payloads));
  const free = legal.some((a) => a.payloads === undefined);
  if (!free && !listed.some((p) => sameJson(p, action.payload)))
    throw new RuleViolation("INVALID_PAYLOAD", `${action.name}: payload not allowed`);
  def.onAction(k, action.player, action.name, action.payload);
}

type StepActionDescriptor = Extract<ActionDescriptor, { type: "step" }>;

function stepActions(ctx: Kernel, def: StepDef, player: PlayerId): StepActionDescriptor[] {
  const s = ctx.draft.step;
  if (!s || def.kind === "auto" || !def.actions) return [];
  if (def.kind === "turns") {
    if (ctx.draft.turn !== player) return [];
  } else {
    const ps = s.players[player];
    if (!ps || ps.done) return [];
    if (def.kind === "sequential" && sequentialTurn(ctx.draft) !== player) return [];
    if (def.kind === "lockstep" && ps.commit !== null) return [];
  }
  return def.actions(ctx, player).filter((a): a is StepActionDescriptor => a.type === "step");
}

/**
 * Apply an action. Returns the new state and the events it caused, or an error
 * (and no change) if the action isn't allowed. Never throws on bad input.
 */
export function applyAction(state: GameState, action: Action, registry: Registry): ActionResult {
  const malformed = actionShapeError(action);
  if (malformed !== null)
    return { ok: false, error: { code: "MALFORMED_ACTION", message: malformed } };
  if (state.status === "finished")
    return { ok: false, error: { code: "GAME_FINISHED", message: "the game is over" } };
  if (action.type === "closeReaction") {
    if (action.player !== HOST)
      return { ok: false, error: { code: "HOST_ONLY", message: "only the host closes reactions" } };
  } else if (!Object.hasOwn(state.players, action.player)) {
    return {
      ok: false,
      error: { code: "UNKNOWN_PLAYER", message: `unknown player ${action.player}` },
    };
  }
  const game = gameOf(registry, state.game);
  const events: GameEvent[] = [];
  try {
    const next = produce(state, (draft) => {
      const k = new Kernel(draft, game, events);
      dispatch(k, action);
      settle(k);
    });
    return { ok: true, state: next, events };
  } catch (e) {
    if (e instanceof RuleViolation)
      return { ok: false, error: { code: e.code, message: e.message } };
    throw e;
  }
}

/** Largest JSON nesting depth accepted in an action. */
const MAX_JSON_DEPTH = 8;

/** True for plain JSON values (no undefined, functions, NaN, class instances or deep nesting). */
export function isJsonValue(value: unknown, depth = 0): boolean {
  if (depth > MAX_JSON_DEPTH) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((v) => isJsonValue(v, depth + 1));
  if (typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.values(value).every((v) => isJsonValue(v, depth + 1));
}

/** The fields each action type may have (anything else is refused, so logs stay plain JSON). */
const ACTION_FIELDS: Readonly<Record<string, readonly string[]>> = {
  step: ["type", "player", "name", "payload"],
  commit: ["type", "player", "payload"],
  answerPrompt: ["type", "player", "prompt", "answer"],
  react: ["type", "player", "reaction", "answer"],
  arrange: ["type", "player", "zone", "order"],
  closeReaction: ["type", "player", "reaction"],
};

/** Why `action` isn't a well-formed Action, or null if it is. */
function actionShapeError(action: unknown): string | null {
  if (typeof action !== "object" || action === null || Array.isArray(action))
    return "an action must be an object";
  const proto = Object.getPrototypeOf(action);
  if (proto !== Object.prototype && proto !== null) return "an action must be a plain object";
  const a = action as Record<string, unknown>;
  if (typeof a["player"] !== "string") return "action.player must be a string";
  const fields = Object.hasOwn(ACTION_FIELDS, String(a["type"]))
    ? ACTION_FIELDS[String(a["type"])]
    : undefined;
  const extra = fields && Object.keys(a).find((k) => !fields.includes(k));
  if (extra !== undefined) return `unknown field action.${extra}`;
  const str = (key: string) =>
    typeof a[key] === "string" ? null : `action.${key} must be a string`;
  switch (a["type"]) {
    case "step":
      if (typeof a["name"] !== "string") return "action.name must be a string";
      if (a["payload"] !== undefined && !isJsonValue(a["payload"]))
        return "action.payload must be a JSON value";
      return null;
    case "commit":
      return isJsonValue(a["payload"]) ? null : "action.payload must be a JSON value";
    case "answerPrompt":
      return str("prompt") ?? (isJsonValue(a["answer"]) ? null : "action.answer must be JSON");
    case "react":
      return str("reaction") ?? (isJsonValue(a["answer"]) ? null : "action.answer must be JSON");
    case "arrange": {
      const order = a["order"];
      if (!Array.isArray(order) || !order.every((c) => typeof c === "string"))
        return "action.order must be a list of card IDs";
      return str("zone");
    }
    case "closeReaction":
      return str("reaction");
    default:
      return `unknown action type ${JSON.stringify(String(a["type"]))}`;
  }
}

/**
 * What `player` may do now. An open prompt comes first; during a reaction
 * reaction only invited players act. Rearranging one's hand is always possible.
 * For `"@host"`, the only action is closing an open reaction.
 */
export function legalActions(
  state: GameState,
  player: PlayerId,
  registry: Registry,
): ActionDescriptor[] {
  if (state.status === "finished") return [];
  if (player === HOST)
    return state.reaction ? [{ type: "closeReaction", reaction: state.reaction.id }] : [];
  if (!Object.hasOwn(state.players, player)) return [];
  const p = state.players[player];
  if (!p) return [];
  const zones = arrangeableZones(state, player);
  const arrange: ActionDescriptor[] = zones.length > 0 ? [{ type: "arrange", zones }] : [];
  const head = p.prompts[0];
  if (head) return [{ type: "answerPrompt", prompt: head }, ...arrange];
  const w = state.reaction;
  if (w) {
    const mine = w.invited.includes(player) && w.answers[player] === null;
    return [
      ...(mine ? [{ type: "react" as const, reaction: w.id, options: w.options }] : []),
      ...arrange,
    ];
  }
  const s = state.step;
  if (!s) return arrange;
  const game = gameOf(registry, state.game);
  const def = stepDef(game, s.id);
  const k = readContext(state, game) as Kernel;
  const out: ActionDescriptor[] = [];
  if (def.kind === "lockstep") {
    const ps = s.players[player];
    if (ps && !ps.done && ps.commit === null) {
      if (def.commitOptions) out.push({ type: "commit", payloads: def.commitOptions(k, player) });
      else {
        const hint = def.commitHint?.(k, player);
        out.push(hint === undefined ? { type: "commit" } : { type: "commit", hint });
      }
    }
  }
  out.push(...stepActions(k, def, player));
  return [...out, ...arrange];
}

/** Rebuild a game from its setup, seed and action log. Throws if any action fails. */
export function replay(
  setup: GameSetup,
  seed: string,
  log: readonly Action[],
  registry: Registry,
): GameState {
  let state = createGame(setup, registry, seed);
  log.forEach((action, i) => {
    const result = applyAction(state, action, registry);
    if (!result.ok)
      throw new Error(`replay failed at action ${i}: ${result.error.code} ${result.error.message}`);
    state = result.state;
  });
  return state;
}

// ── Helpers for tests and tools ───────────────────────────────────────────────

/**
 * Card conservation (PLAN.md §5.7): every card is in exactly one zone, `where`
 * agrees with the zones, and nothing is orphaned. Returns problems (empty = ok).
 */
export function cardProblems(state: Readonly<GameState>): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const z of Object.values(state.zones)) {
    for (const c of z.cards) {
      if (seen.has(c)) problems.push(`${c} is in two places`);
      seen.add(c);
      if (!Object.hasOwn(state.cards, c)) problems.push(`${c} in ${z.id} has no record`);
      if (state.where[c] !== z.id)
        problems.push(`${c} is in ${z.id} but where says ${state.where[c]}`);
    }
  }
  for (const c of Object.keys(state.cards)) if (!seen.has(c)) problems.push(`${c} is in no zone`);
  if (Object.keys(state.where).length !== Object.keys(state.cards).length)
    problems.push("where and cards differ in size");
  return problems;
}
