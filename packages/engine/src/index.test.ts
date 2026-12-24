import { describe, expect, it } from "vitest";
import * as engine from "./index";

describe("@cards/engine public API", () => {
  it("exports the engine entry points", () => {
    expect(engine.ENGINE_API_VERSION).toBe(1);
    for (const fn of [
      engine.buildRegistry,
      engine.createGame,
      engine.applyAction,
      engine.legalActions,
      engine.viewFor,
      engine.eventsFor,
      engine.replay,
      engine.cardProblems,
    ]) {
      expect(typeof fn).toBe("function");
    }
    expect(engine.HOST).toBe("@host");
  });
});
