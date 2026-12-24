/**
 * RandomBot: any game, any legal move, uniformly at random (free-form actions
 * through their hint), now and then sorting its hand. Odd but legal play for
 * coverage; it knows nothing about any game.
 */
import { isMove, randomAction } from "./answers";
import { type Bot, botRng, pick } from "./types";

/** One move in this many is a hand sort when the bot could also sort. */
const ARRANGE_EVERY = 20;

export function createRandomBot(seed: string): Bot {
  const rng = botRng(seed);
  return {
    name: "random",
    decide({ view, player, actions }) {
      const moves = actions.filter(isMove);
      const arrange = actions.find((d) => d.type === "arrange");
      const d =
        arrange && (moves.length === 0 || rng.int(ARRANGE_EVERY) === 0)
          ? arrange
          : pick(rng, moves);
      return d ? randomAction(rng, player, d, view) : null;
    },
  };
}
