/**
 * The end of a round (PLAN.md Phase 10): who went out, every player's
 * remaining hand with the penalty for each card and the round's points, and
 * the next contract. Closes on a tap or by itself after a while; the next
 * round has already begun underneath, so nobody waits for anybody.
 */
import { type Contract, isJoker } from "@cards/cardlib";
import type { PlayerId } from "@cards/engine";
import { type ReactNode, useEffect, useState } from "react";
import { Card } from "../../cards/Card";
import { contractText } from "../../cards/ContractBadge";
import { cardName } from "../../cards/names";
import { Button } from "../../components/ui";
import { useT } from "../../i18n";
import type { RoundSummary } from "./model";

/** How long the summary stays up by itself. */
export const ROUND_END_SECONDS = 20;

export function RoundEnd({
  summary,
  names,
  me,
  next,
  onClose,
  autoClose = true,
  reveal = false,
  cardSize = 34,
  title,
  continueLabel,
}: {
  summary: RoundSummary;
  names: (p: PlayerId) => string;
  me: PlayerId | null;
  /** The next round's number and contract, or null after the last round. */
  next: { readonly round: number; readonly rounds: number; readonly contract: Contract } | null;
  onClose?: () => void;
  autoClose?: boolean;
  /** Turn the hands face up one card after another (the TV). */
  reveal?: boolean;
  /** Card width (larger on the TV). */
  cardSize?: number;
  /** The heading and the button, for games that call a round something else (Vändåtta: a deal). */
  title?: string;
  continueLabel?: string;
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
  const players = [...summary.players].sort((a, b) => a.points - b.points);
  const heading = title ?? t("round.title", { round: summary.round });
  return (
    <section
      aria-label={heading}
      data-testid="round-end"
      className="rail-panel flex flex-col gap-3 p-4 text-cream-100"
    >
      <h2 className="m-0 font-display text-2xl font-normal text-brass-400">{heading}</h2>
      <p className="m-0 font-ui text-base font-bold" role="status">
        {summary.wentOut
          ? t("round.wentOut", { name: names(summary.wentOut) })
          : t("round.nobodyOut")}
      </p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {players.map((p, row) => (
          <li
            key={p.id}
            className={`flex flex-col gap-1 rounded-xl px-2 py-1.5 ${p.id === me ? "bg-brass-400/15" : "bg-cream-100/5"}`}
            aria-label={t("round.penalty", {
              name: names(p.id),
              count: p.cards.length,
              points: p.points,
            })}
          >
            <span className="flex items-baseline justify-between font-ui text-sm font-bold">
              <span>{names(p.id)}</span>
              <span className="tabular-nums">
                {p.id === summary.wentOut
                  ? t("round.out")
                  : t("round.points", { points: p.points })}
              </span>
            </span>
            {p.cards.length > 0 ? (
              <span className="flex flex-wrap gap-1" aria-hidden>
                {p.cards.map((c, i) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: two decks may hold the same face twice
                    key={i}
                    className={`flex flex-col items-center ${reveal ? "card-reveal" : ""}`}
                    style={reveal ? { animationDelay: `${row * 400 + i * 90}ms` } : undefined}
                    title={cardName(t, c.face)}
                  >
                    <Card face={c.face} size={cardSize} />
                    <span
                      className={`font-ui text-[11px] tabular-nums ${isJoker(c.face) ? "font-bold" : ""}`}
                    >
                      {c.penalty}
                    </span>
                  </span>
                ))}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {next ? (
        <p className="m-0 font-ui text-sm text-cream-300">
          {t("round.next", {
            contract: `${t("contract.round", { round: next.round, rounds: next.rounds })} · ${contractText(t, next.contract)}`,
          })}
        </p>
      ) : null}
      {onClose ? (
        <div className="flex items-center gap-3">
          <Button onClick={onClose}>{continueLabel ?? t("round.continue")}</Button>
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
