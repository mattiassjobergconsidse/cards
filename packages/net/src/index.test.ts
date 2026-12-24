import { describe, expect, it } from "vitest";
import { HostRuntime, LoopbackNetwork, NET_PROTOCOL_VERSION } from "./index";

describe("@cards/net", () => {
  it("speaks protocol version 1 and exports the runtimes", () => {
    expect(NET_PROTOCOL_VERSION).toBe(1);
    expect(typeof HostRuntime).toBe("function");
    expect(typeof LoopbackNetwork).toBe("function");
  });
});
