/**
 * Plump test harness: start games, bid, stack hands by card code, act by
 * name, and play whole games with deterministic random players.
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
import { PLUMP, plump } from "..";

export const registry = buildRegistry([plump]);
export const NAMES = ["anna", "bo", "cia", "dan", "eva", "finn", "gun", "hans"];

/** A new game; anna deals, so bo bids first. */
export function newGame(
  players = 3,
  houseRules: Record<string, Json> = {},
  seed = "pl",
): GameState {
  return createGame(
    {
      game: PLUMP,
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

export const codesOf = (state: GameState, zone: string): string[] =>
  (state.zones[zone]?.cards ?? []).map((id) => code(asFace(state.cards[id]?.face)));

export const idOf = (state: GameState, zone: string, c: string): CardId => {
  const id = state.zones[zone]?.cards.find((x) =>
    sameFace(asFace(state.cards[x]?.face), parseCard(c)),
  );
  if (!id) throw new Error(`no ${c} in ${zone}`);
  return id;
};

/** The listed bids of `p`. */
export const bidsFor = (state: GameState, p: PlayerId): number[] =>
  legalActions(state, p, registry).flatMap((a) =>
    a.type === "step" && a.name === "bid" ? ((a.payloads ?? []) as number[]) : [],
  );

/** Everyone bids in turn: the listed bids, in bidding order (bo, cia, …, anna). */
export function bidInTurn(state: GameState, bids: Record<PlayerId, number>): GameState {
  let s = state;
  while (s.step?.id === "bid") {
    const p = s.turn as PlayerId;
    s = act(s, step(p, "bid", bids[p] ?? 0)).state;
  }
  return s;
}

/**
 * Stack the hands for the play step (codes per player); every other card goes
 * to the deck. `turn` is on turn, `bids` the bids, `plays` the trick so far.
 */
export function rig(
  state: GameState,
  hands: Record<PlayerId, string[]>,
  opts: {
    turn: PlayerId;
    bids: Record<PlayerId, number>;
    plays?: [PlayerId, string][];
    tricks?: Record<PlayerId, number>;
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
  for (const z of Object.values(s.zones)) z.cards = [];
  for (const [p, codes] of Object.entries(hands))
    (s.zones[`hand:${p}`] as { cards: string[] }).cards = codes.map(take);
  const plays = (opts.plays ?? []).map(([p, c]) => ({ player: p, card: take(c) }));
  (s.zones["trick"] as { cards: string[] }).cards = plays.map((x) => x.card);
  (s.zones["deck"] as { cards: string[] }).cards = [...free];
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  s.turn = opts.turn;
  s.step = {
    ...(s.step as NonNullable<GameState["step"]>),
    id: "play",
    data: { trickNo: 1, plays: plays as unknown as Json },
  };
  s.data["bids"] = opts.bids;
  for (const p of s.seatOrder)
    (s.players[p] as { data: Record<string, Json> }).data["tricks"] = opts.tricks?.[p] ?? 0;
  return s;
}

/** Deterministic random players (a tiny LCG) play to the end; returns the final state. */
export function playOut(state: GameState, seed = 1, max = 50000): GameState {
  let s = state;
  let x = seed;
  const rand = (n: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
  for (let i = 0; i < max && s.status === "playing"; i++) {
    if (s.step?.id === "bidAll") {
      for (const p of s.seatOrder) {
        const d = legalActions(s, p, registry).find((a) => a.type === "commit");
        if (d?.type !== "commit") continue;
        const opts = (d.payloads ?? []) as Json[];
        s = act(s, { type: "commit", player: p, payload: opts[rand(opts.length)] as Json }).state;
      }
      continue;
    }
    const who = s.turn as PlayerId;
    const options = legalActions(s, who, registry).flatMap((a) =>
      a.type === "step" ? (a.payloads ?? []).map((pl) => step(who, a.name, pl)) : [],
    );
    if (options.length === 0) throw new Error(`${who} can't act in ${s.step?.id}`);
    s = act(s, options[rand(options.length)] as Action).state;
  }
  return s;
}
