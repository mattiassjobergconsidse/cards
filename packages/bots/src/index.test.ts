import { describe, expect, it } from "vitest";
import * as bots from "./index";

describe("@cards/bots", () => {
  it("exports the bot, simulation and golden APIs", () => {
    expect(bots.BOT_GAMES).toEqual([
      "hollywood",
      "skitgubbe",
      "vandatta",
      "hjarter",
      "trettioett",
      "plump",
      "byggkasino",
    ]);
    expect(bots.KNOWN_GAMES).toContain("hollywood");
    for (const fn of [
      bots.createBot,
      bots.runGame,
      bots.runSimulation,
      bots.checkGolden,
      bots.recordGolden,
    ])
      expect(typeof fn).toBe("function");
  });
});
