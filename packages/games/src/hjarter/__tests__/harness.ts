/**
 * Hjärter test harness: start games, pass, stack hands by card code, act by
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
import { HJARTER, hjarter } from "..";

export const registry = buildRegistry([hjarter]);
export const NAMES = ["anna", "bo", "cia", "dan", "eva"];

/** A new game; anna deals, so bo is dealt to first. */
export function newGame(
  players = 4,
  houseRules: Record<string, Json> = {},
  seed = "hj",
): GameState {
  return createGame(
    {
      game: HJARTER,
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

export const code = (face: StandardFace): string =>
  cardName(face).replace("♠", "S").replace("♥", "H").replace("♦", "D").replace("♣", "C");

export const codesOf = (state: GameState, zone: string): string[] =>
  (state.zones[zone]?.cards ?? []).map((id) => code(asFace(state.cards[id]?.face)));

export const idsIn = (state: GameState, zone: string, codes: readonly string[]): CardId[] =>
  codes.map((c) => {
    const id = state.zones[zone]?.cards.find((x) =>
      sameFace(asFace(state.cards[x]?.face), parseCard(c)),
    );
    if (!id) throw new Error(`no ${c} in ${zone}`);
    return id;
  });

/** Every player commits the hint (the three highest cards); play starts. */
export function passAll(state: GameState): GameState {
  let s = state;
  if (s.step?.id !== "pass") return s;
  for (const p of s.seatOrder) {
    const d = legalActions(s, p, registry).find((a) => a.type === "commit");
    if (d?.type === "commit")
      s = act(s, { type: "commit", player: p, payload: d.hint ?? null }).state;
  }
  return s;
}

/**
 * Stack the table in the play step: give the listed hands exactly these
 * cards (by code); every other card goes to the deck. `turn` is the player
 * in turn, `trickNo` the trick number, `broken` whether hearts are broken,
 * and `plays` the trick so far ([player, codes] in order, moved to the trick).
 */
export function rig(
  state: GameState,
  hands: Record<PlayerId, string[]>,
  opts: { turn: PlayerId; trickNo?: number; broken?: boolean; plays?: [PlayerId, string[]][] },
): GameState {
  const s = JSON.parse(JSON.stringify(passAll(state))) as GameState;
  const free = new Set(Object.keys(s.cards).filter((id) => !s.zones["out"]?.cards.includes(id)));
  const take = (c: string): CardId => {
    const face = parseCard(c);
    const id = [...free].find((x) => sameFace(asFace(s.cards[x]?.face), face));
    if (!id) throw new Error(`no free ${c}`);
    free.delete(id);
    return id;
  };
  for (const z of Object.values(s.zones)) if (z.id !== "out") z.cards = [];
  for (const [p, codes] of Object.entries(hands))
    (s.zones[`hand:${p}`] as { cards: string[] }).cards = codes.map(take);
  const plays = (opts.plays ?? []).map(([p, codes]) => ({ player: p, cards: codes.map(take) }));
  (s.zones["trick"] as { cards: string[] }).cards = plays.flatMap((x) => x.cards);
  (s.zones["deck"] as { cards: string[] }).cards = [...free];
  s.where = {};
  for (const z of Object.values(s.zones)) for (const c of z.cards) s.where[c] = z.id;
  s.turn = opts.turn;
  if (s.step)
    s.step = {
      ...s.step,
      data: { ...s.step.data, trickNo: opts.trickNo ?? 2, plays: plays as unknown as Json },
    };
  s.data["broken"] = opts.broken ?? false;
  return s;
}

export const step = (player: PlayerId, name: string, payload: Json = null): Action => ({
  type: "step",
  player,
  name,
  payload,
});

/** The listed plays of `p` as codes ("5H", "2C+3C"), sorted. */
export const playCodes = (state: GameState, p: PlayerId): string[] =>
  legalActions(state, p, registry)
    .flatMap((a) =>
      a.type === "step" && a.name === "play" ? ((a.payloads ?? []) as CardId[][]) : [],
    )
    .map((ids) =>
      ids
        .map((id) => code(asFace(state.cards[id]?.face)))
        .sort()
        .join("+"),
    )
    .sort();

export const playStep = (state: GameState, p: PlayerId, codes: readonly string[]): Action =>
  step(p, "play", [...idsIn(state, `hand:${p}`, codes)].sort() as unknown as Json);

/** Deterministic random players (a tiny LCG) play to the end; returns the final state. */
export function playOut(state: GameState, seed = 1, max = 20000): GameState {
  let s = state;
  let x = seed;
  const rand = (n: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
  for (let i = 0; i < max && s.status === "playing"; i++) {
    if (s.step?.id === "pass") {
      for (const p of s.seatOrder) {
        const hand = [...(s.zones[`hand:${p}`]?.cards ?? [])];
        const pick: string[] = [];
        while (pick.length < 3) {
          const c = hand.splice(rand(hand.length), 1)[0] as string;
          pick.push(c);
        }
        s = act(s, { type: "commit", player: p, payload: pick }).state;
      }
      continue;
    }
    const who = s.turn as PlayerId;
    const options = legalActions(s, who, registry).flatMap((a) =>
      a.type === "step" ? (a.payloads ?? []).map((pl) => step(who, a.name, pl)) : [],
    );
    if (options.length === 0) throw new Error(`${who} can't act`);
    s = act(s, options[rand(options.length)] as Action).state;
  }
  return s;
}
