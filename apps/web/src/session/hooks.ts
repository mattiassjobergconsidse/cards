/** React glue for the session: client snapshots, wake lock and the leave warning. */
import type { ClientRuntime, ClientSnapshot } from "@cards/net";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Session } from "./session";

export function useClientSnapshot(client: ClientRuntime): ClientSnapshot {
  return useSyncExternalStore(
    (l) => client.subscribe(l),
    () => client.snapshot,
    () => client.snapshot,
  );
}

interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: "release", fn: () => void): void;
}

/**
 * Keep the screen on while `active` (hosting or in a game). The browser drops
 * the lock when the page is hidden, so it's requested again on return.
 * Returns whether a lock is held (false where the API is missing).
 */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const api = (
      navigator as { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } }
    ).wakeLock;
    if (!active || !api) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let stopped = false;
    const acquire = async () => {
      if (stopped || document.visibilityState !== "visible" || (sentinel && !sentinel.released))
        return;
      try {
        sentinel = await api.request("screen");
        setHeld(true);
        sentinel.addEventListener("release", () => setHeld(false));
      } catch {
        setHeld(false); // Battery saver or no user gesture yet: try again on the next visibility change.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release();
      setHeld(false);
    };
  }, [active]);
  return held;
}

/** Ask before leaving the page while `active` (the host's tab runs the game). */
export function useLeaveWarning(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Browsers show their own text; returnValue is still needed by some.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}

/** Has the game started (and the first view arrived)? Then the page shows the game table. */
export function useInGame(client: ClientRuntime | null): boolean {
  return useSyncExternalStore(
    (l) => client?.subscribe(l) ?? (() => {}),
    () => !!client?.snapshot.lobby?.started && !!client.snapshot.view,
    () => false,
  );
}

/** The host's latest failure to save the game on this device, or null (host sessions only). */
export function useHostSaveError(session: Session): string | null {
  const host = session.kind === "host" ? session.host : null;
  return useSyncExternalStore(
    (l) => host?.subscribe(l) ?? (() => {}),
    () => host?.status.saveError ?? null,
    () => null,
  );
}
