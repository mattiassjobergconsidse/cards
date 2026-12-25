/**
 * The end of the game (PLAN.md Phase 10): the ranking (lowest total wins;
 * how ties were settled), the last round, the score sheet, and *Spela igen*
 * for the host, which takes everyone back to the lobby with the same
 * players and settings.
 */
import type { Json, PlayerId, PlayerView } from "@cards/engine";
import type { ReactNode } from "react";
import { ScoreSheet } from "../../cards/ScoreSheet";
import { Button } from "../../components/ui";
import { type StringKey, useT } from "../../i18n";
import { href } from "../../router";
import { lastRoundOf, placesOf } from "./model";
import { RoundEnd } from "./RoundEnd";

export function EndScreen({
  view,
  me,
  names,
  isHost,
  onPlayAgain,
}: {
  view: PlayerView;
  me: PlayerId | null;
  names: (p: PlayerId) => string;
  isHost: boolean;
  onPlayAgain: () => void;
}): ReactNode {
  const { t } = useT();
  const places = placesOf(view);
  const ranked = [...view.seatOrder].sort((a, b) => (places.get(a) ?? 9) - (places.get(b) ?? 9));
  const tieBreak = (view.houseRules as Record<string, Json>)["tieBreak"];
  const last = lastRoundOf(view);
  return (
    <div className="flex flex-col gap-3" data-testid="end-screen">
      <section className="rail-panel flex flex-col gap-3 p-4 text-cream-100">
        <h2 className="m-0 font-display text-3xl font-normal text-brass-400">{t("end.title")}</h2>
        <ol className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t("end.title")}>
          {ranked.map((p) => {
            const place = places.get(p) ?? ranked.length;
            return (
              <li
                key={p}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 font-ui text-lg ${place === 1 ? "bg-brass-400 text-felt-950" : "bg-cream-100/5"}`}
              >
                <span className="w-10 font-bold">
                  {t(`end.place.${Math.min(place, 6)}` as StringKey)}
                </span>
                <span className={`flex-1 truncate ${p === me ? "font-bold" : ""}`}>{names(p)}</span>
                <span className="font-bold tabular-nums">
                  {t("end.points", { score: view.players[p]?.score ?? 0 })}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="m-0 font-ui text-sm text-cream-300">
          {t("end.lowWins")} {t(tieBreak === "lastRounds" ? "end.tieLastRounds" : "end.tieShared")}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {isHost ? (
            <Button onClick={onPlayAgain}>{t("end.playAgain")}</Button>
          ) : (
            <p className="m-0 font-ui text-sm">{t("end.waitHost")}</p>
          )}
          <a href={href("history")} className="font-ui font-bold text-brass-400">
            {t("history.link")}
          </a>
          <a href={href("home")} className="font-ui font-bold text-brass-400">
            {t("app.toHome")}
          </a>
        </div>
        <p className="m-0 font-ui text-xs text-cream-300">{t("end.saved")}</p>
      </section>
      {last ? <RoundEnd summary={last} names={names} me={me} next={null} /> : null}
      <section className="rail-panel p-3">
        <ScoreSheet
          players={view.seatOrder.map((id) => ({ id, name: view.players[id]?.name ?? id }))}
          rounds={view.rounds ?? view.results.length}
          points={view.results.map((r) => r.points)}
        />
      </section>
    </div>
  );
}
