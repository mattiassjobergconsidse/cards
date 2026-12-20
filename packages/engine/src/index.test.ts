import { describe, expect, it } from "vitest";
import * as engine from "./index";

describe("@cards/engine public API", () => {
  it("exports the engine entry points", () => {
    expect(engine.ENGINE_API_VERSION).toBe(1);
    for (const fn of [
      "buildRegistry",
      "createGame",
      "applyAction",
      "legalActions",
      "viewFor",
      "eventsFor",
      "replay",
      "cardProblems",
    ] as const) {
      expect(typeof engine[fn]).toBe("function");
    }
    expect(engine.HOST).toBe("@host");
  });
});
