import { describe, expect, it } from "vitest";
import { GAMES_ENGINE_API } from "./index";

describe("@cards/games", () => {
  it("is wired into the workspace", () => {
    expect(GAMES_ENGINE_API).toBe(0);
  });
});
