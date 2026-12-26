/**
 * What happened at the Hjärter table, in words and sounds (PLAN.md Phase
 * 14c). Only public facts: played cards are face up; passed cards are not
 * named.
 */
import { asFace } from "@cards/cardlib";
import type { GameEvent, Json, PlayerId, PlayerView } from "@cards/engine";
import { cardName } from "../../cards/names";
import { capitalize, type StringKey, type Translate } from "../../i18n";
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
        if (e["pass"] === "hold") out.push({ text: t("hj.event.hold"), sound: "shuffle" });
        break;
      case "cardsPassed":
        out.push({
          text: t("hj.event.passed", { dir: t(`hj.dir.${String(e["direction"])}` as StringKey) }),
          sound: "draw",
        });
        break;
      case "played": {
        const cards = (Array.isArray(e["cards"]) ? e["cards"] : [])
          .map((f) => cardName(t, asFace(f)))
          .join(", ");
        out.push({ text: t("hj.event.played", { name: who, cards }), sound: "snap" });
        break;
      }
      case "heartsBroken":
        out.push({ text: t("hj.event.broken"), sound: null });
        break;
      case "trickWon": {
        const points = Number(e["points"] ?? 0);
        out.push({
          text:
            points > 0
              ? t("hj.event.won", { name: who, points })
              : t("hj.event.wonNone", { name: who }),
          sound: null,
        });
        break;
      }
      case "moon":
        out.push({ text: t("hj.event.moon", { name: who }), sound: "goOut" });
        break;
      case "turnChanged":
        if (me !== null && e["player"] === me) out.push({ text: t("event.yourTurn"), sound: null });
        break;
    }
  }
  return out.map((a) => ({ ...a, text: capitalize(a.text) }));
}
