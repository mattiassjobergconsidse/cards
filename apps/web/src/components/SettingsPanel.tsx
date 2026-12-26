/**
 * Device settings (ported from brew): language, the look (Phase 8),
 * four-colour suits, sound, vibration and less motion. Used on the start
 * page and in the gallery; later also in the game menu and on the TV.
 */
import type { StandardFace } from "@cards/cardlib";
import type { ReactNode } from "react";
import { ArtProvider } from "../art/context";
import { ART_PACKS } from "../art/packs";
import { LOOKS } from "../art/types";
import { Card } from "../cards/Card";
import { type StringKey, useT } from "../i18n";
import {
  lessMotion,
  type SettingKey,
  setLook,
  setSetting,
  useLook,
  useSetting,
} from "../settings/settings";
import { LanguageSwitch } from "./LanguageSwitch";

const PREVIEW: StandardFace = { suit: "H", rank: 13 };

/** The look: four choices, each shown with a card drawn in that look. */
export function LookChoice(): ReactNode {
  const { t } = useT();
  const look = useLook();
  return (
    <div className="flex flex-col gap-1">
      <span id="look-label" className="font-ui text-base font-bold text-cream-100">
        {t("settings.look")}
      </span>
      <div role="radiogroup" aria-labelledby="look-label" className="grid grid-cols-2 gap-2">
        {LOOKS.map((l) => (
          // biome-ignore lint/a11y/useSemanticElements: a styled radio button with a picture
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={look === l}
            onClick={() => setLook(l)}
            className={`flex min-h-12 items-center gap-2 rounded-xl px-2 py-1 font-ui text-base font-bold ${
              look === l ? "bg-brass-400 text-felt-950" : "bg-felt-950/50 text-cream-100"
            }`}
          >
            <span aria-hidden className="flex gap-0.5">
              <ArtProvider pack={ART_PACKS[l]}>
                <Card face={PREVIEW} size={26} label="" />
                <Card face={null} size={26} label="" />
              </ArtProvider>
            </span>
            <span className="text-left">{t(`settings.look.${l}` as StringKey)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingSwitch({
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
      <LookChoice />
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        <SettingSwitch
          setting="fourColor"
          label="settings.fourColor"
          note={t("settings.fourColorNote")}
        />
        {tv ? null : (
          <SettingSwitch setting="hints" label="settings.hints" note={t("settings.hintsNote")} />
        )}
        <SettingSwitch setting="sound" label="settings.sound" />
        {tv ? null : (
          <SettingSwitch
            setting="vibration"
            label="settings.vibration"
            note={t("settings.vibrationNote")}
          />
        )}
        <SettingSwitch
          setting="reduceMotion"
          label="settings.motion"
          note={systemAsks ? t("settings.motionSystem") : null}
        />
      </ul>
    </section>
  );
}
