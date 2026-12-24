/**
 * The bot contract. A bot decides from its own player's view (`viewFor`), so
 * it can't use anything that player couldn't know: other hands, the stock's
 * order, the RNG. It returns one of the legal actions it was given.
 */
import {
  type Action,
  type ActionDescriptor,
  type PlayerId,
  type PlayerView,
  Rng,
  type RngState,
  seedRng,
} from "@cards/engine";

export interface BotInput {
  /** `viewFor(state, player, registry)`. */
  readonly view: PlayerView;
  readonly player: PlayerId;
  /** `legalActions(state, player, registry)`; never empty when a bot is asked. */
  readonly actions: readonly ActionDescriptor[];
}

export interface Bot {
  /** Short label for reports, e.g. "random" or "hollywood-normal". */
  readonly name: string;
  /** Pick one of the legal actions. Returns null only if `actions` is empty. */
  decide(input: BotInput): Action | null;
}

/** A bot's own seeded random source (separate from the game's RNG). */
export function botRng(seed: string): Rng {
  const holder: { rng: RngState } = { rng: seedRng(`bot:${seed}`) };
  return new Rng(holder);
}

/** A random item of a list (undefined for an empty list). */
export function pick<T>(rng: Rng, items: readonly T[]): T | undefined {
  return items.length === 0 ? undefined : items[rng.int(items.length)];
}
