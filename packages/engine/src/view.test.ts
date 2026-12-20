import { describe, expect, it } from "vitest";
import { down, hand } from "./__tests__/miniCards";
import { act, newGame, registry } from "./__tests__/play";
import type { GameState } from "./types";
import { eventsFor, viewFor } from "./view";

/** Every card ID that appears anywhere in a JSON value. */
function idsIn(value: unknown, state: GameState): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string" && Object.hasOwn(state.cards, v)) out.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(value);
  return out;
}

describe("viewFor", () => {
  const s = newGame(3, "view");

  it("shows your own hand, only counts of others' hands", () => {
    const v = viewFor(s, "p1", registry);
    expect(v.zones[hand("p1")]?.cards.every((c) => c !== null)).toBe(true);
    expect(v.zones[hand("p2")]?.cards).toEqual([null, null, null]);
    expect(v.zones[hand("p2")]?.count).toBe(3);
  });

  it("blind cards are hidden even from their owner", () => {
    const v = viewFor(s, "p1", registry);
    expect(v.zones[down("p1")]?.cards).toEqual([null]);
  });

  it("the stock is hidden, the discard shows only its top, secret zones show nothing", () => {
    const v = viewFor(s, "p1", registry);
    expect(v.zones["stock"]?.cards.every((c) => c === null)).toBe(true);
    expect(v.zones["stock"]?.count).toBe(11);
    expect(v.zones["discard"]?.cards).toHaveLength(1);
    expect(v.zones["discard"]?.cards[0]).not.toBeNull();
    expect(v.zones["burned"]).toMatchObject({ count: null, cards: [] });
  });

  it("never contains the ID of a card the viewer can't see", () => {
    for (const viewer of ["p1", "p2", "p3", "spectator"] as const) {
      const v = viewFor(s, viewer, registry);
      const visible = new Set(
        Object.values(v.zones).flatMap((z) => z.cards.flatMap((c) => (c ? [c.id] : []))),
      );
      for (const id of idsIn(v, s)) expect(visible.has(id)).toBe(true);
      // Exactly: own hand (3, spectators none) + the discard's top card.
      expect(visible.size).toBe(viewer === "spectator" ? 1 : 4);
    }
  });

  it("shows who committed but not what", () => {
    const t = act(s, { type: "commit", player: "p2", payload: 1 }).state;
    const v = viewFor(t, "p1", registry);
    expect(v.step?.committed).toEqual({ p2: true, p3: false, p1: false });
    expect(JSON.stringify(v.step)).not.toMatch(/"commit"/);
  });

  it("prompts are private; spectators get none", () => {
    const v = viewFor(s, "spectator", registry);
    expect(v.prompts).toEqual([]);
    expect(v.players["p1"]?.deciding).toBe(false);
    expect(() => viewFor(s, "zz", registry)).toThrow(RangeError);
  });

  it("includes the game's public extras", () => {
    expect(viewFor(s, "p1", registry).extras).toEqual({ phase: null });
  });
});

describe("eventsFor", () => {
  it("drawing from the stock shows the card only to the drawer", () => {
    let s = newGame(2, "ev");
    for (const p of ["p1", "p2"]) s = act(s, { type: "commit", player: p, payload: 0 }).state;
    s = act(s, { type: "step", player: "p2", name: "announce", payload: null }).state;
    s = act(s, { type: "step", player: "p1", name: "announce", payload: null }).state;
    s = act(s, { type: "step", player: "p1", name: "ready", payload: null }).state;
    s = act(s, { type: "step", player: "p2", name: "ready", payload: null }).state;
    s = act(s, { type: "step", player: "p2", name: "drawStock", payload: null }).state;
    const r = act(s, {
      type: "react",
      player: "p1",
      reaction: s.reaction?.id as string,
      answer: "claim",
    });
    const moves = (viewer: "p1" | "p2" | "spectator") =>
      eventsFor(r.events, viewer).filter((e) => e.type === "cardsMoved");
    // p2 draws from the stock: p2 sees it, p1 and spectators only a count.
    const draw = (viewer: "p1" | "p2" | "spectator") =>
      moves(viewer).find((e) => e["from"] === "stock" && e["to"] === hand("p2"));
    expect(draw("p2")?.["cards"]).toHaveLength(1);
    expect(draw("p1")).toEqual({ type: "cardsMoved", from: "stock", to: hand("p2"), count: 1 });
    expect(draw("spectator")?.["faces"]).toBeUndefined();
    // p1's claim of the face-up discard is public.
    const claim = (viewer: "p1" | "p2" | "spectator") =>
      moves(viewer).find((e) => e["from"] === "discard");
    expect(claim("p2")?.["faces"]).toHaveLength(1);
    expect(claim("spectator")?.["faces"]).toHaveLength(1);
    // p1's penalty card is private to p1.
    const penalty = (viewer: "p1" | "p2") =>
      moves(viewer).find((e) => e["from"] === "stock" && e["to"] === hand("p1"));
    expect(penalty("p1")?.["faces"]).toHaveLength(1);
    expect(penalty("p2")?.["faces"]).toBeUndefined();
    // No event keeps its seenBy field.
    expect(JSON.stringify(eventsFor(r.events, "p1"))).not.toMatch(/seenBy/);
  });

  it("events with `only` go to those players, never to spectators", () => {
    const events = [{ type: "promptRaised", player: "p1", only: ["p1"] }];
    expect(eventsFor(events, "p1")).toHaveLength(1);
    expect(eventsFor(events, "p2")).toHaveLength(0);
    expect(eventsFor(events, "spectator")).toHaveLength(0);
  });
});
