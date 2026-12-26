import { createGame } from "@cards/engine";
import { describe, expect, it } from "vitest";
import {
  createRegistry,
  GAME_IDS,
  GAMES,
  HJARTER,
  HOLLYWOOD,
  hjarter,
  hollywood,
  SKITGUBBE,
  skitgubbe,
  TRETTIOETT,
  trettioett,
  VANDATTA,
  vandatta,
} from ".";

describe("@cards/games", () => {
  it("lists the playable games", () => {
    expect(GAME_IDS).toEqual([HOLLYWOOD, SKITGUBBE, VANDATTA, HJARTER, TRETTIOETT]);
    expect(GAMES).toEqual([hollywood, skitgubbe, vandatta, hjarter, trettioett]);
  });

  it("builds a registry that can start every game", () => {
    const registry = createRegistry();
    for (const game of GAMES) {
      const players = Array.from({ length: game.players.min }, (_, i) => ({
        id: `p${i}`,
        name: `P${i}`,
      }));
      expect(createGame({ game: game.id, players }, registry, "seed").status).toBe("playing");
    }
  });
});
