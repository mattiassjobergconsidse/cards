/**
 * Game modules and the registry (PLAN.md §5.4). A game module supplies the
 * rules; the registry validates modules once and builds each game's step
 * pipeline, with optional extensions that insert, replace or wrap steps
 * (house variants, ported from brew's pack patches).
 */
import type { ReadContext, StepContext } from "./contexts";
import type {
  ActionDescriptor,
  GameId,
  Json,
  JsonObject,
  PlayerId,
  Prompt,
  PromptAnswer,
  Reaction,
  StepId,
  StepKind,
} from "./types";

export interface StepDef {
  readonly id: StepId;
  /** Position in the round pipeline (unique per game). */
  readonly order: number;
  readonly kind: StepKind;
  /** Skip the step this round when false. */
  appliesTo?(ctx: ReadContext): boolean;
  /** Which players take part (default: all active players). */
  involves?(ctx: ReadContext, player: PlayerId): boolean;
  enter?(ctx: StepContext): void;
  /** Called every time the engine settles, to react to changes made elsewhere. */
  sync?(ctx: StepContext): void;
  exit?(ctx: StepContext): void;
  /** The step actions `player` may take now (legal actions). */
  actions?(ctx: ReadContext, player: PlayerId): ActionDescriptor[];
  /** Handle a step action; throw `RuleViolation` to reject it. */
  onAction?(ctx: StepContext, player: PlayerId, name: string, payload: Json | undefined): void;
  onPrompt?(ctx: StepContext, player: PlayerId, prompt: Prompt, answer: PromptAnswer): void;
  /** Sequential steps: called when it becomes `player`'s turn. */
  onTurn?(ctx: StepContext, player: PlayerId): void;
  /** Lockstep: the allowed commits (listed). */
  commitOptions?(ctx: ReadContext, player: PlayerId): readonly Json[];
  /**
   * Lockstep with free-form commits (e.g. "pass these 3 cards"): throw a
   * `RuleViolation` if `payload` isn't allowed. Used when `commitOptions` is absent.
   */
  validateCommit?(ctx: ReadContext, player: PlayerId, payload: Json): void;
  /** Lockstep, free-form: optional hint for UIs and bots (e.g. the choosable cards). */
  commitHint?(ctx: ReadContext, player: PlayerId): Json;
  /** Lockstep: every waiting player has committed. */
  onCommits?(ctx: StepContext, commits: Readonly<Record<PlayerId, Json>>): void;
  /** A reaction opened by this step closed; unanswered players count as the first option. */
  onReactionClosed?(
    ctx: StepContext,
    reaction: Readonly<Reaction>,
    answers: Readonly<Record<PlayerId, Json>>,
  ): void;
}

/** A house rule: its allowed values and default (lobby panels are generated from these). */
export interface HouseRuleMeta {
  readonly key: string;
  readonly values: readonly Json[];
  readonly default: Json;
  /** Where it comes from, e.g. the open question "HW-4". */
  readonly source?: string;
}

export interface GameModule {
  readonly id: GameId;
  readonly players: { readonly min: number; readonly max: number };
  /** Fixed number of rounds, or null when `isGameOver` decides. */
  readonly rounds: number | null;
  readonly houseRules: readonly HouseRuleMeta[];
  /** Once per game, before round 1 (e.g. create zones and cards). */
  setup(ctx: StepContext): void;
  readonly steps: readonly StepDef[];
  /** Before each round's first step. */
  roundStart?(ctx: StepContext): void;
  /** After each round's last step. */
  roundEnd?(ctx: StepContext): void;
  /** Checked after each round when `rounds` is null (or to end early). */
  isGameOver?(ctx: ReadContext): boolean;
  /** Final places, best first; a place may hold tied players. */
  ranking(ctx: ReadContext): PlayerId[][];
  /** Public extras for every viewer (e.g. the round's contract). Must not leak hidden cards. */
  view?(ctx: ReadContext, viewer: PlayerId | "spectator"): JsonObject;
}

/** A variant that changes a game's pipeline (insert, replace or wrap steps). */
export interface GameExtension {
  readonly id: string;
  readonly game: GameId;
  readonly insert?: readonly StepDef[];
  readonly replace?: readonly StepDef[];
  readonly wrap?: readonly { readonly step: StepId; readonly wrap: (inner: StepDef) => StepDef }[];
}

export interface CompiledGame {
  readonly module: GameModule;
  /** Steps sorted by `order`, after extensions. */
  readonly pipeline: readonly StepDef[];
  readonly houseRules: Readonly<Record<string, HouseRuleMeta>>;
  readonly extensions: readonly string[];
}

export interface Registry {
  readonly games: Readonly<Record<GameId, CompiledGame>>;
}

const sameJson = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);

function compile(module: GameModule, extensions: readonly GameExtension[]): CompiledGame {
  const where = `game ${module.id}`;
  const { min, max } = module.players;
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min)
    throw new RangeError(`${where}: invalid player range ${min}–${max}`);
  if (module.rounds !== null && (!Number.isInteger(module.rounds) || module.rounds < 1))
    throw new RangeError(`${where}: rounds must be a positive integer or null`);

  const houseRules: Record<string, HouseRuleMeta> = {};
  for (const rule of module.houseRules) {
    if (Object.hasOwn(houseRules, rule.key))
      throw new RangeError(`${where}: duplicate house rule ${rule.key}`);
    if (rule.values.length === 0) throw new RangeError(`${where}: ${rule.key} has no values`);
    if (!rule.values.some((v) => sameJson(v, rule.default)))
      throw new RangeError(`${where}: the default of ${rule.key} is not an allowed value`);
    houseRules[rule.key] = rule;
  }

  let steps = [...module.steps];
  const applied: string[] = [];
  for (const ext of extensions) {
    applied.push(ext.id);
    for (const def of ext.replace ?? []) {
      const i = steps.findIndex((s) => s.id === def.id);
      if (i < 0) throw new RangeError(`${ext.id}: cannot replace unknown step ${def.id}`);
      steps[i] = def;
    }
    for (const w of ext.wrap ?? []) {
      const i = steps.findIndex((s) => s.id === w.step);
      if (i < 0) throw new RangeError(`${ext.id}: cannot wrap unknown step ${w.step}`);
      const inner = steps[i] as StepDef;
      const outer = w.wrap(inner);
      if (outer.id !== inner.id || outer.order !== inner.order)
        throw new RangeError(`${ext.id}: a wrapped step must keep its id and order`);
      steps[i] = outer;
    }
    steps = [...steps, ...(ext.insert ?? [])];
  }
  const ids = new Set<string>();
  const orders = new Set<number>();
  for (const s of steps) {
    if (ids.has(s.id)) throw new RangeError(`${where}: duplicate step ${s.id}`);
    if (orders.has(s.order)) throw new RangeError(`${where}: two steps share order ${s.order}`);
    ids.add(s.id);
    orders.add(s.order);
  }
  if (steps.length === 0) throw new RangeError(`${where}: no steps`);
  const pipeline = [...steps].sort((a, b) => a.order - b.order);
  return { module, pipeline, houseRules, extensions: applied };
}

/** Validate game modules (and extensions) once; the result is passed to every engine call. */
export function buildRegistry(
  modules: readonly GameModule[],
  extensions: readonly GameExtension[] = [],
): Registry {
  const games: Record<GameId, CompiledGame> = {};
  for (const m of modules) {
    if (Object.hasOwn(games, m.id)) throw new RangeError(`duplicate game ${m.id}`);
    games[m.id] = compile(
      m,
      extensions.filter((e) => e.game === m.id),
    );
  }
  for (const e of extensions) {
    if (!Object.hasOwn(games, e.game))
      throw new RangeError(`extension ${e.id} is for unknown game ${e.game}`);
  }
  return { games };
}

export function gameOf(registry: Registry, game: GameId): CompiledGame {
  if (!Object.hasOwn(registry.games, game)) throw new RangeError(`unknown game ${game}`);
  return registry.games[game] as CompiledGame;
}

/** Defaults filled in; throws on unknown keys or values that aren't allowed. */
export function resolveHouseRules(
  game: CompiledGame,
  overrides: Readonly<Record<string, Json>> = {},
): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [key, meta] of Object.entries(game.houseRules)) out[key] = meta.default;
  for (const [key, value] of Object.entries(overrides)) {
    const meta = game.houseRules[key];
    if (!meta || !Object.hasOwn(game.houseRules, key))
      throw new RangeError(`unknown house rule ${key}`);
    if (!meta.values.some((v) => sameJson(v, value)))
      throw new RangeError(`house rule ${key}: ${JSON.stringify(value)} is not allowed`);
    out[key] = value;
  }
  return out;
}
