/**
 * What every game's table shares (PLAN.md Phase 14): the props the game
 * screen passes, and the host's stand-in controls (Phase 12).
 */
import type { Action } from "@cards/engine";
import type { ClientSnapshot } from "@cards/net";
import type { ReactNode } from "react";
import { Button, Notice } from "../components/ui";
import { useT } from "../i18n";

/** An action without its player (the session fills in this seat). */
export type Move = Action extends infer A ? (A extends Action ? Omit<A, "player"> : never) : never;

export interface TableProps {
  readonly snap: ClientSnapshot;
  readonly act: (action: Action) => Promise<string | null>;
  /** This device hosts the game (it may start a new one at the end). */
  readonly isHost: boolean;
  readonly onPlayAgain: () => void;
  /** Shown at the end of the in-game menu (the connection diagnostics). */
  readonly menuExtra?: ReactNode;
  /** The host only: let a computer play for a person who is away, or stop (Phase 12). */
  readonly onStandIn?: (player: string, on: boolean) => void;
}

/**
 * The host's choices for people who are away (Phase 12): after 2 minutes, let
 * a computer play their seat; while it does, stop it. It stops by itself when
 * they're back, and their seat and hand stay theirs.
 */
export function StandIns({
  snap,
  onStandIn,
}: {
  snap: ClientSnapshot;
  onStandIn: (player: string, on: boolean) => void;
}): ReactNode {
  const { t } = useT();
  const away = (snap.lobby?.players ?? []).filter(
    (p) => p.id !== snap.seat && (p.canStandIn || p.standIn),
  );
  if (away.length === 0) return null;
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-2" data-testid="stand-ins">
      {away.map((p) => (
        <Notice key={p.id} tone="warn">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>{t(p.standIn ? "standIn.playing" : "standIn.away", { name: p.name })}</span>
            <Button
              variant="secondary"
              className="min-h-10 px-3 text-base"
              onClick={() => onStandIn(p.id, !p.standIn)}
            >
              {t(p.standIn ? "standIn.stop" : "standIn.start", { name: p.name })}
            </Button>
          </span>
        </Notice>
      ))}
    </div>
  );
}
