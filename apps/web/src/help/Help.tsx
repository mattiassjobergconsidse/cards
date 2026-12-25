/**
 * The rules in brief, the contract table and the card points (PLAN.md Phase
 * 11): on `#/rules` and in a game, where the help is one tap away (the
 * contract badge or *Regler*). The tables come from the game's data; the
 * texts from `rules/quickRef.ts`. In a game the help also lists the house
 * rules this room changed.
 */
import type { Contract, Rank } from "@cards/cardlib";
import type { Json } from "@cards/engine";
import { HOLLYWOOD_CONTRACTS, HOLLYWOOD_PENALTIES } from "@cards/games";
import type { ReactNode } from "react";
import { contractText } from "../cards/ContractBadge";
import { rankName } from "../cards/names";
import { SettingsPanel } from "../components/SettingsPanel";
import { Button } from "../components/ui";
import { useDialog } from "../components/useDialog";
import { houseRulesOf } from "../games";
import { capitalize, type Translate, useT } from "../i18n";
import { changedRules, ruleTitle, ruleValue, valueLabel } from "../lobby/model";
import { quickRef } from "../rules/quickRef";

/** A game's contracts, one per round (empty for a game without contracts). */
export function contractsOf(game: string): readonly Contract[] {
  return game === "hollywood" ? HOLLYWOOD_CONTRACTS : [];
}

/** Penalty points per kind of card, as table rows, from the game's value table. */
export function pointsOf(t: Translate, game: string): { card: string; points: number }[] {
  if (game !== "hollywood") return [];
  const table = HOLLYWOOD_PENALTIES;
  const rows: { card: string; points: number }[] = [];
  // Group neighbouring ranks with the same value: "2–9", "10–K".
  let from = 1;
  const name = (r: number) => (r >= 2 && r <= 10 ? String(r) : capitalize(rankName(t, r as Rank)));
  for (let r = 1; r <= 13; r++) {
    const v = table.ranks[r as Rank] ?? table.other;
    const next = r < 13 ? (table.ranks[(r + 1) as Rank] ?? table.other) : null;
    if (next === v) continue;
    rows.push({ card: from === r ? name(r) : `${name(from)}–${name(r)}`, points: v });
    from = r + 1;
  }
  rows.push({ card: capitalize(t("card.joker")), points: table.joker });
  return rows;
}

export function ContractTable({ game, current }: { game: string; current?: number }): ReactNode {
  const { t } = useT();
  const contracts = contractsOf(game);
  if (contracts.length === 0) return null;
  return (
    <section aria-labelledby="help-contracts" data-testid="contract-table">
      <h3 id="help-contracts" className="m-0 mb-2 font-display text-xl font-normal text-cream-100">
        {t("help.contracts")}
      </h3>
      <table className="w-full border-collapse font-ui text-base text-cream-100">
        <thead>
          <tr className="text-left text-sm text-cream-300">
            <th scope="col" className="py-1 pr-3 font-bold">
              {t("help.round")}
            </th>
            <th scope="col" className="py-1 pr-3 font-bold">
              {t("help.contract")}
            </th>
            <th scope="col" className="py-1 text-right font-bold">
              {t("help.cards")}
            </th>
          </tr>
        </thead>
        <tbody>
          {contracts.map((c, i) => {
            const round = i + 1;
            const now = round === current;
            return (
              <tr
                key={round}
                aria-current={now ? "step" : undefined}
                className={`border-t border-cream-100/15 ${now ? "bg-brass-400/20 font-bold" : ""}`}
              >
                <td className="py-1.5 pr-3 tabular-nums">{round}</td>
                <td className="py-1.5 pr-3">{contractText(t, c)}</td>
                <td className="py-1.5 text-right tabular-nums">
                  {c.parts.reduce((n, p) => n + p.min, 0)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function PointsTable({ game }: { game: string }): ReactNode {
  const { t } = useT();
  const rows = pointsOf(t, game);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="help-points" data-testid="points-table">
      <h3 id="help-points" className="m-0 mb-2 font-display text-xl font-normal text-cream-100">
        {t("help.points")}
      </h3>
      <table className="border-collapse font-ui text-base text-cream-100">
        <tbody>
          {rows.map((r) => (
            <tr key={r.card} className="border-t border-cream-100/15">
              <th scope="row" className="py-1 pr-6 text-left font-normal">
                {r.card}
              </th>
              <td className="py-1 text-right tabular-nums">{r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function QuickReference({ game }: { game: string }): ReactNode {
  const { t, lang } = useT();
  const sections = quickRef(game, lang);
  return (
    <div className="flex flex-col gap-4" data-testid="quick-ref">
      {sections.map((s) => (
        <section key={s.id} aria-labelledby={`rule-${s.id}`}>
          <h3
            id={`rule-${s.id}`}
            className="m-0 mb-1 font-display text-xl font-normal text-cream-100"
          >
            {s.title}
          </h3>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 font-body text-base text-cream-100">
            {s.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      ))}
      {sections.length === 0 ? <p className="m-0 text-cream-300">{t("help.none")}</p> : null}
    </div>
  );
}

/** The house rules this room changed, with their values. */
export function ChangedRules({
  game,
  rules,
}: {
  game: string;
  rules: Readonly<Record<string, Json>>;
}): ReactNode {
  const { t } = useT();
  const metas = houseRulesOf(game);
  const changed = new Set(changedRules(game, rules, metas));
  return (
    <section aria-labelledby="help-house" data-testid="changed-rules">
      <h3 id="help-house" className="m-0 mb-1 font-display text-xl font-normal text-cream-100">
        {t("help.houseRules")}
      </h3>
      {changed.size === 0 ? (
        <p className="m-0 font-body text-base text-cream-300">{t("help.houseRulesNone")}</p>
      ) : (
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5 font-body text-base text-cream-100">
          {metas
            .filter((m) => changed.has(m.key))
            .map((m) => (
              <li key={m.key}>
                {ruleTitle(t, game, m)}: <b>{valueLabel(t, game, m, ruleValue(rules, m))}</b>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The in-game menu: a modal sheet over the table with the contracts, the
 * card points, this room's house rules, this device's settings (sound,
 * vibration, motion, look) and the rules in brief. Focus moves into it,
 * Escape or *Stäng* closes it, and focus goes back to the button that opened it.
 */
export function HelpSheet({
  game,
  rules,
  round,
  onClose,
  children,
}: {
  game: string;
  rules: Readonly<Record<string, Json>>;
  round: number;
  onClose: () => void;
  /** Added after the settings (the game screen puts the connection diagnostics here). */
  children?: ReactNode;
}): ReactNode {
  const { t } = useT();
  const ref = useDialog<HTMLDivElement>(true, onClose);
  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-felt-950/85 p-2 sm:p-6">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        tabIndex={-1}
        className="rail-panel flex max-h-full w-full max-w-2xl flex-col bg-felt-950 gap-4 overflow-y-auto p-4 outline-none sm:p-6 [&>*]:shrink-0"
        data-testid="help"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="help-title" className="m-0 font-display text-2xl font-normal text-cream-100">
            {t("help.title")}
          </h2>
          <Button variant="secondary" onClick={onClose}>
            {t("help.close")}
          </Button>
        </div>
        <ContractTable game={game} current={round} />
        <PointsTable game={game} />
        <ChangedRules game={game} rules={rules} />
        <SettingsPanel />
        {children}
        <section aria-labelledby="help-rules" className="flex flex-col gap-3">
          <h3 id="help-rules" className="m-0 font-display text-2xl font-normal text-cream-100">
            {t("help.rules")}
          </h3>
          <QuickReference game={game} />
        </section>
      </div>
    </div>
  );
}
