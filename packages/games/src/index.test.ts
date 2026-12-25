import { createGame } from "@cards/engine";
import { describe, expect, it } from "vitest";
import { createRegistry, GAME_IDS, GAMES, HOLLYWOOD, hollywood, SKITGUBBE, skitgubbe } from ".";

describe("@cards/games", () => {
  it("lists the playable games", () => {
    expect(GAME_IDS).toEqual([HOLLYWOOD, SKITGUBBE]);
    expect(GAMES).toEqual([hollywood, skitgubbe]);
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
