/** Connection diagnostics: signaling strategy, connected devices, direct or TURN-relayed route. */
import type { ConnectionStatus } from "@cards/net";
import { type ReactNode, useEffect, useState } from "react";
import { BUILD_ID } from "../build";
import { useT } from "../i18n";
import type { Diagnostics, Session } from "../session/session";

export function DiagnosticsPanel({
  session,
  status,
  wakeLock,
}: {
  session: Session;
  status: ConnectionStatus;
  wakeLock: boolean;
}): ReactNode {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Diagnostics | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const read = () => void session.diagnostics().then((x) => live && setD(x));
    read();
    const timer = setInterval(read, 2000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [open, session]);

  const routeText = (r: string) =>
    t(r === "direct" ? "diag.direct" : r === "relayed" ? "diag.relayed" : "diag.unknown");
  const row = (label: string, value: ReactNode) => (
    <div className="flex justify-between gap-3">
      <dt className="text-cream-300">{label}</dt>
      <dd className="m-0 text-right font-bold">{value}</dd>
    </div>
  );
  return (
    <details className="rail-panel p-4" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-ui text-base font-bold text-cream-100">
        {t("diag.title")}
      </summary>
      <dl className="m-0 mt-3 flex flex-col gap-1 font-ui text-sm">
        {row(t("diag.status"), t(`diag.status.${status}`))}
        {row(
          t("diag.signaling"),
          d ? `${d.strategies.join(", ")}${d.fallbacks ? ` (+${d.fallbacks})` : ""}` : "…",
        )}
        {row(t("diag.peers"), d ? (d.peers.length > 0 ? d.peers.length : t("diag.none")) : "…")}
        {d?.routes.map((r) => (
          <div key={r.peer}>
            {row(
              t("diag.route", { peer: r.peer.split(":")[1]?.slice(0, 6) ?? r.peer }),
              routeText(r.route),
            )}
          </div>
        ))}
        {row(t("diag.wakeLock"), t(wakeLock ? "diag.yes" : "diag.no"))}
        {row(t("diag.build"), BUILD_ID)}
      </dl>
    </details>
  );
}
