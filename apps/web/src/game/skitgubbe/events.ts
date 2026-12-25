/**
 * What happened at the Skitgubbe table, in words and sounds (PLAN.md Phase
 * 14), like Hollywood's `events.ts`. Only public facts: every played card is
 * face up on the pile anyway.
 */
import type { Rank } from "@cards/cardlib";
import type { GameEvent, Json, PlayerId, PlayerView } from "@cards/engine";
import { rankName, rankPlural } from "../../cards/names";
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
  const place = (n: Json | undefined) => t(`end.place.${Math.min(Number(n ?? 1), 6)}` as StringKey);
  const loser = events.find((e) => e.type === "skitgubbe")?.["player"];
  const out: Announcement[] = [];
  for (const e of events) {
    const who = name(e["player"]);
    switch (e.type) {
      case "played": {
        const rank = Number(e["rank"]) as Rank;
        const count = Number(e["count"] ?? 1);
        out.push({
          text:
            count === 1
              ? t("sg.event.played", { name: who, rank: rankName(t, rank) })
              : t("sg.event.playedMany", { name: who, count, ranks: rankPlural(t, rank) }),
          sound: "snap",
        });
        break;
      }
      case "burned":
        out.push({
          text:
            e["player"] === null
              ? t("sg.event.burnedStart")
              : t(e["reason"] === "four" ? "sg.event.burnedFour" : "sg.event.burnedTen", {
                  name: who,
                }),
          sound: "shuffle",
        });
        break;
      case "pickedUp":
        out.push({
          text: t("sg.event.pickedUp", { name: who, count: Number(e["count"] ?? 0) }),
          sound: "draw",
        });
        break;
      case "chance":
        out.push({
          text: t(e["ok"] === true ? "sg.event.chanceOk" : "sg.event.chanceFail", { name: who }),
          sound: e["ok"] === true ? "snap" : null,
        });
        break;
      case "blind":
        out.push({
          text: t(e["ok"] === true ? "sg.event.blindOk" : "sg.event.blindFail", { name: who }),
          sound: e["ok"] === true ? "snap" : null,
        });
        break;
      case "playerFinished":
        if (e["player"] !== loser)
          out.push({
            text: t("sg.event.finished", { name: who, place: place(e["place"]) }),
            sound: "goOut",
          });
        break;
      case "skitgubbe":
        out.push({ text: t("sg.event.skitgubbe", { name: who }), sound: null });
        break;
      case "turnChanged":
        if (me !== null && e["player"] === me) out.push({ text: t("event.yourTurn"), sound: null });
        break;
    }
  }
  return out.map((a) => ({ ...a, text: capitalize(a.text) }));
}
