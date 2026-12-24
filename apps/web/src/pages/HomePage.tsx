import { parseJoinCode, type RoomRef } from "@cards/protocol";
import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { SettingsPanel } from "../components/SettingsPanel";
import { Button, inputClass, labelClass, Panel } from "../components/ui";
import { useT } from "../i18n";
import { InstallOffer } from "../pwa/PwaUi";
import { href, navigate } from "../router";
import { netModeFrom } from "../session/config";
import { Shell } from "./Shell";

/** Start screen: create a game, join with a code, or resume a room this device hosts. */
export function HomePage({ params }: { params: URLSearchParams }): ReactNode {
  const { t } = useT();
  const net = netModeFrom(params) === "tabs" ? "tabs" : undefined;
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  const [resume, setResume] = useState<RoomRef | null>(null);
  const codeId = useId();

  useEffect(() => {
    let live = true;
    // Loaded on demand: the start page stays light (no network code until needed).
    void import("../session/session").then((m) => m.savedRoom()).then((r) => live && setResume(r));
    return () => {
      live = false;
    };
  }, []);

  const join = (e: FormEvent) => {
    e.preventDefault();
    const room = parseJoinCode(code);
    if (!room) {
      setError(true);
      return;
    }
    navigate("join", { r: room.roomId, k: room.secret, net });
  };

  return (
    <Shell>
      <Panel title={t("home.welcome")}>
        <p className="m-0 mb-5 text-lg leading-relaxed text-cream-300">{t("home.intro")}</p>
        <div className="flex flex-col gap-3">
          <Button className="text-xl" onClick={() => navigate("host", { net })}>
            {t("home.create")}
          </Button>
          {resume ? (
            <Button
              variant="secondary"
              onClick={() => navigate("host", { r: resume.roomId, k: resume.secret, net })}
            >
              {t("home.resume", { code: resume.roomId.slice(0, 4) })}
            </Button>
          ) : null}
        </div>
      </Panel>
      <Panel title={t("home.join")}>
        <form onSubmit={join} className="flex flex-col gap-2">
          <label htmlFor={codeId} className={labelClass}>
            {t("home.codeLabel")}
          </label>
          <div className="flex gap-2">
            <input
              id={codeId}
              className={`${inputClass} uppercase tracking-wider`}
              value={code}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder={t("home.codePlaceholder")}
              aria-invalid={error}
              onChange={(e) => {
                setCode(e.target.value);
                setError(false);
              }}
            />
            <Button type="submit" variant="secondary">
              {t("home.join")}
            </Button>
          </div>
          {error ? (
            <p role="alert" className="m-0 font-ui text-base font-bold text-brass-300">
              {t("home.codeInvalid")}
            </p>
          ) : null}
        </form>
      </Panel>
      <InstallOffer />
      <details className="rail-panel p-5 sm:p-6">
        <summary className="cursor-pointer font-display text-2xl text-cream-100">
          {t("settings.title")}
        </summary>
        <div className="mt-3">
          <SettingsPanel heading={false} />
        </div>
      </details>
      <p className="flex justify-center gap-6 text-center font-ui text-base">
        <a href={href("history")} className="font-bold text-cream-100">
          {t("home.history")}
        </a>
        <a href={href("rules")} className="font-bold text-cream-100">
          {t("home.rules")}
        </a>
      </p>
    </Shell>
  );
}
