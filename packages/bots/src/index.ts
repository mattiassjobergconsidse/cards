/**
 * @cards/bots: computer players (seat fillers, tests), the simulation
 * runner, invariant checks, fuzzing and golden replays (PLAN.md Phase 5).
 */
import { GAME_IDS } from "@cards/games";
import { BOT_KINDS } from "./sim";

/** Games that have bots. Every entry is a known game. */
export const BOT_GAMES: readonly string[] = Object.keys(BOT_KINDS);

/** The games the bots package knows about. */
export const KNOWN_GAMES: readonly string[] = GAME_IDS;

export { findStep, isMove, randomAction, randomAnswer, stepAction } from "./answers";
export { type ByggkasinoLevel, createByggkasinoBot } from "./byggkasino";
export { junkAction } from "./fuzz";
export {
  canonicalJson,
  checkGolden,
  fingerprint,
  type GoldenGame,
  type GoldenSummary,
  goldenConfigs,
  recordGolden,
} from "./golden";
export { createHjarterBot, type HjarterLevel } from "./hjarter";
export { createHollywoodBot, type HollywoodLevel } from "./hollywood";
export {
  checkTransition,
  GAME_INVARIANTS,
  type GameInvariant,
  jsonProblem,
  leaks,
} from "./invariants";
export { createPlumpBot, estimate as plumpEstimate, type PlumpLevel } from "./plump";
export { createRandomBot } from "./random";
export { BUDGET, formatReport, overBudget, percentile } from "./report";
export {
  BOT_KINDS,
  type BotStats,
  type ConfigOptions,
  createBot,
  type GameRun,
  gameConfig,
  mergeReports,
  type RunOptions,
  randomHouseRules,
  runGame,
  runSimulation,
  type SimGameConfig,
  type SimOptions,
  type SimReport,
  simRegistry,
  type Violation,
} from "./sim";
export { createSkitgubbeBot, type SkitgubbeLevel } from "./skitgubbe";
export { createTrettioettBot, type TrettioettLevel } from "./trettioett";
export { type Bot, type BotInput, botRng, pick } from "./types";
export { createVandattaBot, type VandattaLevel } from "./vandatta";
