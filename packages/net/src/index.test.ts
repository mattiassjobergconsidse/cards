import { describe, expect, it } from "vitest";
import { NET_PROTOCOL_VERSION } from "./index";

describe("@cards/net", () => {
  it("is wired into the workspace", () => {
    expect(NET_PROTOCOL_VERSION).toBe(0);
  });
});
