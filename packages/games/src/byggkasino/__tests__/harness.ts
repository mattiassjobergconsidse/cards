/**
 * Byggkasino test harness: start games, stack the table and hands by card
 * code, list and make moves by codes, and play whole games with
 * deterministic random players.
 */
import { asFace, cardName, parseCard, type StandardFace, sameFace } from "@cards/cardlib";
import {
  type Action,
  applyAction,
  buildRegistry,
  type CardId,
  createGame,
  type GameEvent,
  type GameState,
  type Json,
  legalActions,
  type PlayerId,
} from "@cards/engine";
import { BYGGKASINO, byggkasino } from "..";

export const registry = buildRegistry([byggkasino]);
export const NAMES = ["anna", "bo", "cia", "dan"];

/** A new game; anna deals, so bo plays first. */
export function newGame(
  players = 2,
  houseRules: Record<string, Json> = {},
  seed = "bk",
): GameState {
  return createGame(
    {
      game: BYGGKASINO,
      players: NAMES.slice(0, players).map((id) => ({ id, name: id })),
      dealer: "anna",
      options: { houseRules },
    },
    registry,
    seed,
  );
}

export function act(
  state: GameState,
  action: Action,
): { state: GameState; events: readonly GameEvent[] } {
  const r = applyAction(state, action, registry);
  if (!r.ok)
    throw new Error(`${JSON.stringify(action)} failed: ${r.error.code} ${r.error.message}`);
  return { state: r.state, events: r.events };
}

export function refused(state: GameState, action: Action): string {
  const r = applyAction(state, action, registry);
  if (r.ok) throw new Error(`${JSON.stringify(action)} was allowed`);
  return r.error.code;
}

export const step = (player: PlayerId, name: string, payload: Json = null): Action => ({
  type: "step",
  player,
  name,
  payload,
});

export const code = (face: StandardFace): string =>
  cardName(face).replace("♠", "S").replace("♥", "H").replace("♦", "D").replace("♣", "C");
const codeOf = (s: GameState, id: string) => code(asFace(s.cards[id]?.face));

export const codesOf = (state: GameState, zone: string): string[] =>
  (state.zones[zone]?.cards ?? []).map((id) => codeOf(state, id));

/**
 * Stack the play step: hands, loose table cards and builds by code (build
 * zones `build:1`, `build:2`, …); the rest is the stock (`stock` codes on top
 * when given, else every other card, or no stock with `stock: []`).
 */
export function rig(
  state: GameState,
  opts: {
    hands: Record<PlayerId, string[]>;
    table?: string[];
    builds?: { cards: string[]; value: number; owners: PlayerId[] }[];
    piles?: Record<PlayerId, string[]>;
    turn: PlayerId;
    stock?: string[];
    lastTaker?: PlayerId | null;
  },
): GameState {
  const s = JSON.parse(JSON.stringify(state)) as GameState;
  const free = new Set(Object.keys(s.cards));
  const take = (c: string): CardId => {
    const face = parseCard(c);
    const id = [...free].find((x) => sameFace(asFace(s.cards[x]?.face), face));
    if (!id) throw new Error(`no free ${c}`);
    free.delete(id);
    return id;
  };
  for (const id of Object.keys(s.zones)) if (id.startsWith("build:")) delete s.zones[id];
  for (const z of Object.values(s.zones)) z.cards = [];
  for (const [p, codes] of Object.entries(opts.hands))
    (s.zones[`hand:${p}`] as { cards: string[] }).cards = codes.map(take);
  for (const [p, codes] of Object.entries(opts.piles ?? {}))
    (s.zones[`pile:${p}`] as { cards: string[] }).cards = codes.map(take);
  (s.zones["table"] as { cards: string[] }).cards = (opts.table ?? []).map(take);
  const builds: string[] = [];
  (opts.builds ?? []).forEach((b, i) => {
    const id = `build:${i + 1}`;
    builds.push(id);
    (s.zones as Record<string, unknown>)[id] = {
      id,
      owner: null,
      visibility: "public",
      cards: b.cards.map(take),
      data: { value: b.value, owners: b.owners },
    };
  });
  const rest = opts.stock ? opts.stock.map(take) : [...free];
  (s.zones["stock"] as { cards: string[] }).cards = [...rest].reverse();
  if (opts.stock) (s.zones["stock"] as { cards: string[] }).cards.unshift(...[...free]);
  if (opts.stock && opts.stock.length === 0) {
    // No stock at all: the left-over cards go out of play in a pile nobody scores.
    (s.zones["stock"] as { cards: string[] }).cards = [];
    (s.zones as Record<string, unknown>)["outOfPlay"] = {
      id: "outOfPlay",
      owner: null,
      visibility: "hidden",
      cards: [...free],
      data: {},
    };
  }
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  s.turn = opts.turn;
  s.data["builds"] = builds;
  s.data["nextBuild"] = builds.length;
  s.data["lastTaker"] = opts.lastTaker ?? null;
  return s;
}

/** A move by codes: "take 9H: 4C 5D" etc. are built by these helpers. */
export function idOf(state: GameState, zone: string, c: string): CardId {
  const id = state.zones[zone]?.cards.find((x) => codeOf(state, x) === c);
  if (!id) throw new Error(`no ${c} in ${zone}`);
  return id;
}

/** The listed moves of `p` as short strings, sorted. */
export function moveCodes(state: GameState, p: PlayerId): string[] {
  const out: string[] = [];
  const name = (id: string) => (state.zones[id] ? id : codeOf(state, id));
  for (const a of legalActions(state, p, registry)) {
    if (a.type !== "step") continue;
    for (const pl of a.payloads ?? []) {
      if (a.name === "lay") out.push(`lay ${codeOf(state, pl as string)}`);
      else if (a.name === "take") {
        const m = pl as { card: string; items: string[] };
        out.push(`take ${codeOf(state, m.card)}: ${m.items.map(name).sort().join(" ")}`);
      } else {
        const m = pl as { card: string; cards: string[]; onto: string | null; value: number };
        out.push(
          `build ${codeOf(state, m.card)}${m.cards.length ? ` + ${m.cards.map(name).sort().join(" ")}` : ""}${m.onto ? ` on ${m.onto}` : ""} = ${m.value}`,
        );
      }
    }
  }
  return out.sort();
}

/** Make the listed move whose short string is `want`. */
export function move(state: GameState, p: PlayerId, want: string) {
  const name = (id: string) => (state.zones[id] ? id : codeOf(state, id));
  for (const a of legalActions(state, p, registry)) {
    if (a.type !== "step") continue;
    for (const pl of a.payloads ?? []) {
      let text = "";
      if (a.name === "lay") text = `lay ${codeOf(state, pl as string)}`;
      else if (a.name === "take") {
        const m = pl as { card: string; items: string[] };
        text = `take ${codeOf(state, m.card)}: ${m.items.map(name).sort().join(" ")}`;
      } else {
        const m = pl as { card: string; cards: string[]; onto: string | null; value: number };
        text = `build ${codeOf(state, m.card)}${m.cards.length ? ` + ${m.cards.map(name).sort().join(" ")}` : ""}${m.onto ? ` on ${m.onto}` : ""} = ${m.value}`;
      }
      if (text === want) return act(state, step(p, a.name, pl));
    }
  }
  throw new Error(`no move "${want}" for ${p}: ${moveCodes(state, p).join(" | ")}`);
}

/** Deterministic random players (a tiny LCG) play to the end; returns the final state. */
export function playOut(state: GameState, seed = 1, max = 20000): GameState {
  let s = state;
  let x = seed;
  const rand = (n: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
  for (let i = 0; i < max && s.status === "playing"; i++) {
    const who = s.turn as PlayerId;
    const actions = legalActions(s, who, registry).filter((a) => a.type === "step");
    if (actions.length === 0) throw new Error(`${who} can't act`);
    const a = actions[rand(actions.length)];
    if (a?.type !== "step") continue;
    const payloads = a.payloads ?? [];
    s = act(s, step(who, a.name, payloads[rand(payloads.length)] as Json)).state;
  }
  return s;
}
