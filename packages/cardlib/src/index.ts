/**
 * @cards/cardlib: pure helpers shared by card games (PLAN.md §5.5): the
 * standard deck, value tables, rummy melds and contracts, trick and shedding
 * helpers. Game rules stay in the game modules.
 */
import { ENGINE_API_VERSION } from "@cards/engine";

/** The engine API this library is written against. */
export const CARDLIB_ENGINE_API = ENGINE_API_VERSION;

export * from "./cards";
export * from "./contract";
export * from "./melds";
export * from "./shedding";
export * from "./tricks";
export * from "./values";
