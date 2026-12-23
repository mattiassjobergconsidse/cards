/**
 * Checking melds a player proposes (R-HW-MELD, R-HW-R6, R-HW-JOKER). Payloads
 * come from the network, so everything is validated: card IDs must be in the
 * player's hand and used once, and layouts must be valid under the house rules.
 */
import {
  type Card,
  type Contract,
  isValidLayout,
  type Meld,
  type MeldRules,
  meldLayouts,
  runLayouts,
  setLayout,
} from "@cards/cardlib";
import { type Json, RuleViolation } from "@cards/engine";

const bad = (message: string): never => {
  throw new RuleViolation("INVALID_PAYLOAD", message);
};

const isObject = (x: Json | undefined): x is { readonly [k: string]: Json } =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * One proposed meld: either a full layout (as `findContract` returns, needed
 * when a joker could mean two things) or `{ cards: [ids], kind? }`, which is
 * accepted when the cards can be laid out only one way.
 */
export function resolveMeld(spec: Json, hand: readonly Card[], rules: MeldRules): Meld {
  if (!isObject(spec)) return bad("a meld must be an object");
  const raw = spec["cards"];
  if (!Array.isArray(raw) || raw.length === 0) return bad("a meld needs cards");
  const ids = raw.map((c) =>
    typeof c === "string" ? c : isObject(c) && typeof c["id"] === "string" ? c["id"] : null,
  );
  if (ids.some((id) => id === null)) return bad("bad card in meld");
  const cards = (ids as string[]).map(
    (id) => hand.find((h) => h.id === id) ?? bad(`card ${id} is not in your hand`),
  );
  if (new Set(ids).size !== ids.length) bad("a card appears twice in a meld");
  const kind = spec["kind"];
  if (kind !== "set" && kind !== "run" && kind !== undefined) bad("meld kind must be set or run");

  // A full layout: validate it as given.
  if (raw.every(isObject) && (kind === "set" || kind === "run")) {
    const layout = spec as unknown as Meld;
    const shapeOk =
      kind === "set"
        ? typeof spec["rank"] === "number"
        : typeof spec["start"] === "number" && typeof spec["suit"] === "string";
    if (!shapeOk || !isValidLayout(layout, cards, rules)) return bad("not a valid meld");
    return JSON.parse(JSON.stringify(layout)) as Meld;
  }
  // Just the cards: they must have exactly one layout of the wanted kind.
  const set = setLayout(cards, rules);
  const options: Meld[] =
    kind === "set"
      ? set
        ? [set]
        : []
      : kind === "run"
        ? runLayouts(cards, rules)
        : meldLayouts(cards, rules);
  if (options.length === 0) return bad("these cards are not a valid meld");
  if (options.length > 1) return bad("ambiguous meld: send the layout (where the joker goes)");
  return options[0] as Meld;
}

/** Parse `{ melds: [...] }`: valid melds using distinct hand cards. */
export function resolveMelds(
  payload: Json | undefined,
  hand: readonly Card[],
  rules: MeldRules,
): Meld[] {
  if (!isObject(payload) || !Array.isArray(payload["melds"]))
    return bad("expected { melds: [...] }");
  const melds = (payload["melds"] as readonly Json[]).map((m) => resolveMeld(m, hand, rules));
  const ids = melds.flatMap((m) => m.cards.map((c) => c.id));
  if (new Set(ids).size !== ids.length) bad("a card is used in two melds");
  return melds;
}

/**
 * Do these melds fulfil the contract? One meld per part (kind and minimum
 * size; exactly the minimum unless `longer`), runs in distinct suits if
 * required; extra melds only if `extra`. Returns false or throws nothing.
 */
export function fulfils(
  melds: readonly Meld[],
  contract: Contract,
  opts: { longer: boolean; extra: boolean },
): boolean {
  const parts = contract.parts;
  if (melds.length < parts.length || (!opts.extra && melds.length !== parts.length)) return false;
  const fits = (m: Meld, i: number) => {
    const part = parts[i];
    return (
      part !== undefined &&
      m.kind === part.kind &&
      m.cards.length >= part.min &&
      (opts.longer || m.cards.length === part.min)
    );
  };
  // Try every assignment of melds to parts (at most a handful).
  const used = new Set<number>();
  const chosen: Meld[] = [];
  const assign = (i: number): boolean => {
    if (i === parts.length) {
      if (!contract.runsDistinctSuits) return true;
      const suits = chosen.flatMap((m) => (m.kind === "run" ? [m.suit] : []));
      return new Set(suits).size === suits.length;
    }
    for (let k = 0; k < melds.length; k++) {
      const m = melds[k] as Meld;
      if (used.has(k) || !fits(m, i)) continue;
      used.add(k);
      chosen.push(m);
      if (assign(i + 1)) return true;
      chosen.pop();
      used.delete(k);
    }
    return false;
  };
  return assign(0);
}
