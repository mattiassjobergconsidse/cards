/**
 * #/history — past games on this device and stats (PLAN.md Phase 10, ported
 * from brew; Phase 15: per game). A row of game buttons picks "all games" or
 * one game; the stats and the list follow it.
 */
import { type ReactNode, useEffect, useState } from "react";
import { Button, Panel } from "../components/ui";
import {
  clearGames,
  type GameRecord,
  gamesIn,
  hasTotals,
  loadGames,
  statsOf,
} from "../history/history";
import { type StringKey, useT } from "../i18n";
import { href } from "../router";
import { Shell } from "./Shell";

function Stat({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <div className="flex flex-col items-center rounded-xl bg-felt-950/50 px-3 py-2">
      <dt className="font-ui text-sm text-cream-300">{label}</dt>
      <dd className="m-0 font-ui text-2xl font-bold text-cream-100">{value}</dd>
    </div>
  );
}

export function HistoryList({
  games: all,
  initial = null,
}: {
  games: readonly GameRecord[];
  /** The game shown first, or null for all games. */
  initial?: string | null;
}): ReactNode {
  const { t, lang } = useT();
  const kinds = gamesIn(all);
  const [only, setOnly] = useState<string | null>(initial);
  const shown = only !== null && kinds.includes(only) ? only : null;
  const games = shown === null ? all : all.filter((g) => g.game === shown);
  const stats = statsOf(games);
  const locale = lang === "sv" ? "sv-SE" : "en-GB";
  const fmt = (n: number | null, digits = 0) =>
    n === null ? "–" : n.toLocaleString(locale, { maximumFractionDigits: digits });
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  if (all.length === 0)
    return <p className="m-0 font-body text-base text-cream-300">{t("history.empty")}</p>;
  const name = (g: string) => t(`game.${g}.name` as StringKey);
  return (
    <div className="flex flex-col gap-5">
      {kinds.length > 1 ? (
        <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0" data-testid="history-filter">
          <legend className="sr-only">{t("history.filter")}</legend>
          {[null, ...kinds].map((g) => (
            <Button
              key={g ?? "all"}
              variant={shown === g ? "primary" : "secondary"}
              className="min-h-10 px-3 text-base"
              aria-pressed={shown === g}
              onClick={() => setOnly(g)}
            >
              {g === null ? t("history.all") : name(g)}
            </Button>
          ))}
        </fieldset>
      ) : null}
      <section aria-labelledby="stats-title">
        <h2 id="stats-title" className="m-0 mb-2 font-display text-2xl font-normal text-cream-100">
          {shown === null && kinds.length > 1
            ? t("history.stats")
            : t("history.statsFor", { game: name(shown ?? (kinds[0] as string)) })}
        </h2>
        <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label={t("history.played")} value={fmt(stats.played)} />
          <Stat label={t("history.wins")} value={fmt(stats.wins)} />
          <Stat
            label={t("history.winRate")}
            value={stats.played ? `${fmt((100 * stats.wins) / stats.played)} %` : "–"}
          />
          <Stat label={t("history.avgPlace")} value={fmt(stats.averagePlace, 1)} />
          <Stat label={t("history.streak")} value={fmt(stats.streak)} />
          <Stat label={t("history.longestStreak")} value={fmt(stats.longestStreak)} />
          {stats.best !== null ? (
            <>
              <Stat label={t("history.best")} value={fmt(stats.best)} />
              <Stat label={t("history.average")} value={fmt(stats.average, 1)} />
            </>
          ) : null}
        </dl>
      </section>
      <section aria-labelledby="games-title">
        <h2 id="games-title" className="m-0 mb-2 font-display text-2xl font-normal text-cream-100">
          {t("history.title")}
        </h2>
        <ol className="m-0 flex list-none flex-col gap-2 p-0" data-testid="history-games">
          {games.map((g) => (
            <li key={g.id} className="rounded-xl bg-felt-950/50 px-3 py-2">
              <p className="m-0 font-ui text-sm text-cream-300">
                {t("history.game", {
                  game: t(`game.${g.game}.name` as StringKey),
                  date: date(g.finishedAt),
                  players: g.players.length,
                })}
              </p>
              <ul className="m-0 flex list-none flex-col p-0 font-ui text-base text-cream-100">
                {g.players.map((p) => (
                  <li key={p.id} className="flex items-center gap-2">
                    <span className="w-10 font-bold">
                      {t(`end.place.${Math.min(p.place, 6)}` as StringKey)}
                    </span>
                    <span className={`flex-1 ${p.id === g.me ? "font-bold" : ""}`}>
                      {p.name}
                      {p.id === g.me ? ` (${t("history.you")})` : ""}
                      {p.bot ? ` · ${t("bots.name")}` : ""}
                    </span>
                    {hasTotals(g.game) ? (
                      <span className="font-bold tabular-nums">
                        {t("end.points", { score: p.score })}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function HistoryPage(): ReactNode {
  const { t } = useT();
  const [games, setGames] = useState<GameRecord[] | null>(null);
  useEffect(() => {
    void loadGames().then(setGames);
  }, []);
  return (
    <Shell>
      <Panel title={t("history.title")}>
        <p className="m-0 mb-4 font-body text-sm text-cream-300">{t("history.note")}</p>
        {games ? <HistoryList games={games} /> : null}
        {games && games.length > 0 ? (
          <Button
            variant="secondary"
            className="mt-5"
            onClick={() => {
              if (!window.confirm(t("history.clearConfirm"))) return;
              void clearGames().then(() => setGames([]));
            }}
          >
            {t("history.clear")}
          </Button>
        ) : null}
        <a href={href("home")} className="mt-4 inline-block font-ui font-bold text-brass-400">
          {t("app.toHome")}
        </a>
      </Panel>
    </Shell>
  );
}
