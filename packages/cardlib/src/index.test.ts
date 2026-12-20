import { describe, expect, it } from "vitest";
import { CARDLIB_ENGINE_API } from "./index";

describe("@cards/cardlib", () => {
  it("is wired into the workspace", () => {
    expect(CARDLIB_ENGINE_API).toBe(0);
  });
});
