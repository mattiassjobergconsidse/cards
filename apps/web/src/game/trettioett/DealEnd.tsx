/**
 * The end of a 31 deal (PLAN.md Phase 14e): why it ended (a knock, a 31, an
 * empty stock), every hand face up with its value, who lost points and who
 * is out. Closes on a tap or by itself; the next deal has begun underneath.
 */
import type { PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useState } from "react";
import { Card } from "../../cards/Card";
import { cardName } from "../../cards/names";
import { Button } from "../../components/ui";
import { type StringKey, useT } from "../../i18n";
import { ROUND_END_SECONDS } from "../hollywood/RoundEnd";
import { type DealSummary, valueText } from "./model";

export function DealEnd({
  summary,
  names,
  me,
  onClose,
  autoClose = true,
  cardSize = 34,
}: {
  summary: DealSummary;
  names: (p: PlayerId) => string;
  me: PlayerId | null;
  onClose?: () => void;
  autoClose?: boolean;
  cardSize?: number;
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
  const first = summary.thirtyOne[0] ?? summary.knocker;
  const reason =
    summary.reason === "stockOut"
      ? t("tt.reason.stockOut")
      : t(`tt.reason.${summary.reason}` as StringKey, { name: first ? names(first) : "" });
  return (
    <section
      aria-label={t("tt.dealOver", { round: summary.round })}
      data-testid="round-end"
      className="rail-panel flex flex-col gap-3 p-4 text-cream-100"
    >
      <h2 className="m-0 font-display text-2xl font-normal text-brass-400">
        {t("tt.dealOver", { round: summary.round })}
      </h2>
      <p className="m-0 font-ui text-base font-bold" role="status" data-testid="deal-reason">
        {reason}
      </p>
      {summary.replay ? <p className="m-0 font-ui text-sm">{t("tt.replay")}</p> : null}
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {summary.players.map((p) => {
          const out = summary.out.includes(p.id);
          return (
            <li
              key={p.id}
              className={`flex items-center gap-3 rounded-xl px-3 py-1.5 font-ui text-sm ${p.lost > 0 ? "bg-red-900/30" : "bg-cream-100/5"}`}
              data-testid="deal-row"
            >
              <span className={`w-20 truncate ${p.id === me ? "font-bold" : ""}`}>
                {names(p.id)}
              </span>
              <span
                className="flex gap-1"
                role="img"
                aria-label={p.cards.map((f) => cardName(t, f)).join(", ")}
              >
                {p.cards.map((f) => (
                  <Card key={cardName(t, f)} face={f} size={cardSize} decorative />
                ))}
              </span>
              <span className="tabular-nums">
                {t("tt.row.value", { value: valueText(p.value) })}
              </span>
              <span className="ml-auto font-bold tabular-nums">
                {out
                  ? t("tt.row.out")
                  : p.lost > 0
                    ? t("tt.row.lost", { count: p.lost })
                    : t("tt.row.safe")}
              </span>
            </li>
          );
        })}
      </ul>
      {onClose ? (
        <div className="flex items-center gap-3">
          <Button onClick={onClose}>{t("tt.nextDeal")}</Button>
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
