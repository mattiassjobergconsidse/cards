/**
 * The score sheet (PLAN.md Phase 8): penalty points per round and the
 * totals, lowest first in Hollywood; the leader is marked. Rounds not played
 * yet stay empty.
 */
import type { ReactNode } from "react";
import { useT } from "../i18n";

export function ScoreSheet({
  players,
  rounds,
  points,
  lowWins = true,
  roundLabel,
  rowLabels,
  zeroText,
}: {
  players: readonly { readonly id: string; readonly name: string }[];
  rounds: number;
  /** Points per finished round, in round order: points[r][playerId]. */
  points: readonly Readonly<Record<string, number>>[];
  lowWins?: boolean;
  /** The first column's heading, for games whose rounds are called something else (a deal). */
  roundLabel?: string;
  /** Each row's label instead of its number (Plump: the cards in that deal). */
  rowLabels?: readonly (string | number)[];
  /** Shown instead of a 0 (Plump: a missed bid is a "plump"). */
  zeroText?: string;
}): ReactNode {
  const { t } = useT();
  const total = (id: string) => points.reduce((s, r) => s + (r[id] ?? 0), 0);
  const totals = players.map((p) => total(p.id));
  const best = points.length > 0 ? (lowWins ? Math.min(...totals) : Math.max(...totals)) : null;
  return (
    <div className="overflow-x-auto">
      <table
        className="score-sheet w-full border-collapse font-ui text-sm"
        data-testid="score-sheet"
      >
        <caption className="sr-only">{t("score.caption")}</caption>
        <thead>
          <tr>
            <th scope="col" className="px-2 py-1 text-left">
              {roundLabel ?? t("score.round")}
            </th>
            {players.map((p) => (
              <th key={p.id} scope="col" className="max-w-20 truncate px-2 py-1 text-right">
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rounds }, (_, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rounds are positions
            <tr key={r}>
              <th scope="row" className="px-2 py-1 text-left font-normal">
                {rowLabels?.[r] ?? r + 1}
              </th>
              {players.map((p) => {
                const v = points[r]?.[p.id];
                return (
                  <td
                    key={p.id}
                    className={`px-2 py-1 text-right tabular-nums ${v === 0 ? "font-bold" : ""}`}
                  >
                    {v === undefined ? "" : v === 0 && zeroText ? zeroText : v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="px-2 py-1 text-left">
              {t("score.total")}
            </th>
            {players.map((p, i) => (
              <td
                key={p.id}
                className={`px-2 py-1 text-right font-bold tabular-nums ${totals[i] === best ? "score-best" : ""}`}
              >
                {totals[i]}
                {totals[i] === best ? (
                  <span className="sr-only"> ({t("score.leading")})</span>
                ) : null}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
