/**
 * Contracts (PLAN.md §5.5): a round's required melds, e.g. Hollywood round 3
 * "two runs of 4 in different suits". `findContract` finds melds in a hand that
 * satisfy a contract (for validation, hints and bots); `missingCards` tells how
 * many cards a hand lacks and which of its cards are useless (bots, hints).
 *
 * The search works on counts of identical faces (two decks hold every card
 * twice), so equal cards are never tried twice.
 */
import type { CardId } from "@cards/engine";
import { type Card, isJoker, type NaturalFace, RANKS, type Rank, SUITS, type Suit } from "./cards";
import { type Meld, type MeldRules, type PlacedCard, rankAt } from "./melds";

export interface ContractPart {
  readonly kind: "set" | "run";
  /** Fewest cards in this meld (e.g. 3 for a "triss", 4 for a run of 4). */
  readonly min: number;
}

export interface Contract {
  readonly parts: readonly ContractPart[];
  /** All runs of the contract must be in different suits (Hollywood rounds 3 and 5). */
  readonly runsDistinctSuits?: boolean;
  /** The melds must use every card in the hand (Hollywood round 6: going out). Same as `leaveExactly: 0`. */
  readonly useAllCards?: boolean;
  /**
   * The melds must leave exactly this many hand cards unused (Hollywood
   * round 6 with a final discard: 1). Overrides `useAllCards`.
   */
  readonly leaveExactly?: number;
}

/** How many cards a contract must leave unused, or null when any number may be left. */
const leaveOf = (c: Contract): number | null => c.leaveExactly ?? (c.useAllCards ? 0 : null);

export interface ContractSolution {
  /** One meld per contract part, in the contract's order. */
  readonly melds: readonly Meld[];
  /** Hand cards not used by the melds. */
  readonly unused: readonly CardId[];
}

export interface MissingResult extends ContractSolution {
  /** How many more cards the hand needs (0 = it satisfies the contract now). */
  readonly missing: number;
}

// ── Pools of interchangeable cards ────────────────────────────────────────────

const keyOf = (suit: Suit, rank: Rank) => `${suit}${rank}`;

interface Pool {
  /** Natural cards by face key, IDs taken from the end. */
  readonly naturals: Map<string, CardId[]>;
  readonly jokers: CardId[];
  /** Phantom (missing) cards still allowed. */
  phantoms: number;
  phantomCount: number;
}

function poolOf(hand: readonly Card[], phantoms: number): Pool {
  const naturals = new Map<string, CardId[]>();
  const jokers: CardId[] = [];
  for (const c of hand) {
    if (isJoker(c.face)) jokers.push(c.id);
    else {
      const f = c.face as NaturalFace;
      const k = keyOf(f.suit, f.rank);
      naturals.set(k, [...(naturals.get(k) ?? []), c.id]);
    }
  }
  return { naturals, jokers, phantoms, phantomCount: 0 };
}

const available = (pool: Pool, suit: Suit, rank: Rank) =>
  pool.naturals.get(keyOf(suit, rank))?.length ?? 0;

type Source = "natural" | "joker" | "phantom";

/** Take one card of a source from the pool; returns the placed card. */
function take(pool: Pool, source: Source, rank: Rank, suit: Suit | null): PlacedCard {
  if (source === "natural") {
    const ids = pool.naturals.get(keyOf(suit as Suit, rank)) as CardId[];
    return { id: ids.pop() as CardId, joker: false, rank, suit };
  }
  if (source === "joker") return { id: pool.jokers.pop() as CardId, joker: true, rank, suit };
  pool.phantoms -= 1;
  pool.phantomCount += 1;
  return { id: `missing:${pool.phantomCount}`, joker: false, rank, suit, missing: true };
}

/** Put a placed card back (reverse order of `take`). */
function give(pool: Pool, card: PlacedCard): void {
  if (card.missing) {
    pool.phantoms += 1;
    pool.phantomCount -= 1;
  } else if (card.joker) pool.jokers.push(card.id);
  else pool.naturals.get(keyOf(card.suit as Suit, card.rank))?.push(card.id);
}

const remaining = (pool: Pool) =>
  pool.jokers.length + [...pool.naturals.values()].reduce((n, ids) => n + ids.length, 0);

// ── Candidate melds ───────────────────────────────────────────────────────────

/**
 * Yield every set of rank `rank` that can be taken from the pool with size in
 * [min, max], applying it to the pool during the yield (undone afterwards).
 */
function* sets(
  pool: Pool,
  rank: Rank,
  min: number,
  max: number,
  rules: MeldRules,
): Generator<Meld> {
  const counts = SUITS.map((s) =>
    Math.min(available(pool, s, rank), rules.duplicatesInSets ? 9 : 1),
  );
  const maxJ = Math.min(pool.jokers.length, rules.maxJokersPerSet ?? Number.POSITIVE_INFINITY);
  const minNatural = Math.max(1, rules.minNatural);
  const picks: number[] = [0, 0, 0, 0];
  function* bySuit(i: number): Generator<Meld> {
    if (i === SUITS.length) {
      const naturals = picks.reduce((a, b) => a + b, 0);
      // A missing card is never needed while a real one of the rank is left
      // (any solution can swap them), so phantoms only once all are picked.
      const allPicked = picks.every((n, k) => n === counts[k]);
      for (let p = 0; p <= (allPicked ? pool.phantoms : 0); p++) {
        for (let j = 0; j <= maxJ; j++) {
          const size = naturals + p + j;
          if (size < min || size > max || naturals + p < minNatural) continue;
          if (!rules.duplicatesInSets && p > 0 && naturals + p > 4) continue;
          const cards: PlacedCard[] = [];
          SUITS.forEach((s, k) => {
            for (let n = 0; n < (picks[k] ?? 0); n++) cards.push(take(pool, "natural", rank, s));
          });
          // Phantoms take the suits not yet used, so sets without duplicates stay valid.
          const free = SUITS.filter((_, k) => (picks[k] ?? 0) === 0);
          for (let n = 0; n < p; n++) cards.push(take(pool, "phantom", rank, free[n] ?? "S"));
          for (let n = 0; n < j; n++) cards.push(take(pool, "joker", rank, null));
          yield { kind: "set", rank, cards };
          for (const c of [...cards].reverse()) give(pool, c);
        }
      }
      return;
    }
    for (let n = counts[i] ?? 0; n >= 0; n--) {
      picks[i] = n;
      yield* bySuit(i + 1);
    }
    picks[i] = 0;
  }
  yield* bySuit(0);
}

/** Yield every run of `suit` that can be taken from the pool, sizes in [min, max]. */
function* runs(
  pool: Pool,
  suit: Suit,
  min: number,
  max: number,
  rules: MeldRules,
): Generator<Meld> {
  const lo = rules.aceLow ? 1 : 2;
  const hi = rules.aceHigh ? 14 : 13;
  const maxJ = rules.maxJokersPerRun ?? Number.POSITIVE_INFINITY;
  const minNatural = Math.max(1, rules.minNatural);
  const longest = Math.min(max, rules.wrap ? 13 : hi - lo + 1);
  for (let length = min; length <= longest; length++) {
    const starts: number[] = [];
    if (rules.wrap) for (let s = 1; s <= 13; s++) starts.push(s);
    else for (let s = lo; s + length - 1 <= hi; s++) starts.push(s);
    for (const start of starts) {
      const placed: PlacedCard[] = [];
      function* fill(i: number, jokers: number, naturals: number): Generator<Meld> {
        if (i === length) {
          if (naturals >= minNatural) yield { kind: "run", suit, start, cards: [...placed] };
          return;
        }
        const rank = rankAt(start + i);
        const prevJoker = placed[i - 1]?.joker ?? false;
        const options: Source[] = [];
        const natural = available(pool, suit, rank) > 0;
        if (natural) options.push("natural");
        // As for sets: a missing card only where the hand has no such card.
        else if (pool.phantoms > 0) options.push("phantom");
        if (pool.jokers.length > 0 && jokers < maxJ && (rules.jokersAdjacent || !prevJoker))
          options.push("joker");
        for (const source of options) {
          const card = take(pool, source, rank, suit);
          placed.push(card);
          yield* fill(
            i + 1,
            jokers + (source === "joker" ? 1 : 0),
            naturals + (source === "joker" ? 0 : 1),
          );
          placed.pop();
          give(pool, card);
        }
      }
      yield* fill(0, 0, 0);
    }
  }
}

// ── Whole-hand pruning ────────────────────────────────────────────────────────

/** Could a natural of this rank still be in some set, using only what's left? */
function setPossible(pool: Pool, rank: Rank, min: number, rules: MeldRules): boolean {
  const counts = SUITS.map((s) => available(pool, s, rank));
  const naturals = rules.duplicatesInSets
    ? counts.reduce((a, b) => a + b, 0)
    : counts.filter((n) => n > 0).length;
  const jokers = Math.min(pool.jokers.length, rules.maxJokersPerSet ?? Number.POSITIVE_INFINITY);
  return naturals >= Math.max(1, rules.minNatural) && naturals + jokers >= min;
}

/** Could this natural still be in some run of `min`..`min + 3` cards, using only what's left? */
function runPossible(pool: Pool, suit: Suit, rank: Rank, min: number, rules: MeldRules): boolean {
  const lo = rules.aceLow ? 1 : 2;
  const hi = rules.aceHigh ? 14 : 13;
  const maxJ = Math.min(pool.jokers.length, rules.maxJokersPerRun ?? Number.POSITIVE_INFINITY);
  const positions = rank === 1 ? [1, 14].filter((r) => r >= lo && r <= hi) : [rank];
  for (const at of positions)
    for (let length = min; length <= min + 3; length++)
      for (
        let start = Math.max(lo, at - length + 1);
        start <= at && start + length - 1 <= hi;
        start++
      ) {
        let jokers = 0;
        let naturals = 0;
        let ok = true;
        let prevJoker = false;
        for (let r = start; r < start + length && ok; r++) {
          if (available(pool, suit, rankAt(r)) > 0) {
            naturals++;
            prevJoker = false;
          } else {
            jokers++;
            ok = jokers <= maxJ && (rules.jokersAdjacent || !prevJoker);
            prevJoker = true;
          }
        }
        if (ok && naturals >= Math.max(1, rules.minNatural)) return true;
      }
  return false;
}

/**
 * A quick necessary condition when all but `leave` cards must be used: at
 * most `leave` natural cards may fit in no meld of a kind the remaining parts
 * allow (counting only the cards left, ignoring that melds compete for
 * them), and the melds must be able to hold all but `leave` of the cards.
 * Skipped with missing cards. With wrapping runs only sets are checked card
 * by card (any card might fit a wrapping run); the capacity bound still holds.
 */
function allCoverable(
  pool: Pool,
  parts: readonly ContractPart[],
  rules: MeldRules,
  leave: number,
): boolean {
  if (pool.phantoms > 0) return true;
  const setMin = Math.min(...parts.filter((p) => p.kind === "set").map((p) => p.min));
  const runMin = Math.min(...parts.filter((p) => p.kind === "run").map((p) => p.min));
  const hasRuns = Number.isFinite(runMin);
  let stranded = 0;
  for (const [key, ids] of pool.naturals) {
    if (ids.length === 0) continue;
    const suit = key[0] as Suit;
    const rank = Number(key.slice(1)) as Rank;
    if (Number.isFinite(setMin) && setPossible(pool, rank, setMin, rules)) continue;
    if (hasRuns && (rules.wrap || runPossible(pool, suit, rank, runMin, rules))) continue;
    stranded += ids.length;
    if (stranded > leave) return false;
  }
  // Jokers need a meld too, but any meld can take one when the limits allow; leave that to the search.
  return remaining(pool) - leave <= capacity(pool, parts, rules);
}

/**
 * The most cards the parts could hold between them: a set at most all
 * naturals of one rank plus its jokers, a run at most one card per rank
 * position of a suit (an ace at both ends) plus its jokers. A loose bound.
 */
function capacity(pool: Pool, parts: readonly ContractPart[], rules: MeldRules): number {
  let bestSet = 0;
  for (const rank of RANKS) {
    const counts = SUITS.map((s) => available(pool, s, rank));
    const n = rules.duplicatesInSets
      ? counts.reduce((a, b) => a + b, 0)
      : counts.filter((c) => c > 0).length;
    bestSet = Math.max(bestSet, n);
  }
  let bestRun = 0;
  for (const suit of SUITS) {
    let n = RANKS.filter((r) => available(pool, suit, r) > 0).length;
    if (rules.aceLow && rules.aceHigh && available(pool, suit, 1) > 0) n++;
    bestRun = Math.max(bestRun, n);
  }
  const jokers = pool.jokers.length;
  const setJ = Math.min(jokers, rules.maxJokersPerSet ?? Number.POSITIVE_INFINITY);
  const runJ = Math.min(jokers, rules.maxJokersPerRun ?? Number.POSITIVE_INFINITY);
  return parts.reduce((sum, p) => sum + (p.kind === "set" ? bestSet + setJ : bestRun + runJ), 0);
}

// ── Search ────────────────────────────────────────────────────────────────────

/**
 * When the hand need not be used up, a meld longer than this is never
 * needed: any valid larger meld can be shrunk to a valid one with fewer cards
 * (the dropped cards simply stay in hand). Dropping a joker, or an end joker
 * of a run, always keeps a meld valid; dropping a natural (a run's end card)
 * keeps it valid unless it has exactly the minimum number of naturals. So the
 * only melds that can't be shrunk have exactly `minNatural` naturals: a set
 * of that many naturals and no joker, or a run of those naturals plus at most
 * all the jokers (and missing cards) available.
 */
function shrinkBound(part: ContractPart, rules: MeldRules, wild: number): number {
  const m = Math.max(1, rules.minNatural);
  return part.kind === "set" ? Math.max(part.min, m) : Math.max(part.min, m + wild);
}

function search(
  hand: readonly Card[],
  contract: Contract,
  rules: MeldRules,
  phantoms: number,
): ContractSolution | null {
  const pool = poolOf(hand, phantoms);
  const total = hand.length + phantoms;
  const melds: Meld[] = [];
  const usedSuits = new Set<Suit>();
  const parts = contract.parts;
  const leave = leaveOf(contract);
  // How many cards the parts still to come need at least.
  const need = parts.map((_, i) => parts.slice(i).reduce((n, p) => n + p.min, 0));

  // Positions already known to fail (same part, same cards left, same suits used).
  const failed = new Set<string>();
  const signature = (i: number, lower: number) =>
    [
      i,
      lower,
      [...pool.naturals]
        .filter(([, ids]) => ids.length > 0)
        .map(([k, ids]) => `${k}x${ids.length}`)
        .sort()
        .join(","),
      pool.jokers.length,
      pool.phantoms,
      [...usedSuits].sort().join(""),
    ].join("|");

  const solve = (i: number): boolean => {
    if (i === parts.length) return leave === null || remaining(pool) === leave;
    const part = parts[i] as ContractPart;
    // Identical consecutive parts are interchangeable: search them in one
    // order only (sets by rank, runs by suit).
    const prevPart = parts[i - 1];
    const prevMeld = melds[i - 1];
    const same = prevPart !== undefined && prevPart.kind === part.kind && prevPart.min === part.min;
    const lower =
      !same || !prevMeld
        ? 0
        : prevMeld.kind === "set"
          ? prevMeld.rank
          : SUITS.indexOf(prevMeld.suit);
    const key = signature(i, lower);
    if (failed.has(key)) return false;
    if (leave !== null && !allCoverable(pool, parts.slice(i), rules, leave)) {
      failed.add(key);
      return false;
    }
    const found = solveFrom(i, part, lower);
    if (!found) failed.add(key);
    return found;
  };

  const solveFrom = (i: number, part: ContractPart, lower: number): boolean => {
    const left = remaining(pool) + pool.phantoms;
    if (left < (need[i] ?? 0)) return false;
    // Each meld may grow up to what's left after the later parts' minimums (and the cards to leave).
    let max = left - (need[i + 1] ?? 0) - (leave ?? 0);
    // Bigger melds are never needed unless the hand must be used up (see shrinkBound).
    if (leave === null)
      max = Math.min(max, shrinkBound(part, rules, pool.jokers.length + pool.phantoms));
    if (part.kind === "set") {
      for (const rank of RANKS.filter((r) => r >= lower))
        for (const meld of sets(pool, rank, part.min, max, rules)) {
          melds.push(meld);
          if (solve(i + 1)) return true;
          melds.pop();
        }
      return false;
    }
    for (const suit of SUITS.slice(lower)) {
      if (contract.runsDistinctSuits && usedSuits.has(suit)) continue;
      usedSuits.add(suit);
      for (const meld of runs(pool, suit, part.min, max, rules)) {
        melds.push(meld);
        if (solve(i + 1)) {
          usedSuits.delete(suit);
          return true;
        }
        melds.pop();
      }
      usedSuits.delete(suit);
    }
    return false;
  };

  if (total < (need[0] ?? 0) || !solve(0)) return null;
  // The pool is restored after the search; the solution's melds hold the taken IDs.
  const taken = new Set(melds.flatMap((m) => m.cards.map((c) => c.id)));
  return {
    melds: melds.map((m) => JSON.parse(JSON.stringify(m))),
    unused: hand.map((c) => c.id).filter((id) => !taken.has(id)),
  };
}

/** Melds from `hand` that satisfy `contract`, or null if the hand can't. */
export function findContract(
  hand: readonly Card[],
  contract: Contract,
  rules: MeldRules,
): ContractSolution | null {
  return search(hand, contract, rules, 0);
}

/**
 * The fewest cards the hand lacks for the contract (searching up to
 * `maxMissing`), with a solution in which the lacking cards appear as
 * `missing` placeholders and `unused` lists cards that don't help. Null if
 * more than `maxMissing` cards are missing. Only cards that go into melds
 * count as missing: with `leaveExactly` > 0, too few spare cards is no
 * solution at all.
 */
export function missingCards(
  hand: readonly Card[],
  contract: Contract,
  rules: MeldRules,
  maxMissing = 4,
): MissingResult | null {
  for (let k = 0; k <= maxMissing; k++) {
    const solution = search(hand, contract, rules, k);
    if (solution) return { ...solution, missing: k };
  }
  return null;
}
