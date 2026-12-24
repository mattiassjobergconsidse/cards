import type { ReactNode } from "react";
import { LANGUAGES, setLanguage, useT } from "../i18n";

/** Svenska / English toggle (Swedish is the default; the choice is remembered). */
export function LanguageSwitch(): ReactNode {
  const { lang, t } = useT();
  return (
    <fieldset className="m-0 flex items-center gap-1 border-0 p-0" aria-label={t("lang.label")}>
      {LANGUAGES.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLanguage(l)}
          className={`min-h-9 rounded-lg px-3 font-ui text-sm font-bold ${
            lang === l
              ? "bg-brass-400 text-felt-950"
              : "bg-felt-950/50 text-cream-300 hover:text-cream-100"
          }`}
        >
          {t(l === "sv" ? "lang.sv" : "lang.en")}
        </button>
      ))}
    </fieldset>
  );
}
