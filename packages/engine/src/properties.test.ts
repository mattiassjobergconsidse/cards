/**
 * Property tests (PLAN.md §5.7): random legal miniCards games, with every
 * invariant checked after every move. Seeds come from fast-check, so a failure
 * prints a reproducible seed.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MINI_FACES } from "./__tests__/miniCards";
import { allMoves, newGame, playRandom, registry, setup } from "./__tests__/play";
import { applyAction, cardProblems, replay } from "./engine";
import { seenAt } from "./kernel";
import type { GameState, PlayerId } from "./types";
import { eventsFor, viewFor } from "./view";

/** Card IDs the viewer may see in this state. */
function visibleTo(state: GameState, viewer: PlayerId | "spectator"): Set<string> {
  const out = new Set<string>();
  for (const z of Object.values(state.zones)) {
    z.cards.forEach((c, i) => {
      const seen = seenAt(z, i, state.seatOrder);
      if (seen === "all" || seen.includes(viewer)) out.add(c);
    });
  }
  return out;
}

function idsIn(value: unknown, state: GameState, out = new Set<string>()): Set<string> {
  if (typeof value === "string" && Object.hasOwn(state.cards, value)) out.add(value);
  else if (Array.isArray(value)) for (const v of value) idsIn(v, state, out);
  else if (value && typeof value === "object")
    for (const v of Object.values(value)) idsIn(v, state, out);
  return out;
}

function checkInvariants(before: GameState, after: GameState): void {
  // JSON round trip.
  expect(JSON.parse(JSON.stringify(after))).toEqual(after);
  // Card conservation.
  expect(cardProblems(after)).toEqual([]);
  expect(Object.keys(after.cards)).toHaveLength(MINI_FACES.length);
  // Scores never decrease.
  for (const p of after.seatOrder)
    expect(after.players[p]?.score).toBeGreaterThanOrEqual(before.players[p]?.score ?? 0);
  // A reaction never stays open once everyone has answered.
  const r = after.reaction;
  if (r) expect(r.invited.some((p) => r.answers[p] === null)).toBe(true);
  // While playing, somebody can always act (the game never gets stuck).
  if (after.status === "playing") expect(allMoves(after).length).toBeGreaterThan(0);
  else expect(after.ranking?.flat().sort()).toEqual([...after.seatOrder].sort());
  // Finished and eliminated players keep distinct places.
  for (const field of ["finished", "eliminated"] as const) {
    const places = after.seatOrder.map((p) => after.players[p]?.[field]).filter((x) => x !== null);
    expect(new Set(places).size).toBe(places.length);
  }
  // Eliminated players stay eliminated and never take part again.
  for (const p of after.seatOrder) {
    if (before.players[p]?.eliminated !== null)
      expect(after.players[p]?.eliminated).toBe(before.players[p]?.eliminated);
    if (after.players[p]?.eliminated !== null) {
      expect(after.step?.involved ?? []).not.toContain(p);
      expect(after.turn).not.toBe(p);
    }
  }
  expect([1, -1]).toContain(after.direction);
}

function checkPrivacy(
  state: GameState,
  events: ReturnType<typeof playRandom>["events"][number],
): void {
  for (const viewer of [...state.seatOrder, "spectator" as const]) {
    const visible = visibleTo(state, viewer);
    const view = viewFor(state, viewer, registry);
    for (const id of idsIn(view, state)) expect(visible.has(id), `${viewer} sees ${id}`).toBe(true);
    // Events: card IDs/faces only for moves the viewer was allowed to see.
    for (const e of eventsFor(events, viewer)) {
      if (e.type === "cardsMoved" && !("cards" in e)) expect(e["faces"]).toBeUndefined();
    }
    const raw = events.filter(
      (e) =>
        e.type === "cardsMoved" &&
        e["seenBy"] !== "all" &&
        !(e["seenBy"] as string[]).includes(viewer),
    );
    const leaked = eventsFor(raw, viewer).filter((e) => "cards" in e || "faces" in e);
    expect(leaked).toEqual([]);
  }
}

describe("random miniCards games", () => {
  it("keep every invariant, never leak hidden cards, and replay exactly", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.boolean(),
        fc.constantFrom(2, 3),
        fc.string({ maxLength: 8 }),
        (players, claimPenalty, handSize, seed) => {
          const rules = { claimPenalty, handSize };
          const start = newGame(players, `g:${seed}`, rules);
          const { states, log, events } = playRandom(start, `m:${seed}`);
          const last = states[states.length - 1] as GameState;
          expect(last.status).toBe("finished");
          for (let i = 1; i < states.length; i++) {
            checkInvariants(states[i - 1] as GameState, states[i] as GameState);
            checkPrivacy(states[i] as GameState, events[i - 1] ?? []);
          }
          expect(replay(setup(players, rules), `g:${seed}`, log, registry)).toEqual(last);
        },
      ),
      { numRuns: 40 },
    );
  });

  it("exercise every feature: reactions, reversals, eliminations, burns, finishes", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const { events } = playRandom(newGame(4, `cover:${i}`), `cover-moves:${i}`);
      for (const e of events.flat()) seen.add(e.type);
    }
    for (const type of [
      "reactionClosed",
      "reactionTimedOut",
      "directionChanged",
      "playerEliminated",
      "playerFinished",
      "burned",
      "claimed",
      "gaveAway",
      "committed",
    ])
      expect(seen, type).toContain(type);
  });

  it("randomness comes only from the seeded state", () => {
    const a = playRandom(newGame(3, "same"), "moves");
    const b = playRandom(newGame(3, "same"), "moves");
    expect(b.states.at(-1)).toEqual(a.states.at(-1));
    expect(a.log.length).toBeGreaterThan(10);
  });

  it("states are frozen: applying an action never mutates its input", () => {
    const s = newGame(3, "frozen");
    expect(Object.isFrozen(s)).toBe(true);
    const before = JSON.stringify(s);
    const move = allMoves(s)[0];
    if (move) applyAction(s, move, registry);
    expect(JSON.stringify(s)).toBe(before);
  });
});
