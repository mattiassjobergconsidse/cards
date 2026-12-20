import { describe, expect, it } from "vitest";
import { ENGINE_API_VERSION } from "./index";

describe("@cards/engine", () => {
  it("is wired into the workspace", () => {
    expect(ENGINE_API_VERSION).toBe(0);
  });
});
