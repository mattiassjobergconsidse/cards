/**
 * What happened, in words and sounds (PLAN.md Phase 9): the latest events of
 * a state change become short announcements (read out by screen readers) and
 * play the matching sound. Only public facts: card names are given only for
 * cards everyone sees (a bought discard, a laid-off card).
 */
import { asFace } from "@cards/cardlib";
import type { GameEvent, Json, PlayerId, PlayerView } from "@cards/engine";
import { cardName } from "../../cards/names";
import { capitalize, type Translate } from "../../i18n";
import type { SoundName } from "../../sound/sounds";

export interface Announcement {
  readonly text: string;
  readonly sound: SoundName | null;
}

function faceOf(view: PlayerView, id: Json | undefined): ReturnType<typeof asFace> | null {
  if (typeof id !== "string") return null;
  for (const z of Object.values(view.zones))
    for (const c of z.cards) if (c?.id === id) return asFace(c.face);
  return null;
}

export function announce(
  t: Translate,
  events: readonly GameEvent[],
  view: PlayerView,
  me: PlayerId | null,
): Announcement[] {
  const name = (p: Json | undefined) =>
    typeof p === "string" ? (p === me ? t("lobby.you") : (view.players[p]?.name ?? p)) : "";
  const card = (id: Json | undefined) => {
    const f = faceOf(view, id);
    return f ? cardName(t, f) : "";
  };
  const out: Announcement[] = [];
  for (const e of events) {
    switch (e.type) {
      case "bought":
        out.push({
          text: t("event.bought", { name: name(e["player"]), card: card(e["card"]) }),
          sound: "buy",
        });
        break;
      case "buyRefused":
        out.push({ text: t("event.buyRefused", { name: name(e["player"]) }), sound: null });
        break;
      case "melded":
        out.push({ text: t("event.melded", { name: name(e["player"]) }), sound: "snap" });
        break;
      case "laidOff":
        out.push({
          text: t("event.laidOff", { name: name(e["player"]), card: card(e["card"]) }),
          sound: "snap",
        });
        break;
      case "jokerSwapped":
        out.push({ text: t("event.jokerSwapped", { name: name(e["player"]) }), sound: "snap" });
        break;
      case "stockRefilled":
        out.push({ text: t("event.stockRefilled"), sound: "shuffle" });
        break;
      case "wentOut":
        out.push({ text: t("event.wentOut", { name: name(e["player"]) }), sound: "goOut" });
        break;
      case "roundStuck":
        out.push({ text: t("event.roundStuck"), sound: null });
        break;
      case "roundStarted":
        out.push({
          text: t("event.roundStarted", { round: Number(e["round"] ?? view.round) }),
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
