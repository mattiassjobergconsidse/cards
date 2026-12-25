/**
 * The end of a Skitgubbe game (PLAN.md Phase 14): the finishing order, the
 * skitgubbe, and *Spela igen* for the host (back to the lobby with the same
 * players and settings), like Hollywood's end screen.
 */
import type { PlayerId } from "@cards/engine";
import type { ReactNode } from "react";
import { Button } from "../../components/ui";
import { useT } from "../../i18n";
import { href } from "../../router";
import type { Table } from "./model";
import { placeLabel } from "./SkitgubbeTable";

export function EndScreen({
  table,
  me,
  names,
  isHost,
  onPlayAgain,
}: {
  table: Table;
  me: PlayerId | null;
  names: (p: PlayerId) => string;
  isHost: boolean;
  onPlayAgain: () => void;
}): ReactNode {
  const { t } = useT();
  const ranked = [...table.seats].sort((a, b) => (a.place ?? 9) - (b.place ?? 9));
  return (
    <section className="rail-panel flex flex-col gap-3 p-4 text-cream-100" data-testid="end-screen">
      <h2 className="m-0 font-display text-3xl font-normal text-brass-400">{t("end.title")}</h2>
      <ol className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t("end.title")}>
        {ranked.map((s) => {
          const loser = s.id === table.skitgubbe;
          return (
            <li
              key={s.id}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 font-ui text-lg ${s.place === 1 ? "bg-brass-400 text-felt-950" : "bg-cream-100/5"}`}
            >
              <span className="w-10 font-bold">{placeLabel(t, s.place ?? ranked.length)}</span>
              <span className={`flex-1 truncate ${s.id === me ? "font-bold" : ""}`}>
                {names(s.id)}
              </span>
              {loser ? (
                <span className="rounded-full bg-cream-100/85 px-2 text-sm font-bold text-felt-950">
                  {t("sg.end.skitgubbe")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p className="m-0 font-ui text-sm text-cream-300">
        {table.skitgubbe === me ? `${t("sg.end.youLost")} ` : ""}
        {t("sg.end.rule")}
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
  );
}
