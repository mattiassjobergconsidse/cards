/**
 * What happened at the Vändåtta table, in words and sounds (PLAN.md Phase
 * 14b), like the other games' `events.ts`. Only public facts: played cards
 * are face up, and draws say only who drew.
 */
import { asFace, type Suit } from "@cards/cardlib";
import type { GameEvent, Json, PlayerId, PlayerView } from "@cards/engine";
import { cardName, suitName } from "../../cards/names";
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
  const limit = Number((view.extras as Record<string, Json>)["limit"] ?? 100);
  const out: Announcement[] = [];
  for (const e of events) {
    const who = name(e["player"]);
    switch (e.type) {
      case "played": {
        const faces = (Array.isArray(e["cards"]) ? e["cards"] : []).map((f) => asFace(f));
        const cards = faces.map((f) => cardName(t, f)).join(", ");
        const kind = e["kind"];
        const text =
          kind === "eight"
            ? t("va.event.eight", {
                name: who,
                card: cards,
                suit: suitName(t, e["suit"] as Suit),
              })
            : kind === "ace"
              ? t("va.event.ace", { name: who, cards })
              : kind === "joker"
                ? t("va.event.joker", { name: who })
                : t("va.event.played", { name: who, cards });
        out.push({ text, sound: "snap" });
        break;
      }
      case "playAgain":
        out.push({ text: t("va.event.playAgain", { name: who }), sound: null });
        break;
      case "called":
        out.push({
          text: t("va.event.called", {
            name: who,
            call: e["call"] === "varning" ? "Varning" : "Lappen",
          }),
          sound: null,
        });
        break;
      case "forgot":
        out.push({
          text: t(e["penalty"] === "drawThree" ? "va.event.forgotThree" : "va.event.forgot", {
            name: who,
            call: String(e["call"] ?? "lappen"),
          }),
          sound: null,
        });
        break;
      case "drew":
        out.push({ text: t("va.event.drew", { name: who }), sound: "draw" });
        break;
      case "passed":
        out.push({ text: t("va.event.passed", { name: who }), sound: null });
        break;
      case "reshuffled":
        out.push({ text: t("va.event.reshuffled"), sound: "shuffle" });
        break;
      case "wentOut":
        out.push({ text: t("va.event.wentOut", { name: who }), sound: "goOut" });
        break;
      case "stuck":
        out.push({ text: t("va.event.stuck"), sound: null });
        break;
      case "firstCardBack":
        out.push({ text: t("va.event.firstBack"), sound: null });
        break;
      case "firstAce":
        out.push({ text: t("va.event.firstAce"), sound: "draw" });
        break;
      case "playerEliminated":
        out.push({ text: t("va.event.eliminated", { name: who, limit }), sound: null });
        break;
      case "turnChanged":
        if (me !== null && e["player"] === me) out.push({ text: t("event.yourTurn"), sound: null });
        break;
    }
  }
  return out.map((a) => ({ ...a, text: capitalize(a.text) }));
}
