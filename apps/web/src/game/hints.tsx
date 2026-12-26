/**
 * Hints for beginners (PLAN.md Phase 15): with the *Tips* setting on, the
 * table shows what the normal computer player would do now, in words — from
 * the player's own view and legal actions only, so a hint never tells more
 * than the player could see. One describer per game turns the move into a
 * sentence.
 */
import { createBot } from "@cards/bots";
import { asFace, type Suit } from "@cards/cardlib";
import type { Action, ActionDescriptor, Json, PlayerId, PlayerView } from "@cards/engine";
import type { ClientSnapshot } from "@cards/net";
import { type ReactNode, useMemo } from "react";
import { cardName, suitName } from "../cards/names";
import { capitalize, type Translate, useT } from "../i18n";
import { useSetting } from "../settings/settings";

/** Is this a move (not arranging the hand)? */
const isMove = (d: ActionDescriptor) => d.type === "step" || d.type === "commit";

/** What the normal computer player would do now, or null when there is nothing to do. */
export function hintAction(
  view: PlayerView,
  me: PlayerId,
  actions: readonly ActionDescriptor[],
): Action | null {
  const moves = actions.filter(isMove);
  if (moves.length === 0) return null;
  try {
    const bot = createBot(view.game, "normal", `hint:${me}:${view.round}`);
    return bot.decide({ view, player: me, actions: moves });
  } catch {
    return null;
  }
}

/** A card's name by its ID, from any zone this player can see. */
function nameOf(t: Translate, view: PlayerView, id: Json | undefined): string {
  if (typeof id !== "string") return "";
  for (const z of Object.values(view.zones))
    for (const c of z.cards)
      if (c?.id === id && c.face !== null) return cardName(t, asFace(c.face));
  return t("hint.unseen");
}

const list = (t: Translate, view: PlayerView, ids: Json | undefined): string =>
  (Array.isArray(ids) ? ids : []).map((id) => nameOf(t, view, id)).join(", ");

const isObj = (x: Json | undefined): x is Record<string, Json> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** The move in words. */
export function describeHint(t: Translate, view: PlayerView, action: Action): string {
  if (action.type === "commit") {
    const p = action.payload;
    if (typeof p === "number") return t("hint.bid", { n: p });
    if (Array.isArray(p)) return t("hint.pass", { cards: list(t, view, p) });
    return t("hint.ready");
  }
  if (action.type !== "step") return t("hint.ready");
  const p = action.payload;
  const top = (zone: string) => nameOf(t, view, view.zones[zone]?.cards.at(-1)?.id);
  switch (action.name) {
    // Hollywood
    case "takeDiscard":
      return t("hint.takeDiscard", { card: top("discard") });
    case "drawStock":
      return t("hint.drawStock");
    case "meld":
    case "newMeld":
      return t("hint.meld");
    case "layOff":
      return t("hint.layOff", { card: nameOf(t, view, isObj(p) ? p["card"] : undefined) });
    case "swapJoker":
      return t("hint.swapJoker");
    case "endTurn":
      return t("hint.endTurn");
    // Skitgubbe
    case "swap":
      return t("hint.swap", { cards: list(t, view, p) });
    case "ready":
      return t("hint.ready");
    case "playBlind":
      return t("hint.blind");
    case "chance":
      return t("hint.chance");
    case "pickUp":
      return t("hint.pickUp");
    // 31 and Hollywood / Vändåtta draws
    case "draw":
      if (p === "discard") return t("hint.takeDiscard", { card: top("discard") });
      return t("hint.drawStock");
    case "discard":
      return t("hint.discard", { card: nameOf(t, view, p) });
    case "knock":
      return t("hint.knock");
    case "pass":
      return t("hint.passTurn");
    // Plump
    case "bid":
      return t("hint.bid", { n: Number(p ?? 0) });
    // Byggkasino
    case "take":
      return t("hint.take", {
        card: nameOf(t, view, isObj(p) ? p["card"] : undefined),
        count: isObj(p) && Array.isArray(p["items"]) ? p["items"].length : 0,
      });
    case "build":
      return t("hint.build", {
        card: nameOf(t, view, isObj(p) ? p["card"] : undefined),
        value: isObj(p) ? Number(p["value"] ?? 0) : 0,
      });
    case "lay":
      return t("hint.lay", { card: nameOf(t, view, p) });
    case "play": {
      // Vändåtta: {cards, suit, call}; the trick games and Skitgubbe: card IDs.
      if (isObj(p)) {
        let text = t("hint.play", { cards: list(t, view, p["cards"]) });
        if (typeof p["suit"] === "string")
          text += t("hint.suit", { suit: suitName(t, p["suit"] as Suit) });
        if (p["call"] === true) text += t("hint.call");
        return text;
      }
      return t("hint.play", { cards: Array.isArray(p) ? list(t, view, p) : nameOf(t, view, p) });
    }
  }
  return t("hint.ready");
}

/** The hint under the status line, when the *Tips* setting is on and there is a move. */
export function HintLine({ snap }: { snap: ClientSnapshot }): ReactNode {
  const { t } = useT();
  const on = useSetting("hints");
  const view = snap.view;
  const me = snap.seat;
  const text = useMemo(() => {
    if (!on || !view || !me || view.status !== "playing") return null;
    const action = hintAction(view, me, snap.actions);
    return action ? describeHint(t, view, action) : null;
  }, [on, view, me, snap.actions, t]);
  if (!text) return null;
  return (
    <p
      className="m-0 text-center font-ui text-sm text-cream-100"
      data-testid="hint"
      aria-live="polite"
    >
      <span className="mr-1 rounded-full bg-brass-400 px-2 font-bold text-felt-950">
        {t("hint.label")}
      </span>
      {capitalize(text)}
    </p>
  );
}
