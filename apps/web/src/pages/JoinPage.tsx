/**
 * #/join?r=…&k=… (from the QR code or a typed code): your name, then the
 * lobby. After a reload the device rejoins on its own with its token.
 * Ported from brew.
 */
import { type LobbyView, parseJoinFragment } from "@cards/protocol";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { PlayerForm } from "../components/PlayerForm";
import { Notice, Panel } from "../components/ui";
import { GameScreen } from "../game/GameScreen";
import { useT } from "../i18n";
import { LobbyScreen } from "../lobby/LobbyScreen";
import { href } from "../router";
import { netModeFrom } from "../session/config";
import { useInGame } from "../session/hooks";
import {
  joinedRoom,
  loadProfile,
  type Profile,
  rememberJoined,
  saveProfile,
} from "../session/identity";
import { joinRoom, peekRoom, type RoomPeek, useSession } from "../session/session";
import { Shell } from "./Shell";

export function JoinPage({ params }: { params: URLSearchParams }): ReactNode {
  const { t } = useT();
  const session = useSession();
  const net = netModeFrom(params);
  const room = parseJoinFragment(`/join?r=${params.get("r") ?? ""}&k=${params.get("k") ?? ""}`);
  const [busy, setBusy] = useState(false);
  const mine = session && room && session.room.roomId === room.roomId ? session : null;
  const inGame = useInGame(mine?.client ?? null);
  // A reload of a page that had joined rejoins on its own: no form, so no peek.
  const autoJoin = !!room && joinedRoom() === room.roomId && !!loadProfile().name;

  // Before joining: a look at the lobby, so the form can warn about a taken name.
  const [peeked, setPeeked] = useState<LobbyView | null>(null);
  const peek = useRef<RoomPeek | null>(null);
  const roomKey = room ? `${room.roomId}:${net}` : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the room, not the parsed object
  useEffect(() => {
    if (!room || mine || autoJoin) return;
    let cancelled = false;
    let mineNow: RoomPeek | null = null;
    void peekRoom(room, net, (lobby) => {
      if (!cancelled) setPeeked(lobby);
    }).then((p) => {
      if (cancelled) {
        p.stop();
        p.transport.close();
      } else {
        mineNow = p;
        peek.current = p;
      }
    });
    return () => {
      cancelled = true;
      // Handed over to the session by `join`? Then the connection lives on.
      if (mineNow && peek.current === mineNow) {
        mineNow.stop();
        mineNow.transport.close();
        peek.current = null;
      }
    };
  }, [roomKey, !!mine, autoJoin]);

  const join = (profile: Profile) => {
    if (!room) return;
    saveProfile(profile);
    rememberJoined(room.roomId);
    setBusy(true);
    const p = peek.current;
    peek.current = null;
    p?.stop();
    void joinRoom(room, net, profile, p?.transport).finally(() => setBusy(false));
  };

  // A reload of a page that had joined: rejoin straight away (the token keeps the seat).
  const auto = useRef<string | null>(null);
  useEffect(() => {
    if (!room || mine || auto.current === room.roomId) return;
    auto.current = room.roomId;
    const profile = loadProfile();
    if (joinedRoom() === room.roomId && profile.name) join(profile);
  });

  if (mine && inGame) return <GameScreen session={mine} />;

  let content: ReactNode;
  if (!room)
    content = (
      <Panel>
        <Notice tone="error">{t("join.badLink")}</Notice>
        <a href={href("home")} className="mt-4 inline-block font-ui font-bold text-brass-400">
          {t("app.toHome")}
        </a>
      </Panel>
    );
  else if (mine)
    content = (
      <>
        <h2 className="m-0 text-center font-display text-3xl font-normal text-cream-100">
          {t("lobby.joinTitle")}
        </h2>
        <LobbyScreen session={mine} />
      </>
    );
  else
    content = (
      <Panel title={t("join.title")}>
        <PlayerForm
          initial={loadProfile()}
          submitLabel={t("join.go")}
          busy={busy}
          takenNames={(peeked?.players ?? []).map((p) => p.name)}
          onSubmit={join}
        />
      </Panel>
    );
  return <Shell>{content}</Shell>;
}
