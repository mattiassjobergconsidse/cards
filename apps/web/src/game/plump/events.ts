/**
 * What happened at the Plump table, in words and sounds (PLAN.md Phase 14d),
 * like the other games' `events.ts`. Only public facts: bids are said aloud
 * and played cards are face up.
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
  const out: Announcement[] = [];
  for (const e of events) {
    const who = name(e["player"]);
    switch (e.type) {
      case "dealt":
        out.push({ text: t("pl.event.dealt", { cards: Number(e["cards"] ?? 0) }), sound: "deal" });
        break;
      case "bid":
        out.push({
          text: t("pl.event.bid", { name: who, bid: Number(e["bid"] ?? 0) }),
          sound: null,
        });
        break;
      case "bidsEven":
        out.push({ text: t("pl.event.even"), sound: null });
        break;
      case "played":
        out.push({
          text: t("pl.event.played", {
            name: who,
            card: e["card"] ? cardName(t, asFace(e["card"])) : "",
          }),
          sound: "snap",
        });
        break;
      case "trickWon":
        out.push({ text: t("pl.event.won", { name: who }), sound: "draw" });
        break;
      case "plumps": {
        const names = (Array.isArray(e["players"]) ? e["players"] : []).map((p) => name(p));
        out.push({ text: t("pl.event.plumps", { names: names.join(", ") }), sound: null });
        break;
      }
      case "turnChanged":
        if (me !== null && e["player"] === me) out.push({ text: t("event.yourTurn"), sound: null });
        break;
    }
  }
  return out.map((a) => ({ ...a, text: capitalize(a.text) }));
}
