/**
 * The end of a Byggkasino pack (PLAN.md Phase 14f): what each player (or
 * partnership) took — cards, spades, aces, the casinos, sweeps, the last take
 * — the points, and the score sheet. Closes on a tap or by itself.
 */
import type { PlayerId, RoundResult } from "@cards/engine";
import { type ReactNode, useEffect, useState } from "react";
import { ScoreSheet } from "../../cards/ScoreSheet";
import { Button } from "../../components/ui";
import { type Translate, useT } from "../../i18n";
import { ROUND_END_SECONDS } from "../hollywood/RoundEnd";
import type { PackSummary, Table } from "./model";

/** A side's name: one player, or "A och B". */
export const sideName = (
  t: Translate,
  names: (p: PlayerId) => string,
  players: readonly PlayerId[],
) =>
  players.length === 2
    ? t("bk.and", { a: names(players[0] as PlayerId), b: names(players[1] as PlayerId) })
    : names(players[0] as PlayerId);

export function PackTable({
  summary,
  names,
}: {
  summary: PackSummary;
  names: (p: PlayerId) => string;
}): ReactNode {
  const { t } = useT();
  const yes = (b: boolean) => (b ? "✓" : "–");
  const rows: [string, (s: PackSummary["sides"][number]) => string | number][] = [
    [t("bk.row.cards"), (s) => s.cards],
    [t("bk.row.spades"), (s) => s.spades],
    [t("bk.row.aces"), (s) => s.aces],
    [t("bk.row.big"), (s) => yes(s.bigCasino)],
    [t("bk.row.little"), (s) => yes(s.littleCasino)],
    [t("bk.row.sweeps"), (s) => s.sweeps],
    [t("bk.row.last"), (s) => yes(s.last)],
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse font-ui text-sm" data-testid="pack-table">
        <thead>
          <tr>
            <th scope="col" className="px-2 py-1 text-left" />
            {summary.sides.map((s) => (
              <th key={s.players.join()} scope="col" className="px-2 py-1 text-right">
                {sideName(t, names, s.players)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row" className="px-2 py-1 text-left font-normal">
                {label}
              </th>
              {summary.sides.map((s) => (
                <td key={s.players.join()} className="px-2 py-1 text-right tabular-nums">
                  {value(s)}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row" className="px-2 py-1 text-left">
              {t("bk.row.points")}
            </th>
            {summary.sides.map((s) => (
              <td key={s.players.join()} className="px-2 py-1 text-right font-bold tabular-nums">
                {s.points}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function PackEnd({
  summary,
  table,
  results,
  names,
  onClose,
  autoClose = true,
}: {
  summary: PackSummary;
  table: Table;
  results: readonly RoundResult[];
  names: (p: PlayerId) => string;
  onClose?: () => void;
  autoClose?: boolean;
}): ReactNode {
  const { t } = useT();
  const [left, setLeft] = useState(ROUND_END_SECONDS);
  useEffect(() => {
    if (!autoClose || !onClose) return;
    const timer = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [autoClose, onClose]);
  useEffect(() => {
    if (left <= 0) onClose?.();
  }, [left, onClose]);
  return (
    <section
      aria-label={t("bk.packOver", { round: summary.round })}
      data-testid="round-end"
      className="rail-panel flex flex-col gap-3 p-4 text-cream-100"
    >
      <h2 className="m-0 font-display text-2xl font-normal text-brass-400">
        {t("bk.packOver", { round: summary.round })}
      </h2>
      <PackTable summary={summary} names={names} />
      <ScoreSheet
        players={table.seats.map((s) => ({ id: s.id, name: names(s.id) }))}
        rounds={results.length}
        points={results.map((r) => r.points)}
        lowWins={false}
        roundLabel={t("bk.packShort")}
      />
      {onClose ? (
        <div className="flex items-center gap-3">
          <Button onClick={onClose}>{t("bk.nextPack")}</Button>
          {autoClose ? (
            <span className="font-ui text-sm text-cream-300" aria-live="off">
              {t("round.autoContinue", { seconds: Math.max(0, left) })}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
