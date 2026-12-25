/** #/rules — every game's rules in brief, contract table and card points (PLAN.md Phase 11; brew's). */
import type { ReactNode } from "react";
import { ContractTable, PointsTable, QuickReference } from "../help/Help";
import { useT } from "../i18n";
import { href } from "../router";
import { GAMES_WITH_RULES } from "../rules/quickRef";
import { Shell } from "./Shell";

export function RulesPage(): ReactNode {
  const { t } = useT();
  return (
    <Shell>
      <h2 className="m-0 font-display text-4xl font-normal text-cream-100">
        {t("help.pageTitle")}
      </h2>
      {GAMES_WITH_RULES.map((game) => (
        <article
          key={game}
          aria-labelledby={`game-${game}`}
          className="rail-panel flex flex-col gap-5 p-5 sm:p-6"
        >
          <h2 id={`game-${game}`} className="m-0 font-display text-3xl font-normal text-cream-100">
            {t(`game.${game}.name` as Parameters<typeof t>[0])}
          </h2>
          <QuickReference game={game} />
          <ContractTable game={game} />
          <PointsTable game={game} />
        </article>
      ))}
      <a href={href("home")} className="font-ui font-bold text-brass-400">
        {t("app.toHome")}
      </a>
    </Shell>
  );
}
