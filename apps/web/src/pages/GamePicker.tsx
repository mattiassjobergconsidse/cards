/**
 * The game picker (PLAN.md Phase 7): every game in the registry with its
 * player range and a one-line description. Choosing one only marks it; the
 * room is made with the name form below.
 */
import type { ReactNode } from "react";
import { Panel } from "../components/ui";
import { GAMES, playerRange } from "../games";
import { type StringKey, useT } from "../i18n";

export function GamePicker({
  chosen,
  onChoose,
}: {
  chosen: string;
  onChoose: (game: string) => void;
}): ReactNode {
  const { t } = useT();
  return (
    <Panel title={t("picker.title")}>
      <div
        role="radiogroup"
        aria-label={t("picker.title")}
        className="flex flex-col gap-3"
        data-testid="game-picker"
      >
        {GAMES.map((g) => {
          const { min, max } = playerRange(g);
          const on = g === chosen;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a styled radio button with a description
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={on}
              data-game={g}
              onClick={() => onChoose(g)}
              className={`flex flex-col gap-1 rounded-xl border-2 px-4 py-3 text-left ${
                on
                  ? "border-brass-400 bg-felt-700/70"
                  : "border-rail-700 bg-felt-950/50 hover:border-brass-700"
              }`}
            >
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-display text-2xl text-cream-100">
                  {t(`game.${g}.name` as StringKey)}
                </span>
                <span className="font-ui text-sm font-bold text-brass-400">
                  {t("game.players", { min, max })}
                  {on ? ` · ${t("picker.chosen")}` : ""}
                </span>
              </span>
              <span className="font-body text-base text-cream-300">
                {t(`game.${g}.blurb` as StringKey)}
              </span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
