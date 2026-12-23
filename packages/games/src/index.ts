/** @cards/games: the game modules (PLAN.md §5.4). */
import { CARDLIB_ENGINE_API } from "@cards/cardlib";
import { buildRegistry, type GameModule, type Registry } from "@cards/engine";
import { hollywood } from "./hollywood";

export { HOLLYWOOD, hollywood } from "./hollywood";

/** All playable game modules. */
export const GAMES: readonly GameModule[] = [hollywood];

/** IDs of the playable game modules. */
export const GAME_IDS: readonly string[] = GAMES.map((g) => g.id);

/** The registry the app and the bots use. */
export const createRegistry = (): Registry => buildRegistry(GAMES);

export const GAMES_ENGINE_API = CARDLIB_ENGINE_API;
