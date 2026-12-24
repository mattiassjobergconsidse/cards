import { describe, expect, it } from "vitest";
import { parseArgs, USAGE } from "./args";

describe("pnpm sim arguments", () => {
  it("has defaults", () => {
    expect(parseArgs([])).toEqual({
      games: 1000,
      seed: "sim",
      game: "hollywood",
      check: true,
      fuzz: 0,
      houseRules: "default",
      bots: [],
      players: [],
      budget: false,
      workers: 1,
      offset: 0,
      json: false,
      help: false,
    });
  });

  it("reads every option", () => {
    const a = parseArgs([
      "--",
      "--games",
      "50",
      "--seed",
      "x",
      "--game",
      "hollywood",
      "--no-check",
      "--fuzz",
      "0.1",
      "--house-rules",
      "random",
      "--bots",
      "normal,easy",
      "--players",
      "4,6",
      "--workers",
      "2",
      "--offset",
      "10",
      "--json",
      "--budget",
      "-h",
    ]);
    expect(a).toEqual({
      games: 50,
      seed: "x",
      game: "hollywood",
      check: false,
      fuzz: 0.1,
      houseRules: "random",
      bots: ["normal", "easy"],
      players: [4, 6],
      budget: true,
      workers: 2,
      offset: 10,
      json: true,
      help: true,
    });
    expect(parseArgs(["--help"]).help).toBe(true);
  });

  it("refuses bad values with a readable message", () => {
    expect(() => parseArgs(["--games", "0"])).toThrow("--games must be a positive integer");
    expect(() => parseArgs(["--workers", "x"])).toThrow("--workers must be a positive integer");
    expect(() => parseArgs(["--games"])).toThrow("--games needs a value");
    expect(() => parseArgs(["--fuzz", "2"])).toThrow("--fuzz must be between 0 and 1");
    expect(() => parseArgs(["--house-rules", "odd"])).toThrow(
      '--house-rules is "default" or "random"',
    );
    expect(() => parseArgs(["--game", "chess"])).toThrow('no bots for game "chess"');
    expect(() => parseArgs(["--bots", "genius"])).toThrow('unknown bot "genius" for hollywood');
    expect(() => parseArgs(["--players", "4,x"])).toThrow("--players takes player counts");
    expect(() => parseArgs(["--offset", "-1"])).toThrow("--offset must be a whole number");
    expect(() => parseArgs(["--frobnicate"])).toThrow("unknown option --frobnicate");
  });

  it("documents every option", () => {
    for (const flag of [
      "--games",
      "--seed",
      "--game",
      "--no-check",
      "--fuzz",
      "--house-rules",
      "--bots",
      "--players",
      "--workers",
      "--budget",
      "--help",
    ])
      expect(USAGE).toContain(flag);
  });
});
