/** @cards/games: the game modules (PLAN.md §5.4). */
import { CARDLIB_ENGINE_API } from "@cards/cardlib";
import { buildRegistry, type GameModule, type Registry } from "@cards/engine";
import { hollywood } from "./hollywood";
import { skitgubbe } from "./skitgubbe";

export { HOLLYWOOD, hand as hollywoodHand, hollywood } from "./hollywood";
export {
  CONTRACTS as HOLLYWOOD_CONTRACTS,
  cardsNeeded as hollywoodCardsNeeded,
  ROUNDS as HOLLYWOOD_ROUNDS,
} from "./hollywood/data/contracts";
export {
  HOUSE_RULES as HOLLYWOOD_HOUSE_RULES,
  meldRules as hollywoodMeldRules,
} from "./hollywood/data/houseRules";
export { PENALTIES as HOLLYWOOD_PENALTIES } from "./hollywood/data/penalties";
export {
  down as skitgubbeDown,
  HAND_SIZE as SKITGUBBE_HAND_SIZE,
  hand as skitgubbeHand,
  SKITGUBBE,
  skitgubbe,
  up as skitgubbeUp,
  value as skitgubbeValue,
} from "./skitgubbe";
export { HOUSE_RULES as SKITGUBBE_HOUSE_RULES } from "./skitgubbe/data/houseRules";

/** All playable game modules. */
export const GAMES: readonly GameModule[] = [hollywood, skitgubbe];

/** IDs of the playable game modules. */
export const GAME_IDS: readonly string[] = GAMES.map((g) => g.id);

/** The registry the app and the bots use. */
export const createRegistry = (): Registry => buildRegistry(GAMES);

export const GAMES_ENGINE_API = CARDLIB_ENGINE_API;
