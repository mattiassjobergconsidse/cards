/**
 * The end of a Hjärter deal (PLAN.md Phase 14c): the points each player took,
 * the moon if someone shot it, and the score sheet so far. Closes on a tap or
 * by itself; the next deal has already begun underneath.
 */
import type { PlayerId, RoundResult } from "@cards/engine";
import { type ReactNode, useEffect, useState } from "react";
import { ScoreSheet } from "../../cards/ScoreSheet";
import { Button } from "../../components/ui";
import { useT } from "../../i18n";
import { ROUND_END_SECONDS } from "../hollywood/RoundEnd";
import type { DealSummary, Table } from "./model";

export function DealEnd({
  summary,
  table,
  results,
  names,
  onClose,
  autoClose = true,
}: {
  summary: DealSummary;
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
      aria-label={t("hj.dealOver", { round: summary.round })}
      data-testid="round-end"
      className="rail-panel flex flex-col gap-3 p-4 text-cream-100"
    >
      <h2 className="m-0 font-display text-2xl font-normal text-brass-400">
        {t("hj.dealOver", { round: summary.round })}
      </h2>
      {summary.moon ? (
        <p className="m-0 font-ui text-base font-bold" role="status">
          {t("hj.moon", { name: names(summary.moon) })}
        </p>
      ) : null}
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {table.seats.map((s) => (
          <li
            key={s.id}
            className="flex items-baseline justify-between rounded-xl bg-cream-100/5 px-3 py-1.5 font-ui text-sm"
          >
            <span className="font-bold">{names(s.id)}</span>
            <span className="text-cream-300">
              {t("hj.dealRow", { taken: summary.taken[s.id] ?? 0 })}
            </span>
            <span className="tabular-nums font-bold">
              {t("round.points", { points: summary.points[s.id] ?? 0 })}
            </span>
          </li>
        ))}
      </ul>
      <ScoreSheet
        players={table.seats.map((s) => ({ id: s.id, name: names(s.id) }))}
        rounds={results.length}
        points={results.map((r) => r.points)}
        roundLabel={t("hj.dealShort")}
      />
      {onClose ? (
        <div className="flex items-center gap-3">
          <Button onClick={onClose}>{t("hj.nextDeal")}</Button>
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
