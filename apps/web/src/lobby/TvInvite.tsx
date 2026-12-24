/**
 * "Show the game on a TV": the TV link as a QR code and a copy
 * button, and how many TVs are watching. Opened on a TV, laptop or tablet, the
 * link shows the table to the room without a seat and without any secrets.
 */
import type { RoomRef } from "@cards/protocol";
import { type ReactNode, useState } from "react";
import { QrCode } from "../components/QrCode";
import { Button } from "../components/ui";
import { useT } from "../i18n";
import type { NetMode } from "../session/config";
import { tvLink } from "./model";

export function WatchersNote({ count }: { count: number }): ReactNode {
  const { t } = useT();
  if (count <= 0) return null;
  return (
    <p className="m-0 font-ui text-sm font-bold text-cream-300" data-testid="watchers">
      {count === 1 ? t("tv.watchersOne") : t("tv.watchers", { count })}
    </p>
  );
}

export function TvInvite({
  room,
  net,
  watchers,
}: {
  room: RoomRef;
  net: NetMode;
  watchers: number;
}): ReactNode {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = tvLink(room, net, globalThis.location?.href ?? "");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(t("tv.copy"), link);
    }
  };
  return (
    <section className="flex flex-col gap-2" aria-label={t("tv.invite")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="self-start font-ui text-base font-bold text-brass-400 underline underline-offset-4"
      >
        {t("tv.invite")}
      </button>
      <WatchersNote count={watchers} />
      {open ? (
        <div className="flex flex-col items-center gap-2">
          <p className="m-0 font-body text-sm text-cream-300">{t("tv.inviteNote")}</p>
          <QrCode value={link} label={t("tv.qr")} />
          <Button variant="secondary" onClick={() => void copy()} data-link={link}>
            {copied ? t("tv.copied") : t("tv.copy")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
