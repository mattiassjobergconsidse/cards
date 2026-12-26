/**
 * What happened at the Byggkasino table, in words and sounds (PLAN.md Phase
 * 14f), like the other games' `events.ts`. Only public facts: the card
 * played, how many were taken, a build's value, a sweep.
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
      case "took": {
        const loose = Array.isArray(e["cards"]) ? e["cards"].length : 0;
        out.push({
          text: t("bk.event.took", { name: who, count: loose + 1, card: card(e["card"]) }),
          sound: "draw",
        });
        break;
      }
      case "built":
        out.push({
          text: t("bk.event.built", { name: who, value: Number(e["value"] ?? 0) }),
          sound: "snap",
        });
        break;
      case "laid":
        out.push({ text: t("bk.event.laid", { name: who, card: card(e["card"]) }), sound: "snap" });
        break;
      case "sweep":
        out.push({ text: t("bk.event.sweep", { name: who }), sound: "goOut" });
        break;
      case "dealt":
        if (e["first"] !== true)
          out.push({
            text: t(e["last"] === true ? "bk.event.lastDeal" : "bk.event.dealt"),
            sound: "deal",
          });
        break;
      case "turnChanged":
        if (me !== null && e["player"] === me) out.push({ text: t("event.yourTurn"), sound: null });
        break;
    }
  }
  return out.map((a) => ({ ...a, text: capitalize(a.text) }));
}
