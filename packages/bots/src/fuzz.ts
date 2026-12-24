/**
 * Junk actions for fuzzing `applyAction`: random players, types, names, IDs
 * and payloads, plus outright malformed values (non-objects, undefined, NaN,
 * functions, class instances, deep nesting). Some are legal by chance. The
 * engine must answer each with a result, never throw, and never change the
 * state when it refuses.
 */
import type { Action, GameState, Rng } from "@cards/engine";

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[rng.int(items.length)] as T;
}

function deep(n: number): unknown {
  let v: unknown = 1;
  for (let i = 0; i < n; i++) v = [v];
  return v;
}

/** Odd values, JSON and not; card and zone IDs from the game so some are near misses. */
function junkValue(rng: Rng, state: GameState): unknown {
  const cards = Object.keys(state.cards);
  const zones = Object.keys(state.zones);
  const card = cards.length > 0 ? pick(rng, cards) : "c1";
  const zone = zones.length > 0 ? pick(rng, zones) : "stock";
  const values: unknown[] = [
    null,
    true,
    0,
    -1,
    1,
    1.5,
    -0,
    "",
    "buy",
    "pass",
    "__proto__",
    "constructor",
    card,
    [card],
    [card, card],
    { card, zone, end: "set" },
    { card, zone, end: "low" },
    { card: "nope", zone: "meld:1", end: "high" },
    { melds: [] },
    { melds: [{ cards: [card] }] },
    { melds: [{ cards: [card, card, card] }, { cards: [] }] },
    { melds: "x" },
    { cards: [card], kind: "run" },
    { kind: "set", rank: 7, cards: [{ id: card, joker: true, rank: 7, suit: "H" }] },
    { __proto__: { melds: [] } },
    [],
    [null],
    [{}],
    deep(30),
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    () => 1,
    new Map(),
    Object.create(null),
  ];
  return pick(rng, values);
}

const NAMES = [
  "takeDiscard",
  "drawStock",
  "meld",
  "layOff",
  "swapJoker",
  "newMeld",
  "discard",
  "endTurn",
  "toString",
  "__proto__",
  "x",
  null,
];

/** One junk action. About one in eight isn't even an object. */
export function junkAction(rng: Rng, state: GameState): Action {
  if (rng.int(8) === 0) return pick(rng, [null, 5, "meld", [], undefined, {}]) as Action;
  const prompts = Object.values(state.players).flatMap((p) => p.prompts.map((q) => q.id));
  const reaction = state.reaction?.id;
  const zones = Object.keys(state.zones);
  const player = pick(rng, [
    ...state.seatOrder,
    ...state.seatOrder,
    "@host",
    "nobody",
    "__proto__",
    "",
    7,
  ]);
  const type = pick(rng, [
    "step",
    "step",
    "react",
    "answerPrompt",
    "commit",
    "arrange",
    "closeReaction",
    "bogus",
    3,
  ]);
  const action: Record<string, unknown> = { type, player };
  switch (type) {
    case "answerPrompt":
      action["prompt"] = pick(rng, [...prompts, "p0", "__proto__", 12]);
      action["answer"] = junkValue(rng, state);
      break;
    case "react":
    case "closeReaction":
      action["reaction"] = pick(rng, [reaction ?? "r1", reaction ?? "r1", "r0", 4]);
      action["answer"] = junkValue(rng, state);
      break;
    case "arrange": {
      action["zone"] = pick(rng, [...zones, "nope"]);
      const own = state.zones[action["zone"] as string]?.cards ?? [];
      action["order"] = pick(rng, [
        [...own].reverse(),
        own.slice(1),
        [...own, ...own],
        junkValue(rng, state),
      ]);
      break;
    }
    default:
      action["name"] = pick(rng, NAMES);
      if (rng.int(3) > 0) action["payload"] = junkValue(rng, state);
  }
  return action as unknown as Action;
}
