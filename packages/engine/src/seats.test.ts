import { describe, expect, it } from "vitest";
import {
  distanceAfter,
  leftOf,
  nearestAfter,
  nextActive,
  nextInDirection,
  rightOf,
  turnOrder,
} from "./seats";

const seats = ["a", "b", "c", "d"];

describe("seats", () => {
  it("left is the next seat clockwise, right the previous", () => {
    expect(leftOf(seats, "a")).toBe("b");
    expect(leftOf(seats, "d")).toBe("a");
    expect(rightOf(seats, "a")).toBe("d");
    expect(rightOf(seats, "c")).toBe("b");
  });

  it("turn order starts with the given player", () => {
    expect(turnOrder(seats, "c")).toEqual(["c", "d", "a", "b"]);
  });

  it("in a 2-player game both neighbours are the opponent", () => {
    expect(leftOf(["a", "b"], "a")).toBe("b");
    expect(rightOf(["a", "b"], "a")).toBe("b");
  });

  it("distanceAfter counts seats clockwise", () => {
    expect(distanceAfter(seats, "b", "c")).toBe(1);
    expect(distanceAfter(seats, "b", "a")).toBe(3);
    expect(distanceAfter(seats, "b", "b")).toBe(0);
  });

  it("nearestAfter picks the closest claimant after the player in turn (R-HW-BUY)", () => {
    expect(nearestAfter(seats, "b", ["a", "d"])).toBe("d");
    expect(nearestAfter(seats, "d", ["c", "b"])).toBe("b");
    expect(nearestAfter(seats, "a", ["a"])).toBeUndefined();
    expect(nearestAfter(seats, "a", [])).toBeUndefined();
  });

  it("nextActive skips players who are out", () => {
    const out = new Set(["b", "c"]);
    expect(nextActive(seats, "a", (p) => !out.has(p))).toBe("d");
    expect(nextActive(seats, "d", (p) => !out.has(p))).toBe("a");
    expect(nextActive(seats, "a", () => false)).toBeUndefined();
  });

  it("rejects unknown players", () => {
    expect(() => leftOf(seats, "z")).toThrow(RangeError);
    expect(() => turnOrder(seats, "z")).toThrow(RangeError);
  });
});

describe("seats: reversed direction", () => {
  it("turn order, distances and neighbours follow the direction of play", () => {
    expect(turnOrder(seats, "c", -1)).toEqual(["c", "b", "a", "d"]);
    expect(nextInDirection(seats, "a", -1)).toBe("d");
    expect(nextInDirection(seats, "a", 1)).toBe("b");
    expect(distanceAfter(seats, "b", "a", -1)).toBe(1);
    expect(distanceAfter(seats, "b", "c", -1)).toBe(3);
    expect(nearestAfter(seats, "b", ["c", "d"], -1)).toBe("d");
    expect(nextActive(seats, "a", (p) => p !== "d", -1)).toBe("c");
  });
});
