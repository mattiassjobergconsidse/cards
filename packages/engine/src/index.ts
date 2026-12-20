/**
 * @cards/engine: a pure, deterministic, game-agnostic card-game engine
 * (PLAN.md §5). Game rules live in game modules (`@cards/games`).
 */
export type { ReactionOptions, ReadContext, StepContext, ZoneOptions } from "./contexts";
export {
  type ActionResult,
  applyAction,
  cardProblems,
  createGame,
  createGameWithEvents,
  ENGINE_API_VERSION,
  isJsonValue,
  legalActions,
  replay,
} from "./engine";
export { readContext, seenAt } from "./kernel";
export { validateAnswer } from "./prompts";
export {
  buildRegistry,
  type CompiledGame,
  type GameExtension,
  type GameModule,
  gameOf,
  type HouseRuleMeta,
  type Registry,
  resolveHouseRules,
  type StepDef,
} from "./registry";
export { nextUint32, Rng, seedRng } from "./rng";
export { distanceAfter, leftOf, nearestAfter, nextActive, rightOf, turnOrder } from "./seats";
export * from "./types";
export {
  type CardView,
  eventsFor,
  type PlayerView,
  type PublicPlayerView,
  type ReactionView,
  type StepView,
  type Viewer,
  viewFor,
  type ZoneView,
} from "./view";
