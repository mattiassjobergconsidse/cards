/**
 * What happened at the 31 table, in words and sounds (PLAN.md Phase 14e),
 * like the other games' `events.ts`. Only public facts: a card taken from the
 * pile and every discard are face up; a draw from the stock says only who.
 */
import { asFace } from "@cards/cardlib";
import type { GameEvent, Json, PlayerId, PlayerView } from "@cards/engine";
import { cardName } from "../../cards/names";
import { capitalize, type Translate } from "../../i18n";
import type { Announcement } from "../hollywood/events";

export function announce(
  t: Translate,
  events: readonly GameEvent[],
  view: PlayerView,
  me: PlayerId | null,
): Announcement[] {
  const name = (p: Json | undefined) =>
    typeof p === "string" ? (p === me ? t("lobby.you") : (view.players[p]?.name ?? p)) : "";
  const card = (f: Json | undefined) => (f ? cardName(t, asFace(f)) : "");
  const out: Announcement[] = [];
  for (const e of events) {
    const who = name(e["player"]);
    switch (e.type) {
      case "drew":
        out.push(
          e["from"] === "discard"
            ? {
                text: t("tt.event.drewDiscard", { name: who, card: card(e["card"]) }),
                sound: "draw",
              }
            : { text: t("tt.event.drewStock", { name: who }), sound: "draw" },
        );
        break;
      case "discarded":
        out.push({
          text: t("tt.event.discarded", { name: who, card: card(e["card"]) }),
          sound: "snap",
        });
        break;
      case "knocked":
        out.push({ text: t("tt.event.knocked", { name: who }), sound: "buy" });
        break;
      case "thirtyOne":
        out.push({ text: t("tt.event.thirtyOne", { name: who }), sound: "goOut" });
        break;
      case "stockOut":
        out.push({ text: t("tt.event.stockOut"), sound: null });
        break;
      case "replay":
        out.push({ text: t("tt.event.replay"), sound: "shuffle" });
        break;
      case "playerEliminated":
        out.push({ text: t("tt.event.eliminated", { name: who }), sound: null });
        break;
      case "turnChanged":
        if (me !== null && e["player"] === me) out.push({ text: t("event.yourTurn"), sound: null });
        break;
    }
  }
  return out.map((a) => ({ ...a, text: capitalize(a.text) }));
}
