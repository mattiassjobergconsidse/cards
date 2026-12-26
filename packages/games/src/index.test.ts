import { createGame } from "@cards/engine";
import { describe, expect, it } from "vitest";
import {
  BYGGKASINO,
  byggkasino,
  createRegistry,
  GAME_IDS,
  GAMES,
  HJARTER,
  HOLLYWOOD,
  hjarter,
  hollywood,
  PLUMP,
  plump,
  SKITGUBBE,
  skitgubbe,
  TRETTIOETT,
  trettioett,
  VANDATTA,
  vandatta,
} from ".";

describe("@cards/games", () => {
  it("lists the playable games", () => {
    expect(GAME_IDS).toEqual([
      HOLLYWOOD,
      SKITGUBBE,
      VANDATTA,
      HJARTER,
      TRETTIOETT,
      PLUMP,
      BYGGKASINO,
    ]);
    expect(GAMES).toEqual([hollywood, skitgubbe, vandatta, hjarter, trettioett, plump, byggkasino]);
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
