/**
 * The game, once it has started (PLAN.md Phase 9): picks the game's own
 * table and connects it to the session. Moves go through `ClientRuntime.act`;
 * a refusal comes back as its message for the table to show.
 */
import type { Action } from "@cards/engine";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, Notice } from "../components/ui";
import { recordOf, saveGame } from "../history/history";
import { useT } from "../i18n";
import { DiagnosticsPanel } from "../lobby/DiagnosticsPanel";
import { useClientSnapshot, useHostSaveError, useWakeLock } from "../session/hooks";
import type { Session } from "../session/session";
import { ByggkasinoTable } from "./byggkasino/ByggkasinoTable";
import { GenericTable } from "./GenericTable";
import { HjarterTable } from "./hjarter/HjarterTable";
import { HollywoodTable } from "./hollywood/HollywoodTable";
import { PlumpTable } from "./plump/PlumpTable";
import { SkitgubbeTable } from "./skitgubbe/SkitgubbeTable";
import { TrettioettTable } from "./trettioett/TrettioettTable";
import { VandattaTable } from "./vandatta/VandattaTable";

const TABLES = {
  hollywood: HollywoodTable,
  skitgubbe: SkitgubbeTable,
  vandatta: VandattaTable,
  hjarter: HjarterTable,
  trettioett: TrettioettTable,
  plump: PlumpTable,
  byggkasino: ByggkasinoTable,
} as const;

export function GameScreen({ session }: { session: Session }): ReactNode {
  const { t } = useT();
  const snap = useClientSnapshot(session.client);
  const wakeLock = useWakeLock(true);
  const act = async (action: Action): Promise<string | null> => {
    const r = await session.client.act(action);
    return r.ok ? null : (r.error?.message ?? "?");
  };
  // A finished game goes into this device's history (once).
  const saved = useRef(false);
  const view = snap.view;
  useEffect(() => {
    if (view?.status !== "finished" || saved.current) return;
    saved.current = true;
    void saveGame(recordOf(session.room.roomId, view, snap.lobby?.players ?? [], Date.now())).catch(
      () => {},
    );
  }, [view, session.room.roomId, snap.lobby]);
  useEffect(() => {
    if (view?.status === "playing") saved.current = false;
  }, [view?.status]);

  // A host handover usually happens mid-game (Phase 12): say so here, not only in the lobby.
  const [noteSeen, setNoteSeen] = useState(false);
  const saveError = useHostSaveError(session);

  if (!snap.view) return null;
  const Table = TABLES[snap.view.game as keyof typeof TABLES] ?? GenericTable;
  const note = session.note && !noteSeen ? session.note : null;
  return (
    <>
      {snap.status === "reconnecting" || note || saveError ? (
        <div className="fixed inset-x-2 top-2 z-40 mx-auto flex max-w-md flex-col gap-2">
          {snap.status === "reconnecting" ? (
            <Notice tone="warn">{t("join.reconnecting")}</Notice>
          ) : null}
          {note ? (
            <div data-testid="handover">
              <Notice>
                <span className="flex items-center justify-between gap-3">
                  <span>{t(note === "tookOver" ? "host.tookOver" : "host.replaced")}</span>
                  <Button
                    variant="secondary"
                    className="min-h-10 px-3 text-base"
                    onClick={() => setNoteSeen(true)}
                  >
                    {t("notice.ok")}
                  </Button>
                </span>
              </Notice>
            </div>
          ) : null}
          {saveError ? (
            <Notice tone="error">{t("host.saveFailed", { error: saveError })}</Notice>
          ) : null}
        </div>
      ) : null}
      <Table
        snap={snap}
        act={act}
        isHost={session.kind === "host"}
        onPlayAgain={() => session.client.lobbyChange({ kind: "playAgain" })}
        menuExtra={<DiagnosticsPanel session={session} status={snap.status} wakeLock={wakeLock} />}
        {...(session.kind === "host"
          ? {
              onStandIn: (player: string, on: boolean) =>
                session.client.lobbyChange({ kind: "standIn", player, on }),
            }
          : {})}
      />
    </>
  );
}
