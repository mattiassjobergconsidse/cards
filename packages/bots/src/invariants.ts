/**
 * Invariants (PLAN.md §5.7), checked after every action of a simulated game.
 * They return readable messages instead of throwing, so a simulation reports
 * them all with the game seed for reproduction.
 *
 * Generic, for every game:
 * - every state is plain JSON (round-trips, no -0, NaN or class instances);
 * - card conservation: every card in exactly one zone, `where` agrees (`cardProblems`);
 * - hidden information: in the players' and the spectator's views, hidden
 *   and other players' private cards are face down (checked from the zone's
 *   visibility, independently of `viewFor`'s own code), and events limited
 *   with `only` reach nobody else. The simulation checks the views after
 *   every fourth action, one viewer at a time in rotation (each viewer
 *   hundreds of times per game: views are the slowest part of the checks);
 * - zone sizes change only through card-move events (a removed zone was
 *   emptied first); no card is created or destroyed after setup;
 * - no reaction stays open once every invited player has answered; no
 *   prompt outlives its step;
 * - the round never goes backwards; a finished game has a ranking of every player.
 * Per game: `GAME_INVARIANTS`. Hollywood: hand sizes follow each action
 * (take +1, draw +1, buy +2, meld −n, lay off −1, discard −1); melds are
 * valid and belong to players who have laid down; nobody lays off before
 * laying down or un-melds; buy limits; scores never go down (unless the
 * going-out bonus is on) and equal the round log; six rounds.
 * At the end of a game the simulation also replays the log and compares.
 */
import { asFace, isValidLayout, type Meld } from "@cards/cardlib";
import {
  type Action,
  cardProblems,
  eventsFor,
  type GameEvent,
  type GameState,
  type Registry,
  type Viewer,
  viewFor,
} from "@cards/engine";
import { hollywoodMeldRules } from "@cards/games";

/** Path to the first value that doesn't survive a JSON round trip, or null. */
export function jsonProblem(value: unknown, path = "state"): string | null {
  if (value === null || typeof value === "string" || typeof value === "boolean") return null;
  if (typeof value === "number")
    return Number.isFinite(value) && !Object.is(value, -0) ? null : path;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const p = jsonProblem(value[i], `${path}[${i}]`);
      if (p) return p;
    }
    return null;
  }
  if (typeof value !== "object") return path;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return path;
  for (const [k, v] of Object.entries(value)) {
    const p = jsonProblem(v, `${path}.${k}`);
    if (p) return p;
  }
  return null;
}

/** Which positions of a zone a viewer may see, from its visibility alone. */
function mayView(state: GameState, zoneId: string, index: number, viewer: Viewer): boolean {
  const z = state.zones[zoneId];
  if (!z) return false;
  const own = viewer !== "spectator" && z.owner === viewer;
  switch (z.visibility) {
    case "public":
      return true;
    case "top":
      return index === z.cards.length - 1;
    case "owner":
      return own;
    case "others":
      return !own;
    default:
      // hidden, blind, secret: nobody (blind cards are seen by nobody, not even the owner).
      return false;
  }
}

/**
 * Views that show a card they shouldn't (every viewer, or only `only`).
 * `view` is `viewFor` (tests pass a broken one to see the check work).
 */
export function leaks(
  state: GameState,
  registry: Registry,
  only?: Viewer,
  view = viewFor,
): string[] {
  const out: string[] = [];
  const viewers = only !== undefined ? [only] : ([...state.seatOrder, "spectator"] as Viewer[]);
  for (const viewer of viewers) {
    const v = view(state, viewer, registry);
    for (const z of Object.values(v.zones)) {
      z.cards.forEach((c, i) => {
        if (c !== null && !mayView(state, z.id, i, viewer))
          out.push(`${viewer} sees card ${i} of ${z.id} (${z.visibility})`);
      });
    }
  }
  return out;
}

/**
 * Zone sizes change only through `cardsMoved` events: for every zone, the
 * change in size is what the events moved in minus what they moved out, and
 * a removed zone was emptied first.
 */
function zoneAccounting(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
): string[] {
  const delta: Record<string, number> = {};
  for (const e of events) {
    if (e.type !== "cardsMoved") continue;
    const n = (e["cards"] as readonly string[]).length;
    const from = e["from"] as string | null;
    const to = e["to"] as string;
    if (from !== null) delta[from] = (delta[from] ?? 0) - n;
    delta[to] = (delta[to] ?? 0) + n;
  }
  const out: string[] = [];
  for (const id of new Set([...Object.keys(before.zones), ...Object.keys(after.zones)])) {
    const was = before.zones[id]?.cards.length ?? 0;
    const now = after.zones[id]?.cards.length ?? 0;
    const moved = delta[id] ?? 0;
    if (now - was !== moved) out.push(`${id}: ${was} → ${now} cards, but the moves say ${moved}`);
  }
  return out;
}

export type GameInvariant = (
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  action?: Action,
) => string[];

const handSize = (s: GameState, p: string) => s.zones[`hand:${p}`]?.cards.length ?? 0;

/**
 * Hollywood hand sizes follow the action (§5.7): take +1, a stock draw +1
 * (when the buy question closes: the buyer +2), meld and new meld −n,
 * lay off −1, joker swap ±0, discard −1, end turn ±0. Not checked in the
 * action that ends a round (the next round's deal follows at once).
 */
function hollywoodHands(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  action?: Action,
): string[] {
  if (!action || after.round !== before.round || after.status !== "playing") return [];
  const out: string[] = [];
  const expect = (p: string, d: number, what: string) => {
    const got = handSize(after, p) - handSize(before, p);
    if (got !== d) out.push(`${p}'s hand changed by ${got} after ${what} (expected ${d})`);
  };
  const others = (except: readonly string[]) => {
    for (const p of after.seatOrder)
      if (!except.includes(p)) expect(p, 0, `${action.type} by ${action.player}`);
  };
  if (before.reaction && events.some((e) => e.type === "reactionClosed")) {
    // The buy question closed: the player in turn draws, the buyer (if any) takes two.
    const from = before.reaction.from;
    const bought = events.find((e) => e.type === "bought")?.["player"] as string | undefined;
    expect(from, 1, "the buy question closed");
    if (bought) expect(bought, 2, "buying");
    others(bought ? [from, bought] : [from]);
    return out;
  }
  if (action.type !== "step") {
    others([]);
    return out;
  }
  const placed = events
    .filter((e) => e.type === "cardsMoved" && String(e["to"]).startsWith("meld:"))
    .reduce((n, e) => n + (e["cards"] as readonly string[]).length, 0);
  const asked = events.some((e) => e.type === "reactionOpened");
  const change: Record<string, number> = {
    takeDiscard: 1,
    drawStock: asked ? 0 : 1,
    meld: -placed,
    newMeld: -placed,
    layOff: -1,
    swapJoker: 0,
    discard: -1,
    endTurn: 0,
  };
  const d = change[action.name];
  if (d === undefined) out.push(`unknown Hollywood action ${action.name}`);
  else expect(action.player, d, action.name);
  others([action.player]);
  return out;
}

/** Hollywood (RULES_SPEC.md, PLAN.md §5.7). */
function hollywood(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  action?: Action,
): string[] {
  const out: string[] = hollywoodHands(before, after, events, action);
  for (const e of events) {
    const p = e["player"] as string | undefined;
    if (e.type === "laidOff" && p && before.players[p]?.data["melded"] !== true)
      out.push(`${p} laid off before laying down the contract`);
  }
  if (after.options.houseRules["goOutBonus"] === 0)
    for (const p of after.seatOrder)
      if ((after.players[p]?.score ?? 0) < (before.players[p]?.score ?? 0))
        out.push(`${p}: score went down`);
  const houseRules = after.options.houseRules;
  const rules = hollywoodMeldRules({ houseRule: (k: string) => houseRules[k] ?? null });
  const maxBuys = after.options.houseRules["maxBuysPerRound"] as number;
  for (const z of Object.values(after.zones)) {
    if (!z.id.startsWith("meld:")) continue;
    const layout = z.data["layout"] as unknown as Meld;
    const cards = z.cards.map((id) => ({ id, face: asFace(after.cards[id]?.face) }));
    if (!isValidLayout(layout, cards, rules)) out.push(`${z.id} is not a valid meld`);
    const ids = new Set(layout.cards.map((c) => c.id));
    if (ids.size !== z.cards.length || z.cards.some((id) => !ids.has(id)))
      out.push(`${z.id}: layout and cards disagree`);
    if (!z.owner || after.players[z.owner]?.data["melded"] !== true)
      out.push(`${z.id} belongs to ${z.owner}, who hasn't laid down`);
  }
  for (const p of after.seatOrder) {
    const buys = (after.players[p]?.data["buys"] as number | undefined) ?? 0;
    if (maxBuys > 0 && buys > maxBuys) out.push(`${p} bought ${buys} times (limit ${maxBuys})`);
  }
  for (const p of after.seatOrder) {
    const sum = after.results.reduce((s, r) => s + (r.points[p] ?? 0), 0);
    if ((after.players[p]?.score ?? 0) !== sum)
      out.push(`${p}: score ${after.players[p]?.score} ≠ round log ${sum}`);
  }
  if (after.status === "finished" && after.results.length !== 6)
    out.push(`finished after ${after.results.length} rounds`);
  if (after.round === before.round && after.status === "playing") {
    for (const p of after.seatOrder)
      if (before.players[p]?.data["melded"] === true && after.players[p]?.data["melded"] !== true)
        out.push(`${p} un-melded within a round`);
  }
  return out;
}

const count = (s: GameState, zone: string) => s.zones[zone]?.cards.length ?? 0;

/**
 * Skitgubbe (docs/rules/skitgubbe/RULES_SPEC.md): burned cards never come
 * back, face-down cards only go (and only from the player who acts),
 * face-up cards grow only in the swap, a hand is drawn back up to three while
 * the stock lasts (R-SG-DRAW), a finished player holds nothing, and the
 * finished game names its last player the skitgubbe.
 */
function skitgubbe(before: GameState, after: GameState): string[] {
  const out: string[] = [];
  if (count(after, "burned") < count(before, "burned")) out.push("burned cards came back");
  const swapping = before.step?.id === "swap";
  for (const p of after.seatOrder) {
    if (count(after, `down:${p}`) > count(before, `down:${p}`))
      out.push(`${p}: face-down cards grew`);
    if (!swapping && count(after, `up:${p}`) > count(before, `up:${p}`))
      out.push(`${p}: face-up cards grew outside the swap`);
    if (count(after, "stock") > 0 && after.step?.id === "play" && count(after, `hand:${p}`) < 3)
      out.push(`${p}: ${count(after, `hand:${p}`)} cards in hand while the stock lasts`);
    const left = count(after, `hand:${p}`) + count(after, `up:${p}`) + count(after, `down:${p}`);
    if (after.players[p]?.finished != null && after.data["skitgubbe"] !== p && left > 0)
      out.push(`${p} finished holding ${left} cards`);
  }
  if (after.status === "finished") {
    const last = after.ranking?.at(-1);
    if (last?.length !== 1 || after.data["skitgubbe"] !== last[0])
      out.push(
        `the skitgubbe ${String(after.data["skitgubbe"])} isn't the last place ${JSON.stringify(last)}`,
      );
  }
  return out;
}

/**
 * Vändåtta (docs/rules/vandatta/RULES_SPEC.md): at most three draws a turn,
 * the suit to follow is a suit, nobody in the game sits on an empty hand
 * during play (going out ends the deal), players out of the game hold nothing
 * and are never on turn, totals never go down, and nobody is out under 100.
 */
function vandatta(before: GameState, after: GameState): string[] {
  const out: string[] = [];
  const playing = after.step?.id === "play";
  if (playing) {
    const draws = (after.step?.data["draws"] as number) ?? 0;
    if (draws > 3) out.push(`${draws} draws in one turn`);
    const suit = after.data["suit"];
    if (!["S", "H", "D", "C"].includes(suit as string))
      out.push(`the suit to follow is ${String(suit)}`);
  }
  for (const p of after.seatOrder) {
    const st = after.players[p];
    const held = count(after, `hand:${p}`);
    if (st?.eliminated != null) {
      if (held > 0 && after.round > (st.data["outRound"] as number))
        out.push(`${p} is out of the game but holds ${held}`);
      if (after.turn === p) out.push(`${p} is out of the game but on turn`);
      if (
        (st.score ?? 0) < 100 &&
        (after.options.houseRules["gameEnd"] ?? "eliminate100") === "eliminate100"
      )
        out.push(`${p} is out under 100`);
    } else if (playing && held === 0) out.push(`${p} has no cards during play`);
    if ((st?.score ?? 0) < (before.players[p]?.score ?? 0)) out.push(`${p}'s total went down`);
  }
  return out;
}

/**
 * Hjärter (docs/rules/hjarter/RULES_SPEC.md): hands stay equal in size apart
 * from the extra cards, the trick never holds more cards than one trick can,
 * every deal hands out 26 points (or a moon's share), and the points taken
 * this deal never go down.
 */
function hjarter(before: GameState, after: GameState): string[] {
  const out: string[] = [];
  if (after.step?.id === "play") {
    const sizes = after.seatOrder.map((p) => count(after, `hand:${p}`));
    if (Math.max(...sizes) - Math.min(...sizes) > 2) out.push(`hand sizes ${sizes.join("/")}`);
    if (count(after, "trick") > after.seatOrder.length + 2)
      out.push(`${count(after, "trick")} cards in the trick`);
    for (const p of after.seatOrder) {
      const a = (after.players[p]?.data["points"] as number) ?? 0;
      const b = (before.players[p]?.data["points"] as number) ?? 0;
      if (before.round === after.round && before.step?.id === "play" && a < b)
        out.push(`${p}'s points went down`);
    }
  }
  if (after.results.length > before.results.length) {
    const sum = Object.values(after.results.at(-1)?.points ?? {}).reduce((a, b) => a + b, 0);
    if (![26, -26, 26 * (after.seatOrder.length - 1)].includes(sum))
      out.push(`a deal handed out ${sum} points`);
  }
  return out;
}

/**
 * 31 (docs/rules/trettioett/RULES_SPEC.md): during play everyone still in
 * holds 3 cards (4 between drawing and throwing), players out of the game
 * hold nothing and are never on turn, points never go up or below 0, and a
 * deal costs nobody more than 2.
 */
function trettioett(before: GameState, after: GameState): string[] {
  const out: string[] = [];
  const playing = after.step?.id === "play";
  for (const p of after.seatOrder) {
    const st = after.players[p];
    const held = count(after, `hand:${p}`);
    const score = st?.score ?? 0;
    if (st?.eliminated != null) {
      if (held > 0 && after.round > (st.data["outRound"] as number))
        out.push(`${p} is out of the game but holds ${held}`);
      if (after.turn === p) out.push(`${p} is out of the game but on turn`);
    } else if (playing) {
      const drawing = after.turn === p && after.step?.data["phase"] === "discard";
      if (held !== (drawing ? 4 : 3)) out.push(`${p} holds ${held} during play`);
    }
    if (score > (before.players[p]?.score ?? 0)) out.push(`${p}'s points went up`);
    if (score < 0) out.push(`${p} has ${score} points`);
  }
  if (after.results.length > before.results.length) {
    const worst = Math.min(0, ...Object.values(after.results.at(-1)?.points ?? {}));
    if (worst < -2) out.push(`a deal cost ${-worst} points`);
  }
  return out;
}

/**
 * Plump (docs/rules/plump/RULES_SPEC.md): during play the hands differ by
 * at most one card, the trick holds fewer cards than players, nobody has
 * taken more tricks than the deal has, once everyone has bid in turn the
 * bids never add up to the tricks, totals never go down, and every deal
 * scores 0, 5, or 10 plus the tricks.
 */
function plump(before: GameState, after: GameState): string[] {
  const out: string[] = [];
  const n = after.seatOrder.length;
  if (after.step?.id === "play") {
    const sizes = after.seatOrder.map((p) => count(after, `hand:${p}`));
    if (Math.max(...sizes) - Math.min(...sizes) > 1) out.push(`hand sizes ${sizes.join("/")}`);
    if (count(after, "trick") >= n) out.push(`${count(after, "trick")} cards in the trick`);
    const bids = (after.data["bids"] ?? {}) as Record<string, number>;
    const tricksPlayed = ((after.step.data["trickNo"] as number) ?? 1) - 1;
    const cards = Math.max(...sizes) + tricksPlayed;
    const total = Object.values(bids).reduce((a, b) => a + b, 0);
    if (Object.keys(bids).length === n && total === cards)
      out.push(`the bids add up to the ${cards} tricks`);
    const taken = after.seatOrder.reduce(
      (s, p) => s + ((after.players[p]?.data["tricks"] as number) ?? 0),
      0,
    );
    if (taken > cards) out.push(`${taken} tricks taken in a deal of ${cards}`);
  }
  for (const p of after.seatOrder)
    if ((after.players[p]?.score ?? 0) < (before.players[p]?.score ?? 0))
      out.push(`${p}'s total went down`);
  if (after.results.length > before.results.length)
    for (const [p, pts] of Object.entries(after.results.at(-1)?.points ?? {}))
      if (pts !== 0 && pts !== 5 && (pts < 10 || pts > 20)) out.push(`${p} scored ${pts}`);
  return out;
}

/** A Byggkasino card's values from the hand (R-BK-VALUE, pictures as numbers or none). */
function bkValues(f: { rank: number; suit: string }, court: unknown): number[] {
  if (f.rank === 1) return [1, 14];
  if (f.rank === 2 && f.suit === "S") return [2, 15];
  if (f.rank === 10 && f.suit === "D") return [10, 16];
  return f.rank >= 11 && court === "pairOnly" ? [] : [f.rank];
}

/**
 * Byggkasino (docs/rules/byggkasino/RULES_SPEC.md): hands never hold more
 * than four cards, every build is worth 2–16 and has an owner, every owner
 * keeps a different card for each value of their builds, piles never shrink during a pack, totals
 * never go down, and a pack never scores below 0 or above what its cards allow.
 */
function byggkasino(before: GameState, after: GameState): string[] {
  const out: string[] = [];
  const court = after.options.houseRules["courtValues"];
  for (const p of after.seatOrder) {
    if (count(after, `hand:${p}`) > 4) out.push(`${p} holds ${count(after, `hand:${p}`)}`);
    if (before.round === after.round && count(after, `pile:${p}`) < count(before, `pile:${p}`))
      out.push(`${p}'s pile shrank`);
    if ((after.players[p]?.score ?? 0) < (before.players[p]?.score ?? 0))
      out.push(`${p}'s total went down`);
  }
  if (after.step?.id === "play") {
    const own = new Map<string, Set<number>>();
    for (const id of (after.data["builds"] ?? []) as string[]) {
      const b = after.zones[id];
      const value = b?.data?.["value"] as number;
      if (!(value >= 2 && value <= 16)) out.push(`${id} is worth ${value}`);
      const owners = (b?.data?.["owners"] ?? []) as string[];
      if (owners.length === 0) out.push(`${id} has no owner`);
      for (const p of owners) own.set(p, new Set([...(own.get(p) ?? []), value]));
    }
    // Each owner keeps a different card for each value of their builds (R-BK-BUILD).
    for (const [p, values] of own) {
      const cards = (after.zones[`hand:${p}`]?.cards ?? []).map((c) =>
        bkValues(after.cards[c]?.face as { rank: number; suit: string }, court),
      );
      const need = [...values];
      const used = new Set<number>();
      const fit = (i: number): boolean =>
        i === need.length ||
        cards.some((vs, k) => {
          if (used.has(k) || !vs.includes(need[i] as number)) return false;
          used.add(k);
          if (fit(i + 1)) return true;
          used.delete(k);
          return false;
        });
      if (!fit(0)) out.push(`${p} can't take all their builds (${need.join(", ")})`);
    }
  }
  if (after.results.length > before.results.length)
    for (const x of Object.values(after.results.at(-1)?.points ?? {}))
      if (x < 0 || x > 40) out.push(`a pack scored ${x}`);
  return out;
}

export const GAME_INVARIANTS: Readonly<Record<string, GameInvariant>> = {
  hollywood,
  skitgubbe,
  vandatta,
  hjarter,
  trettioett,
  plump,
  byggkasino,
};

/** Check one transition `before` → `after` caused by an action that emitted `events`. */
export function checkTransition(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  registry: Registry,
  /** Check the views of this viewer only (the simulation rotates through them); default all; null: none. */
  viewer?: Viewer | null,
  /** The action that caused the transition (for per-action checks such as hand sizes). */
  action?: Action,
): string[] {
  const out: string[] = [];
  const json = jsonProblem(after);
  if (json) out.push(`JSON round trip: ${json} is not plain JSON`);
  out.push(...cardProblems(after).map((p) => `cards: ${p}`));
  if (viewer !== null) out.push(...leaks(after, registry, viewer));
  for (const e of events) {
    if (!e.only) continue;
    for (const viewer of [...after.seatOrder, "spectator"] as Viewer[]) {
      const got = eventsFor([e], viewer).length > 0;
      if (got && (viewer === "spectator" || !e.only.includes(viewer)))
        out.push(`${viewer} got a ${e.type} event meant for ${e.only.join(", ")}`);
    }
  }
  out.push(...zoneAccounting(before, after, events));
  if (Object.keys(after.cards).length !== Object.keys(before.cards).length)
    out.push(
      `card count changed: ${Object.keys(before.cards).length} → ${Object.keys(after.cards).length}`,
    );
  const w = after.reaction;
  if (w?.invited.every((p) => w.answers[p] !== null))
    out.push(`reaction ${w.id} still open after every answer`);
  for (const p of after.seatOrder)
    for (const q of after.players[p]?.prompts ?? [])
      if (q.step !== after.step?.id)
        out.push(`${p} has a prompt of step ${q.step} during ${after.step?.id}`);
  if (after.round < before.round) out.push("round went backwards");
  if (after.status === "finished") {
    const ranked = (after.ranking ?? []).flat().sort();
    if (ranked.join() !== [...after.seatOrder].sort().join())
      out.push("finished without a full ranking");
  }
  out.push(...(GAME_INVARIANTS[after.game]?.(before, after, events, action) ?? []));
  return out;
}
