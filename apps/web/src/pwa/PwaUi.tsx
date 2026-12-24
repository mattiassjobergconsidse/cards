/** The update notice and the install offer (ported from brew). */
import type { ReactNode } from "react";
import { Button } from "../components/ui";
import { useT } from "../i18n";
import { applyUpdate, isIosBrowser, useInstall, useUpdateReady } from "./pwa";

/**
 * "A new version is ready": shown only on pages outside a game (the app
 * decides where), so nobody is reloaded mid-game.
 */
export function UpdateNotice(): ReactNode {
  const { t } = useT();
  if (!useUpdateReady()) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-2 bottom-2 z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl border-2 border-brass-400 bg-felt-950 px-4 py-2 font-ui text-base text-cream-100 shadow-lg"
    >
      <span className="flex-1">{t("pwa.updateReady")}</span>
      <Button onClick={applyUpdate}>{t("pwa.update")}</Button>
    </div>
  );
}

/** On the start page: install Cards (Android/desktop Chrome) or how to on iPhone. */
export function InstallOffer({ userAgent }: { userAgent?: string }): ReactNode {
  const { t } = useT();
  const { canInstall, installed, install } = useInstall();
  const ua = userAgent ?? (typeof navigator === "undefined" ? "" : navigator.userAgent);
  if (installed) return null;
  if (canInstall)
    return (
      <div className="flex flex-col items-center gap-1 text-center">
        <Button variant="secondary" onClick={install}>
          {t("pwa.install")}
        </Button>
        <p className="m-0 font-ui text-sm text-cream-300">{t("pwa.installNote")}</p>
      </div>
    );
  if (isIosBrowser(ua, false))
    return <p className="m-0 text-center font-ui text-sm text-cream-300">{t("pwa.iosHint")}</p>;
  return null;
}
