/**
 * The game, once it has started (PLAN.md Phase 9): picks the game's own
 * table and connects it to the session. Moves go through `ClientRuntime.act`;
 * a refusal comes back as its message for the table to show.
 */
import type { Action } from "@cards/engine";
import { type ReactNode, useEffect, useRef } from "react";
import { Notice } from "../components/ui";
import { recordOf, saveGame } from "../history/history";
import { useT } from "../i18n";
import { useClientSnapshot, useWakeLock } from "../session/hooks";
import type { Session } from "../session/session";
import { GenericTable } from "./GenericTable";
import { HollywoodTable } from "./hollywood/HollywoodTable";

const TABLES = { hollywood: HollywoodTable } as const;

export function GameScreen({ session }: { session: Session }): ReactNode {
  const { t } = useT();
  const snap = useClientSnapshot(session.client);
  useWakeLock(true);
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

  if (!snap.view) return null;
  const Table = TABLES[snap.view.game as keyof typeof TABLES] ?? GenericTable;
  return (
    <>
      {snap.status === "reconnecting" ? (
        <div className="fixed inset-x-2 top-2 z-40 mx-auto max-w-md">
          <Notice tone="warn">{t("join.reconnecting")}</Notice>
        </div>
      ) : null}
      <Table
        snap={snap}
        act={act}
        isHost={session.kind === "host"}
        onPlayAgain={() => session.client.lobbyChange({ kind: "playAgain" })}
      />
    </>
  );
}
