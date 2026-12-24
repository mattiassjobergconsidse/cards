/**
 * The game, once it has started (PLAN.md Phase 9): picks the game's own
 * table and connects it to the session. Moves go through `ClientRuntime.act`;
 * a refusal comes back as its message for the table to show.
 */
import type { Action } from "@cards/engine";
import type { ReactNode } from "react";
import { Notice } from "../components/ui";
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
  if (!snap.view) return null;
  const Table = TABLES[snap.view.game as keyof typeof TABLES] ?? GenericTable;
  return (
    <>
      {snap.status === "reconnecting" ? (
        <div className="fixed inset-x-2 top-2 z-40 mx-auto max-w-md">
          <Notice tone="warn">{t("join.reconnecting")}</Notice>
        </div>
      ) : null}
      <Table snap={snap} act={act} />
    </>
  );
}
