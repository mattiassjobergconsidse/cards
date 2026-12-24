/**
 * The games this build offers, for the game picker and the lobby (PLAN.md
 * Phase 7). Names, one-line descriptions and house-rule texts live in the
 * dictionaries (`game.<id>.*`, `hr.<id>.<rule>.*`); the rules themselves come
 * from each game module's metadata, so a new game needs no lobby code.
 */
import type { CompiledGame, HouseRuleMeta } from "@cards/engine";
import { createRegistry, GAME_IDS } from "@cards/games";

/** Every game this build can play, compiled once. */
export const REGISTRY = createRegistry();

export const GAMES: readonly string[] = GAME_IDS;

export function compiled(game: string): CompiledGame | null {
  return Object.hasOwn(REGISTRY.games, game) ? (REGISTRY.games[game] ?? null) : null;
}

export function playerRange(game: string): { min: number; max: number } {
  return compiled(game)?.module.players ?? { min: 0, max: 0 };
}

/** The game's house rules in the module's order. */
export function houseRulesOf(game: string): readonly HouseRuleMeta[] {
  return compiled(game)?.module.houseRules ?? [];
}

/**
 * Rules shown among the main settings instead of in the house-rules list
 * (Hollywood: how many jokers). They are still house rules on the wire.
 */
export const FEATURED_RULES: Readonly<Record<string, readonly string[]>> = {
  hollywood: ["jokers"],
};

export function featuredRules(game: string): readonly HouseRuleMeta[] {
  const keys = FEATURED_RULES[game] ?? [];
  return houseRulesOf(game).filter((r) => keys.includes(r.key));
}

/** The house rules for the house-rules panel (all but the featured ones). */
export function listedRules(game: string): readonly HouseRuleMeta[] {
  const keys = FEATURED_RULES[game] ?? [];
  return houseRulesOf(game).filter((r) => !keys.includes(r.key));
}
