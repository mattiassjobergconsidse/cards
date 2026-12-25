/** Only the test transport may pretend to be another build. */
import { describe, expect, it } from "vitest";
import { BUILD_ID } from "../build";
import { clientBuild, standInAfterMs } from "./session";

describe("clientBuild", () => {
  it("uses &build=… only with net=tabs", () => {
    expect(clientBuild("tabs", "#/join?r=A&k=B&net=tabs&build=old")).toBe("old");
    expect(clientBuild("tabs", "#/join?r=A&k=B&net=tabs")).toBe(BUILD_ID);
    expect(clientBuild("p2p", "#/join?r=A&k=B&build=old")).toBe(BUILD_ID);
    expect(clientBuild("tabs", "")).toBe(BUILD_ID);
  });
});

describe("standInAfterMs", () => {
  it("only the test transport may shorten the stand-in limit", () => {
    expect(standInAfterMs("tabs", "#/host?net=tabs&standIn=4000")).toBe(4000);
    expect(standInAfterMs("tabs", "#/host?net=tabs")).toBeUndefined();
    expect(standInAfterMs("tabs", "#/host?net=tabs&standIn=-1")).toBeUndefined();
    expect(standInAfterMs("p2p", "#/host?standIn=4000")).toBeUndefined();
  });
});
