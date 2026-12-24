/** How others join: QR code, the typed code, and copy/share for the link. */
import { formatJoinCode, type RoomRef } from "@cards/protocol";
import { type ReactNode, useState } from "react";
import { QrCode } from "../components/QrCode";
import { Button, Panel } from "../components/ui";
import { useT } from "../i18n";
import type { NetMode } from "../session/config";
import { inviteLink } from "./model";
import { TvInvite } from "./TvInvite";

export function InvitePanel({
  room,
  net,
  watchers = 0,
}: {
  room: RoomRef;
  net: NetMode;
  watchers?: number;
}): ReactNode {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const link = inviteLink(room, net, window.location.href);
  const code = formatJoinCode(room);
  const share = (navigator as { share?: (d: { url: string; title: string }) => Promise<void> })
    .share;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(t("lobby.copyLink"), link);
    }
  };
  return (
    <Panel title={t("lobby.scan")}>
      <div className="flex flex-col items-center gap-3">
        <QrCode value={link} label={t("lobby.scan")} />
        {code ? (
          <p className="m-0 text-center font-ui">
            <span className="block text-sm text-cream-300">{t("lobby.code")}</span>
            <span
              data-testid="join-code"
              className="font-ui text-2xl font-bold tracking-wider text-cream-100"
            >
              {code}
            </span>
          </p>
        ) : null}
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="secondary" onClick={() => void copy()} data-link={link}>
            {copied ? t("lobby.linkCopied") : t("lobby.copyLink")}
          </Button>
          {share ? (
            <Button
              variant="secondary"
              onClick={() =>
                void share.call(navigator, { url: link, title: t("app.name") }).catch(() => {})
              }
            >
              {t("lobby.shareLink")}
            </Button>
          ) : null}
        </div>
        <div className="w-full border-t border-cream-100/15 pt-3">
          <TvInvite room={room} net={net} watchers={watchers} />
        </div>
      </div>
    </Panel>
  );
}
