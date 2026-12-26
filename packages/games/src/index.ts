/** @cards/games: the game modules (PLAN.md §5.4). */
import { CARDLIB_ENGINE_API } from "@cards/cardlib";
import { buildRegistry, type GameModule, type Registry } from "@cards/engine";
import { byggkasino } from "./byggkasino";
import { hjarter } from "./hjarter";
import { hollywood } from "./hollywood";
import { plump } from "./plump";
import { skitgubbe } from "./skitgubbe";
import { trettioett } from "./trettioett";
import { vandatta } from "./vandatta";

export {
  type BuildMove as ByggkasinoBuild,
  BYGGKASINO,
  byggkasino,
  hand as byggkasinoHand,
  handValues as byggkasinoHandValues,
  pile as byggkasinoPile,
  type TakeMove as ByggkasinoTake,
  tableValue as byggkasinoTableValue,
} from "./byggkasino";
export { HOUSE_RULES as BYGGKASINO_HOUSE_RULES } from "./byggkasino/data/houseRules";
export {
  HJARTER,
  hand as hjarterHand,
  hjarter,
  LIMIT as HJARTER_LIMIT,
  PASS_COUNT as HJARTER_PASS_COUNT,
  pointsOf as hjarterPoints,
} from "./hjarter";
export { HOUSE_RULES as HJARTER_HOUSE_RULES } from "./hjarter/data/houseRules";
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
  BONUS as PLUMP_BONUS,
  bidOptions as plumpBidOptions,
  dealSizes as plumpDealSizes,
  hand as plumpHand,
  PLUMP,
  plump,
  scoreFor as plumpScore,
} from "./plump";
export { HOUSE_RULES as PLUMP_HOUSE_RULES } from "./plump/data/houseRules";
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
export {
  BEST as TRETTIOETT_BEST,
  bestThree as trettioettBestThree,
  cardValue as trettioettCardValue,
  HAND_SIZE as TRETTIOETT_HAND_SIZE,
  hand as trettioettHand,
  handValue as trettioettHandValue,
  TRETTIOETT,
  trettioett,
  tripleValue as trettioettTripleValue,
} from "./trettioett";
export { HOUSE_RULES as TRETTIOETT_HOUSE_RULES } from "./trettioett/data/houseRules";
export {
  following as vandattaFollowing,
  HAND_SIZE as VANDATTA_HAND_SIZE,
  hand as vandattaHand,
  LIMIT as VANDATTA_LIMIT,
  MAX_DRAWS as VANDATTA_MAX_DRAWS,
  type PlayPayload as VandattaPlay,
  points as vandattaPoints,
  VANDATTA,
  vandatta,
} from "./vandatta";
export { HOUSE_RULES as VANDATTA_HOUSE_RULES } from "./vandatta/data/houseRules";

/** All playable game modules. */
export const GAMES: readonly GameModule[] = [
  hollywood,
  skitgubbe,
  vandatta,
  hjarter,
  trettioett,
  plump,
  byggkasino,
];

/** IDs of the playable game modules. */
export const GAME_IDS: readonly string[] = GAMES.map((g) => g.id);

/** The registry the app and the bots use. */
export const createRegistry = (): Registry => buildRegistry(GAMES);

export const GAMES_ENGINE_API = CARDLIB_ENGINE_API;
