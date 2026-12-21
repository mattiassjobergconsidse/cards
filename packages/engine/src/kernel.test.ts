import { describe, expect, it } from "vitest";
import { down, hand } from "./__tests__/miniCards";
import { newGame, registry } from "./__tests__/play";
import { Kernel, readContext, seenAt } from "./kernel";
import { gameOf } from "./registry";
import type { GameEvent, GameState } from "./types";

/** A writable kernel over a mutable copy of a fresh 3-player game (at the "bid" step). */
function kernel(): { k: Kernel; s: GameState; events: GameEvent[] } {
  const s = JSON.parse(JSON.stringify(newGame(3, "kernel"))) as GameState;
  const events: GameEvent[] = [];
  return { k: new Kernel(s, gameOf(registry, "mini"), events), s, events };
}

describe("kernel: reading", () => {
  it("reads players, zones, cards, data and settings", () => {
    const { k } = kernel();
    expect(k.round).toBe(1);
    expect(k.dealer).toBe("p1");
    expect(k.turn).toBeNull();
    expect(k.reaction).toBeNull();
    expect(k.houseRule("handSize")).toBe(3);
    expect(k.setting("jokers")).toBeUndefined();
    expect(k.activePlayers()).toEqual(["p1", "p2", "p3"]);
    expect(k.turnOrder()).toEqual(["p2", "p3", "p1"]);
    expect(k.turnOrder("p3")).toEqual(["p3", "p1", "p2"]);
    expect(k.leftOf("p3")).toBe("p1");
    expect(k.nextActive("p1")).toBe("p2");
    expect(k.nearestAfter("p1", ["p3", "p2"])).toBe("p2");
    const top = k.top("discard") as string;
    expect(k.whereIs(top)).toBe("discard");
    expect(k.face(top)).toHaveProperty("r");
    expect(k.top("burned")).toBeUndefined();
    expect(k.hasZone("nope")).toBe(false);
    expect(k.stepData("x")).toBeUndefined();
    expect(k.gameData("x")).toBeUndefined();
    expect(k.playerData("p1", "x")).toBeUndefined();
  });

  it("throws on unknown things (programming mistakes)", () => {
    const { k } = kernel();
    expect(() => k.houseRule("nope")).toThrow(/house rule/);
    expect(() => k.player("zz")).toThrow(/player/);
    expect(() => k.zone("zz")).toThrow(/zone/);
    expect(() => k.face("zz")).toThrow(/card/);
    expect(() => k.whereIs("zz")).toThrow(/card/);
  });

  it("a read context refuses to write", () => {
    const ctx = readContext(newGame(2), gameOf(registry, "mini")) as Kernel;
    expect(() => ctx.setGameData("x", 1)).toThrow(/read-only/);
    expect(() => ctx.emit({ type: "x" })).toThrow(/read-only/);
  });
});

describe("kernel: zones and cards", () => {
  it("creates and removes zones, with checks", () => {
    const { k, events } = kernel();
    k.createZone("meld:1", { visibility: "public", data: { kind: "set" } });
    expect(k.zone("meld:1").data).toEqual({ kind: "set" });
    expect(() => k.createZone("meld:1", { visibility: "public" })).toThrow(/exists/);
    expect(() => k.createZone("x", { visibility: "owner" })).toThrow(/owner/);
    expect(() => k.createZone("x", { visibility: "public", owner: "zz" })).toThrow(/player/);
    k.removeZone("meld:1");
    expect(k.hasZone("meld:1")).toBe(false);
    expect(() => k.removeZone("stock")).toThrow(/not empty/);
    expect(events.map((e) => e.type)).toEqual(["zoneCreated", "zoneRemoved"]);
  });

  it("moves cards to the top or bottom, keeping `where` in step", () => {
    const { k, s } = kernel();
    const [a, b] = k.cards("stock") as string[];
    k.moveCards([a as string], "pile");
    k.moveCards([b as string], "pile", "bottom");
    expect(k.cards("pile")).toEqual([b, a]);
    expect(s.where[a as string]).toBe("pile");
    expect(() => k.moveCards([a as string, a as string], "stock")).toThrow(/duplicate/);
    expect(() => k.moveTop("pile", "stock", 3)).toThrow(/asked for 3/);
    expect(k.moveTop("pile", "stock", 0)).toEqual([]);
    expect(k.moveAll("burned", "stock")).toEqual([]);
    expect(() => k.deal("pile", [hand("p1"), hand("p2")], 2)).toThrow(/not enough/);
  });

  it("records who could see each moved card", () => {
    const { k, events } = kernel();
    const card = k.cards(hand("p1"))[0] as string;
    k.moveCards([card], "pile");
    k.moveCards([card], down("p1"));
    const [toPile, toDown] = events.filter((e) => e.type === "cardsMoved");
    expect(toPile?.["seenBy"]).toBe("all");
    expect(toDown?.["seenBy"]).toBe("all"); // it was public before it went face down
    const fromStock = k.top("stock") as string;
    k.moveCards([fromStock], hand("p2"));
    expect(events.at(-1)?.["seenBy"]).toEqual(["p2"]);
    k.moveCards([fromStock], "burned");
    expect(events.at(-1)?.["seenBy"]).toEqual(["p2"]);
  });

  it("seenAt follows each visibility", () => {
    const z = (
      visibility: "public" | "top" | "owner" | "hidden" | "blind" | "secret",
      owner: string | null = "p1",
    ) => ({
      id: "z",
      owner,
      visibility,
      cards: ["a", "b"],
      data: {},
    });
    expect(seenAt(z("public"), 0, ["p1", "p2"])).toBe("all");
    expect(seenAt(z("top"), 0, ["p1", "p2"])).toEqual([]);
    expect(seenAt(z("top"), 1, ["p1", "p2"])).toBe("all");
    expect(seenAt(z("owner"), 0, ["p1", "p2"])).toEqual(["p1"]);
    expect(seenAt(z("owner", null), 0, ["p1", "p2"])).toEqual([]);
    for (const v of ["hidden", "blind", "secret"] as const)
      expect(seenAt(z(v), 1, ["p1", "p2"])).toEqual([]);
  });

  it("turning a zone face up reveals its cards", () => {
    const { k, events } = kernel();
    k.setVisibility(down("p1"), "public");
    const reveal = events.find((e) => e.type === "cardsRevealed");
    expect(reveal).toMatchObject({ zone: down("p1"), seenBy: "all" });
    expect(() => k.setVisibility("stock", "owner")).toThrow(/owner/);
    k.setVisibility("stock", "secret");
    expect(events.filter((e) => e.type === "cardsRevealed")).toHaveLength(1);
  });

  it("sets public zone data", () => {
    const { k, events } = kernel();
    k.setZoneData("pile", "burns", 2);
    expect(k.zone("pile").data["burns"]).toBe(2);
    expect(events.at(-1)).toEqual({ type: "zoneData", zone: "pile", key: "burns", value: 2 });
  });
});

describe("kernel: players, turns and step flow", () => {
  it("passes turns, scores, finishes players and records rounds", () => {
    const { k, s } = kernel();
    expect(() => k.endTurn()).toThrow(/nobody/);
    k.setTurn("p3");
    expect(k.endTurn()).toBe("p1");
    k.finishPlayer("p2");
    expect(k.endTurn()).toBe("p3");
    expect(() => k.finishPlayer("p2")).toThrow(/already/);
    expect(k.finishPlayer("p3")).toBe(2);
    expect(k.endTurn()).toBe("p1");
    k.finishPlayer("p1");
    expect(k.endTurn()).toBeNull();
    expect(() => k.setTurn("zz")).toThrow(/player/);
    k.addScore("p1", 5);
    expect(s.players["p1"]?.score).toBe(5);
    expect(() => k.addScore("p1", Number.NaN)).toThrow(/finite/);
    k.recordRound({ p1: 5, p2: 0 });
    expect(s.results).toEqual([{ round: 1, points: { p1: 5, p2: 0 } }]);
    expect(() => k.recordRound({ zz: 1 })).toThrow(/player/);
  });

  it("checks step-flow calls", () => {
    const { k, s } = kernel();
    expect(() => k.done("zz")).toThrow(/not in the current step/);
    expect(() => k.openReaction({ topic: "t", from: "p1", invited: [], options: ["a"] })).toThrow(
      /nobody/,
    );
    expect(() => k.openReaction({ topic: "t", from: "p1", invited: ["p2"], options: [] })).toThrow(
      /options/,
    );
    k.openReaction({ topic: "t", from: "p1", invited: ["p2"], options: ["a"] });
    expect(() =>
      k.openReaction({ topic: "t", from: "p1", invited: ["p2"], options: ["a"] }),
    ).toThrow(/already/);
    expect(() => k.prompt("p1", { kind: "chooseOne", options: [] }, "t")).toThrow(/options/);
    expect(() =>
      k.prompt("p1", { kind: "chooseCards", cards: ["a"], min: 0, max: 2 }, "t"),
    ).toThrow(/bounds/);
    expect(() => k.prompt("p1", { kind: "chooseNumber", min: 2, max: 1 }, "t")).toThrow(/bounds/);
    expect(() => k.prompt("p1", { kind: "chooseZone", zones: [] }, "t")).toThrow(/zones/);
    k.setStepData("x", 1);
    k.setGameData("y", 2);
    k.setPlayerData("p1", "z", 3);
    expect([k.stepData("x"), k.gameData("y"), k.playerData("p1", "z")]).toEqual([1, 2, 3]);
    k.completeStep();
    expect(s.step?.complete).toBe(true);
    s.step = null;
    expect(() => k.completeStep()).toThrow(/no step/);
    expect(() => k.setStepData("x", 1)).toThrow(/no step/);
    s.reaction = null;
    expect(() =>
      k.openReaction({ topic: "t", from: "p1", invited: ["p2"], options: ["a"] }),
    ).toThrow(/no step/);
    expect(() => k.prompt("p1", { kind: "confirm" }, "t")).toThrow(/no step/);
  });
});

describe("kernel: Phase 2b additions", () => {
  it("`others` zones are seen by everyone but the owner, spectators included", () => {
    const z = { id: "f", owner: "p1", visibility: "others" as const, cards: ["a"], data: {} };
    expect(seenAt(z, 0, ["p1", "p2", "p3"])).toEqual(["p2", "p3", "spectator"]);
    const { k } = kernel();
    expect(() => k.createZone("x", { visibility: "others" })).toThrow(/owner/);
    expect(() => k.setVisibility("stock", "others")).toThrow(/owner/);
  });

  it("reversing the direction changes turn order, next player and nearest claimant", () => {
    const { k, events } = kernel();
    expect(k.direction).toBe(1);
    expect(k.reverseDirection()).toBe(-1);
    expect(events.at(-1)).toEqual({ type: "directionChanged", direction: -1 });
    expect(k.turnOrder()).toEqual(["p3", "p2", "p1"]); // starts at the dealer's right
    expect(k.nextActive("p1")).toBe("p3");
    expect(k.nearestAfter("p1", ["p2", "p3"])).toBe("p3");
    k.setTurn("p1");
    expect(k.endTurn()).toBe("p3");
    expect(k.leftOf("p1")).toBe("p2"); // geometry doesn't change
    k.setDirection(1);
    expect(k.turnOrder()).toEqual(["p2", "p3", "p1"]);
    expect(() => k.setDirection(2 as never)).toThrow(/direction/);
  });

  it("eliminated players get places from the bottom and leave play for good", () => {
    const { k, s } = kernel();
    expect(k.eliminatePlayer("p2")).toBe(3);
    expect(k.eliminatePlayer("p3")).toBe(2);
    expect(() => k.eliminatePlayer("p2")).toThrow(/already/);
    expect(() => k.finishPlayer("p2")).toThrow(/out of the game/);
    expect(k.activePlayers()).toEqual(["p1"]);
    expect(k.nextActive("p1")).toBeUndefined();
    k.resetFinished();
    expect(s.players["p2"]?.eliminated).toBe(3); // resetting finishes keeps eliminations
  });

  it("resetFinished clears finishing places", () => {
    const { k, s, events } = kernel();
    k.finishPlayer("p1");
    expect(k.activePlayers()).toEqual(["p2", "p3"]);
    k.resetFinished();
    expect(s.players["p1"]?.finished).toBeNull();
    expect(events.at(-1)).toEqual({ type: "finishesReset" });
  });
});
