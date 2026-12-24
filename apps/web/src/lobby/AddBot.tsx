/**
 * "Add a computer player" (ported from brew), for the host only: computer
 * players never take seats by themselves. Each one is run by the host's
 * device; remove it like any player (✕).
 */
import { BOT_LEVELS, type BotLevel, type LobbyChange, type LobbyPlayer } from "@cards/protocol";
import { type ReactNode, useId, useState } from "react";
import { Button, labelClass, selectClass } from "../components/ui";
import { type StringKey, useT } from "../i18n";

/** The next computer player's name: "Dator 1", "Dator 2" … (unique in the room). */
export function botName(base: string, players: readonly LobbyPlayer[]): string {
  for (let n = 1; ; n++) {
    const name = `${base} ${n}`;
    if (!players.some((p) => p.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return name;
  }
}

export function AddBot({
  players,
  max,
  onAdd,
}: {
  players: readonly LobbyPlayer[];
  max: number;
  onAdd: (change: LobbyChange) => void;
}): ReactNode {
  const { t } = useT();
  const id = useId();
  const [level, setLevel] = useState<BotLevel>("normal");
  const full = players.length >= max;
  return (
    <div
      className="mt-4 flex flex-col gap-2 border-t border-cream-100/15 pt-3"
      data-testid="add-bot"
    >
      <p className="m-0 font-body text-sm text-cream-300">{t("bots.note")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor={id} className={labelClass}>
          {t("bots.level")}
          <select
            id={id}
            value={level}
            onChange={(e) => setLevel(e.target.value as BotLevel)}
            className={`${selectClass} mt-1 block`}
          >
            {BOT_LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`bots.${l}` as StringKey)}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="secondary"
          disabled={full}
          onClick={() => onAdd({ kind: "addBot", name: botName(t("bots.name"), players), level })}
        >
          {t("bots.add")}
        </Button>
      </div>
      {full ? <p className="m-0 font-ui text-sm text-cream-300">{t("bots.full")}</p> : null}
    </div>
  );
}
