/**
 * The end of a 31 game (PLAN.md Phase 14e): the last player left first with
 * the pot, the others in the order they went out (the same deal shares a
 * place), and *Spela igen* for the host.
 */
import type { PlayerId } from "@cards/engine";
import type { ReactNode } from "react";
import { Button } from "../../components/ui";
import { type StringKey, useT } from "../../i18n";
import { href } from "../../router";
import type { Table } from "./model";

export function EndScreen({
  table,
  ranking,
  me,
  names,
  isHost,
  onPlayAgain,
}: {
  table: Table;
  ranking: readonly (readonly PlayerId[])[];
  me: PlayerId | null;
  names: (p: PlayerId) => string;
  isHost: boolean;
  onPlayAgain: () => void;
}): ReactNode {
  const { t } = useT();
  let place = 1;
  const rows = ranking.flatMap((group) => {
    const at = place;
    place += group.length;
    return group.map((id) => ({ id, place: at }));
  });
  const winner = ranking[0]?.length === 1 ? ranking[0][0] : undefined;
  return (
    <section className="rail-panel flex flex-col gap-3 p-4 text-cream-100" data-testid="end-screen">
      <h2 className="m-0 font-display text-3xl font-normal text-brass-400">{t("end.title")}</h2>
      {winner ? (
        <p className="m-0 font-ui text-lg font-bold" role="status">
          {t("tt.end.pot", { name: names(winner), pot: table.pot })}
        </p>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-1 p-0" aria-label={t("end.title")}>
        {rows.map((r) => (
          <li
            key={r.id}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 font-ui text-lg ${r.place === 1 ? "bg-brass-400 text-felt-950" : "bg-cream-100/5"}`}
          >
            <span className="w-10 font-bold">
              {t(`end.place.${Math.min(r.place, 6)}` as StringKey)}
            </span>
            <span className={`flex-1 truncate ${r.id === me ? "font-bold" : ""}`}>
              {names(r.id)}
            </span>
          </li>
        ))}
      </ol>
      <p className="m-0 font-ui text-sm text-cream-300">{t("tt.end.rule")}</p>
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
