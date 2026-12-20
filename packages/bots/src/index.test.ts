import { describe, expect, it } from "vitest";
import { BOT_GAMES } from "./index";

describe("@cards/bots", () => {
  it("is wired into the workspace", () => {
    expect(BOT_GAMES).toEqual([]);
  });
});
