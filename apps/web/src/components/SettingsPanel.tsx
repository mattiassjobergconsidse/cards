/**
 * Device settings (ported from brew): language, sound, vibration and less
 * motion. Used on the start page; later also in the game menu and on the TV.
 */
import type { ReactNode } from "react";
import { type StringKey, useT } from "../i18n";
import { lessMotion, type SettingKey, setSetting, useSetting } from "../settings/settings";
import { LanguageSwitch } from "./LanguageSwitch";

function Switch({
  setting,
  label,
  note,
}: {
  setting: SettingKey;
  label: StringKey;
  note?: string | null;
}): ReactNode {
  const { t } = useT();
  const on = useSetting(setting);
  return (
    <li className="flex flex-col gap-0.5">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => setSetting(setting, !on)}
        className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-felt-950/50 px-3 font-ui text-base font-bold text-cream-100"
      >
        <span className="text-left">{t(label)}</span>
        <span
          aria-hidden
          className={`rounded-full px-3 py-0.5 text-sm ${on ? "bg-brass-400 text-felt-950" : "bg-rail-700 text-cream-100"}`}
        >
          {t(on ? "settings.on" : "settings.off")}
        </span>
      </button>
      {note ? <p className="m-0 px-1 font-body text-sm text-cream-300">{note}</p> : null}
    </li>
  );
}

export function SettingsPanel({
  tv = false,
  heading = true,
}: {
  tv?: boolean;
  /** Off where the surrounding panel already says "Settings". */
  heading?: boolean;
}): ReactNode {
  const { t } = useT();
  const reduce = useSetting("reduceMotion");
  const systemAsks = !reduce && lessMotion();
  return (
    <section
      aria-label={t("settings.title")}
      className="flex flex-col gap-3"
      data-testid="settings"
    >
      {heading ? (
        <h2 className="m-0 font-display text-2xl font-normal text-cream-100">
          {t("settings.title")}
        </h2>
      ) : null}
      <div className="flex items-center justify-between gap-2 rounded-xl bg-felt-950/50 px-3 py-2">
        <span className="font-ui text-base font-bold text-cream-100">{t("settings.language")}</span>
        <LanguageSwitch />
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        <Switch setting="sound" label="settings.sound" />
        {tv ? null : (
          <Switch
            setting="vibration"
            label="settings.vibration"
            note={t("settings.vibrationNote")}
          />
        )}
        <Switch
          setting="reduceMotion"
          label="settings.motion"
          note={systemAsks ? t("settings.motionSystem") : null}
        />
      </ul>
    </section>
  );
}
