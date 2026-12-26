/**
 * #/table?r=…&k=… — TV mode (PLAN.md Phase 10b; ported from brew). A big
 * screen joins the room as a spectator: no seat, only the spectator view
 * (never a hand or a stock card), nothing to press in the game. Before the
 * start it shows the join QR code for players; then the game's TV table.
 */
import { formatJoinCode, parseJoinFragment, type RoomRef } from "@cards/protocol";
import { type ReactNode, useEffect, useRef } from "react";
import { QrCode } from "../components/QrCode";
import { Button, Notice, Panel } from "../components/ui";
import { ByggkasinoTv } from "../game/byggkasino/ByggkasinoTv";
import { HjarterTv } from "../game/hjarter/HjarterTv";
import { HollywoodTv } from "../game/hollywood/HollywoodTv";
import { PlumpTv } from "../game/plump/PlumpTv";
import { SkitgubbeTv } from "../game/skitgubbe/SkitgubbeTv";
import { TrettioettTv } from "../game/trettioett/TrettioettTv";
import { VandattaTv } from "../game/vandatta/VandattaTv";
import { useT } from "../i18n";
import { inviteLink } from "../lobby/model";
import { href } from "../router";
import { netModeFrom } from "../session/config";
import { useClientSnapshot, useWakeLock } from "../session/hooks";
import { type TvSession, useSession, watchRoom } from "../session/session";
import { setSetting, useSetting } from "../settings/settings";

function FullscreenButton(): ReactNode {
  const { t } = useT();
  const el = globalThis.document?.documentElement as
    | (HTMLElement & { requestFullscreen?: () => Promise<void> })
    | undefined;
  if (!el?.requestFullscreen) return null;
  return (
    <Button variant="secondary" onClick={() => void el.requestFullscreen?.().catch(() => {})}>
      {t("tv.fullscreen")}
    </Button>
  );
}

export function TableScreen({ session }: { session: TvSession }): ReactNode {
  const { t } = useT();
  const snap = useClientSnapshot(session.client);
  const sound = useSetting("sound");
  useWakeLock(true);
  const lobby = snap.lobby;
  const view = snap.view;

  if (snap.status === "rejected")
    return (
      <div className="mx-auto max-w-xl p-6">
        <Notice tone="error">{t(`reject.${snap.rejectReason ?? "version"}`)}</Notice>
      </div>
    );
  if (!lobby)
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <p className="rail-panel m-0 p-6 font-ui text-2xl text-cream-100" role="status">
          {t("tv.connecting")}
        </p>
      </div>
    );

  if (!lobby.started || !view) {
    const link = inviteLink(session.room, session.net, globalThis.location?.href ?? "");
    const code = formatJoinCode(session.room);
    return (
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center gap-6 p-6 md:flex-row">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="m-0 font-display text-7xl font-bold text-brass-400">{t("app.name")}</h1>
          <p className="m-0 font-ui text-2xl text-cream-100" role="status">
            {t("tv.lobby")}
          </p>
          <Panel title={t("tv.join")}>
            <div className="flex flex-col items-center gap-2">
              <QrCode value={link} label={t("tv.join")} size={260} />
              {code ? (
                <p className="m-0 font-ui text-3xl font-bold tracking-wider text-cream-100">
                  {code}
                </p>
              ) : null}
            </div>
          </Panel>
        </div>
        <Panel title={t("lobby.players", { count: lobby.players.length, max: lobby.maxPlayers })}>
          <ul
            className="m-0 flex list-none flex-col gap-2 p-0 font-ui text-2xl text-cream-100"
            data-testid="tv-lobby"
          >
            {lobby.players.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <span className="flex-1 font-bold">{p.name}</span>
                <span className="text-lg text-cream-300">
                  {p.ready ? t("tv.ready") : t("tv.notReady")}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    );
  }

  return (
    <div className="tv-zoom flex min-h-dvh flex-col gap-3 p-3 lg:p-4">
      <header className="flex items-center gap-3 rounded-2xl bg-felt-950/80 px-4 py-2 text-cream-100">
        <h1 className="m-0 font-display text-3xl font-bold text-brass-400">{t("app.name")}</h1>
        <span className="flex-1" />
        <Button
          variant="secondary"
          aria-pressed={sound}
          onClick={() => setSetting("sound", !sound)}
        >
          {t(sound ? "tv.soundOn" : "tv.soundOff")}
        </Button>
        <FullscreenButton />
      </header>
      {snap.status === "reconnecting" ? (
        <Notice tone="warn">{t("join.reconnecting")}</Notice>
      ) : null}
      {view.game === "hollywood" ? <HollywoodTv snap={snap} /> : null}
      {view.game === "skitgubbe" ? <SkitgubbeTv snap={snap} /> : null}
      {view.game === "vandatta" ? <VandattaTv snap={snap} /> : null}
      {view.game === "hjarter" ? <HjarterTv snap={snap} /> : null}
      {view.game === "trettioett" ? <TrettioettTv snap={snap} /> : null}
      {view.game === "plump" ? <PlumpTv snap={snap} /> : null}
      {view.game === "byggkasino" ? <ByggkasinoTv snap={snap} /> : null}
    </div>
  );
}

export function TablePage({ params }: { params: URLSearchParams }): ReactNode {
  const { t } = useT();
  const session = useSession();
  const net = netModeFrom(params);
  const room: RoomRef | null = parseJoinFragment(
    `/join?r=${params.get("r") ?? ""}&k=${params.get("k") ?? ""}`,
  );
  const mine =
    session?.kind === "tv" && room && session.room.roomId === room.roomId ? session : null;
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!room || mine || started.current === room.roomId) return;
    started.current = room.roomId;
    void watchRoom(room, net);
  });
  if (!room)
    return (
      <div className="mx-auto max-w-xl p-6">
        <Panel>
          <Notice tone="error">{t("tv.badLink")}</Notice>
          <a href={href("home")} className="mt-4 inline-block font-ui font-bold text-brass-400">
            {t("app.toHome")}
          </a>
        </Panel>
      </div>
    );
  if (!mine)
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <p className="rail-panel m-0 p-6 font-ui text-2xl text-cream-100" role="status">
          {t("tv.connecting")}
        </p>
      </div>
    );
  return <TableScreen session={mine} />;
}
