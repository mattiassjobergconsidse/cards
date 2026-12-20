/** @cards/bots: Computer players, simulation and invariants (PLAN.md Phase 5). */
import { GAME_IDS } from "@cards/games";

/** Games that have bots; Phase 5 adds Hollywood. Every entry must be a known game. */
export const BOT_GAMES: readonly string[] = [];

/** The games the bots package knows about (wiring check for the workspace). */
export const KNOWN_GAMES: readonly string[] = GAME_IDS;
