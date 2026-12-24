/**
 * The lobby, as the host and as a player see it. Both render their own
 * ClientRuntime snapshot (the host's UI is a client on a loopback); the host
 * additionally gets the invite, the editable settings and the start button.
 */

import type { PlayerView } from "@cards/engine";
import type { LobbyView } from "@cards/protocol";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { Button, Notice, Panel } from "../components/ui";
import { type StringKey, useT } from "../i18n";
import { applyUpdate } from "../pwa/pwa";
import { useClientSnapshot, useLeaveWarning, useWakeLock } from "../session/hooks";
import { saveSettings } from "../session/prefs";
import type { Session } from "../session/session";
import { AddBot } from "./AddBot";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { HouseRulesPanel } from "./HouseRulesPanel";
import { InvitePanel } from "./InvitePanel";
import { canStart } from "./model";
import { PlayerList } from "./PlayerList";
import { SettingsPanel } from "./SettingsPanel";

function useHostSaveError(session: Session): string | null {
  const host = session.kind === "host" ? session.host : null;
  return useSyncExternalStore(
    (l) => host?.subscribe(l) ?? (() => {}),
    () => host?.status.saveError ?? null,
    () => null,
  );
}

/** Shows "taking a while" after `ms` of `active`. */
function useSlow(active: boolean, ms = 8000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(timer);
  }, [active, ms]);
  return slow;
}

export function LobbyScreen({ session }: { session: Session }): ReactNode {
  const { t } = useT();
  const snap = useClientSnapshot(session.client);
  const isHost = session.kind === "host";
  const lobby = snap.lobby;
  const started = lobby?.started ?? false;
  const wakeLock = useWakeLock(isHost || started);
  useLeaveWarning(isHost);
  const saveError = useHostSaveError(session);
  const slow = useSlow(snap.status === "connecting" || (snap.status === "reconnecting" && !lobby));
  const settings = lobby?.settings;

  // Remember the host's settings for this game on this device, for the next room.
  useEffect(() => {
    if (isHost && settings) void saveSettings(settings);
  }, [isHost, settings]);

  const change = session.client.lobbyChange.bind(session.client);
  const me = lobby?.players.find((p) => p.id === snap.seat);

  let body: ReactNode;
  if (snap.status === "rejected") {
    const reason = snap.rejectReason ?? "full";
    body = (
      <Panel>
        <Notice tone="error">{t(`reject.${reason}` as StringKey)}</Notice>
        {reason === "version" ? (
          <Button className="mt-4" onClick={applyUpdate}>
            {t("reject.reload")}
          </Button>
        ) : null}
      </Panel>
    );
  } else if (!lobby) {
    body = (
      <Panel>
        <p className="m-0 font-ui text-lg text-cream-100" role="status">
          {t(snap.status === "reconnecting" ? "join.reconnecting" : "join.connecting")}
        </p>
        {slow ? (
          <div className="mt-2 font-body text-base text-cream-300">
            <p className="m-0">{t("join.connectingSlow")}</p>
            <ul className="m-0 mt-1 flex flex-col gap-1 pl-5">
              <li>{t("join.slowTip.screen")}</li>
              <li>{t("join.slowTip.wifi")}</li>
              <li>{t("join.slowTip.reload")}</li>
            </ul>
          </div>
        ) : null}
      </Panel>
    );
  } else {
    body = (
      <>
        {snap.status === "reconnecting" ? (
          <Notice tone="warn">{t("join.reconnecting")}</Notice>
        ) : null}
        {saveError ? (
          <Notice tone="error">{t("host.saveFailed", { error: saveError })}</Notice>
        ) : null}
        {session.note ? (
          <Notice>{t(session.note === "tookOver" ? "host.tookOver" : "host.replaced")}</Notice>
        ) : null}
        {isHost ? <Notice tone="warn">{t("lobby.keepOpen")}</Notice> : null}
        {started ? <GameStatus lobby={lobby} view={snap.view} /> : null}
        {isHost && !started ? (
          <InvitePanel room={session.room} net={session.net} watchers={lobby.watchers} />
        ) : null}
        <Panel title={t("lobby.players", { count: lobby.players.length, max: lobby.maxPlayers })}>
          <PlayerList
            players={lobby.players}
            me={snap.seat}
            editable={isHost && !started}
            onReorder={(order) => change({ kind: "seatOrder", order })}
            onKick={(player) => change({ kind: "kick", player })}
          />
          {isHost && !started ? (
            <>
              <p className="m-0 mt-3 font-body text-sm text-cream-300">{t("lobby.dragHint")}</p>
              <AddBot players={lobby.players} max={lobby.maxPlayers} onAdd={change} />
            </>
          ) : null}
          {!isHost && !started && me ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button
                variant={me.ready ? "secondary" : "primary"}
                onClick={() => change({ kind: "ready", ready: !me.ready })}
              >
                {t(me.ready ? "lobby.notReadyButton" : "lobby.readyButton")}
              </Button>
              {me.ready ? (
                <span className="font-ui text-base text-cream-300">
                  {t("lobby.waitingForHost")}
                </span>
              ) : null}
            </div>
          ) : null}
        </Panel>
        {!started ? (
          <SettingsPanel
            settings={lobby.settings}
            players={lobby.players}
            editable={isHost}
            onChange={(settings) => change({ kind: "settings", settings })}
          />
        ) : null}
        <HouseRulesPanel
          game={lobby.settings.game}
          rules={lobby.settings.houseRules}
          editable={isHost && !started}
          onChange={(houseRules) => change({ kind: "settings", settings: { houseRules } })}
        />
        {isHost && !started ? (
          <StartBar lobby={lobby} onStart={() => change({ kind: "start" })} />
        ) : null}
      </>
    );
  }
  return (
    <>
      {body}
      <DiagnosticsPanel session={session} status={snap.status} wakeLock={wakeLock} />
    </>
  );
}

function StartBar({ lobby, onStart }: { lobby: LobbyView; onStart: () => void }): ReactNode {
  const { t } = useT();
  const ok = canStart(lobby);
  return (
    <div className="sticky bottom-3 z-10 flex flex-col items-center gap-2 rounded-2xl border-2 border-rail-700 bg-felt-950/95 p-3 shadow-lg">
      <Button onClick={onStart} disabled={!ok} className="w-full max-w-sm text-xl">
        {t("lobby.start")}
      </Button>
      {ok ? null : (
        <p className="m-0 text-center font-ui text-sm text-cream-100">
          {t("lobby.startHint", { min: lobby.minPlayers, max: lobby.maxPlayers })}
        </p>
      )}
    </div>
  );
}

/**
 * The game has started: until the table arrives (Phase 9), the round and
 * whose turn it is, so a started game is visible on every device.
 */
function GameStatus({ lobby, view }: { lobby: LobbyView; view: PlayerView | null }): ReactNode {
  const { t } = useT();
  const turn = view?.turn ? lobby.players.find((p) => p.id === view.turn)?.name : null;
  return (
    <Panel title={t("started.title")}>
      <div data-testid="game-status" className="flex flex-col gap-2">
        {view ? (
          <p className="m-0 font-ui text-lg font-bold text-cream-100">
            {t("started.round", { round: view.round })}
            {turn ? ` · ${t("started.turn", { name: turn })}` : ""}
          </p>
        ) : null}
        <p className="m-0 font-body text-base text-cream-300">{t("started.note")}</p>
      </div>
    </Panel>
  );
}
