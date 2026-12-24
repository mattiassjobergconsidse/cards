/**
 * Every house rule of the chosen game with a one-line explanation, generated
 * from the game module's metadata (PLAN.md Phase 7); the standard choice is
 * marked. The host edits them (and can reset all to standard); players see
 * them read-only. Ported from brew.
 */
import type { Json } from "@cards/engine";
import type { ReactNode } from "react";
import { Button, selectClass } from "../components/ui";
import { listedRules } from "../games";
import { useT } from "../i18n";
import {
  changedRules,
  decodeChoice,
  encodeChoice,
  isStandard,
  ruleHelp,
  ruleTitle,
  ruleValue,
  valueLabel,
  withoutRules,
  withRule,
} from "./model";

export function HouseRulesPanel({
  game,
  rules,
  editable,
  onChange,
}: {
  game: string;
  rules: Readonly<Record<string, Json>>;
  editable: boolean;
  onChange?: (rules: Readonly<Record<string, Json>>) => void;
}): ReactNode {
  const { t } = useT();
  const listed = listedRules(game);
  const changed = changedRules(game, rules, listed);
  if (listed.length === 0) return null;
  return (
    <details className="rail-panel group p-5 sm:p-6" data-testid="house-rules">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
        <span className="font-display text-2xl text-cream-100">{t("rules.title")}</span>
        <span className="font-ui text-base text-cream-300">
          {changed.length === 0
            ? t("rules.allStandard")
            : t("rules.changed", { count: changed.length })}
          <span
            aria-hidden
            className="ml-2 inline-block transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </span>
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        <p className="m-0 font-body text-base text-cream-300">{t("rules.intro")}</p>
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {listed.map((meta) => {
            const value = ruleValue(rules, meta);
            const title = ruleTitle(t, game, meta);
            return (
              <li key={meta.key} className="flex flex-col gap-1 border-b border-cream-100/15 pb-3">
                <span className="font-ui text-base font-bold text-cream-100">{title}</span>
                <span className="font-body text-base text-cream-300">
                  {ruleHelp(t, game, meta)}
                </span>
                {editable ? (
                  <select
                    aria-label={title}
                    className={`${selectClass} self-start`}
                    value={encodeChoice(value)}
                    onChange={(e) =>
                      onChange?.(withRule(rules, meta, decodeChoice(e.target.value)))
                    }
                  >
                    {meta.values.map((choice) => (
                      <option key={encodeChoice(choice)} value={encodeChoice(choice)}>
                        {valueLabel(t, game, meta, choice)}
                        {isStandard(meta, choice) ? ` (${t("rules.standard")})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="flex items-center gap-2 font-ui text-base font-bold text-cream-100">
                    {valueLabel(t, game, meta, value)}
                    {isStandard(meta, value) ? (
                      <span className="rounded bg-felt-500 px-2 text-xs font-bold tracking-wide text-cream-100 uppercase">
                        {t("rules.standard")}
                      </span>
                    ) : null}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {editable ? (
          <Button
            variant="secondary"
            disabled={changed.length === 0}
            onClick={() => onChange?.(withoutRules(rules, listed))}
            className="self-start"
          >
            {t("rules.reset")}
          </Button>
        ) : null}
      </div>
    </details>
  );
}
