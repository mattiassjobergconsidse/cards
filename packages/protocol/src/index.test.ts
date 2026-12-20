import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION } from "./index";

describe("@cards/protocol", () => {
  it("is wired into the workspace", () => {
    expect(PROTOCOL_VERSION).toBe(0);
  });
});
