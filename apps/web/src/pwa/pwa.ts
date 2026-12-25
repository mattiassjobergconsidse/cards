/**
 * Installable app and updates (PLAN.md Phase 7, ported from brew).
 *
 * - Registers dist/sw.js in production builds.
 * - A new deploy is noticed when the page is shown again and every 30 min;
 *   `useUpdateReady()` turns true once the new version is downloaded. The app
 *   only offers it outside a game; `applyUpdate()` switches and reloads.
 * - `useInstall()` exposes the browser's install prompt (Android Chrome) and
 *   whether to show the "Add to Home Screen" hint (iPhone Safari).
 */
import { useSyncExternalStore } from "react";

interface State {
  readonly updateReady: boolean;
  readonly canInstall: boolean;
  readonly installed: boolean;
}

/** The parts of a `beforeinstallprompt` event we use (not in TypeScript's DOM types). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let state: State = { updateReady: false, canInstall: false, installed: false };
let deferred: InstallPromptEvent | null = null;
let registration: ServiceWorkerRegistration | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<State>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const CHECK_EVERY_MS = 30 * 60 * 1000;

/** Watch a registration for a downloaded new version (exported for tests). */
export function watchRegistration(
  reg: Pick<ServiceWorkerRegistration, "waiting" | "installing" | "addEventListener">,
  hasController: () => boolean,
): void {
  const ready = () => {
    if (reg.waiting && hasController()) set({ updateReady: true });
  };
  ready();
  reg.addEventListener("updatefound", () => {
    const worker = reg.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") ready();
    });
  });
}

/** Start the service worker and the install/update listeners (production only). */
export function initPwa(): void {
  if (typeof window === "undefined") return;
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  set({ installed: standalone });
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    set({ canInstall: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    set({ canInstall: false, installed: true });
  });
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    const base = import.meta.env.BASE_URL;
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then((reg) => {
        registration = reg;
        watchRegistration(reg, () => navigator.serviceWorker.controller !== null);
        const check = () => void reg.update().catch(() => undefined);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") check();
        });
        setInterval(check, CHECK_EVERY_MS);
      })
      .catch(() => undefined);
  });
}

/**
 * Switch to the newest version: activate a downloaded one (then reload when it
 * takes over), or just reload, which fetches the newest page when online.
 */
export function applyUpdate(): void {
  const waiting = registration?.waiting;
  if (!waiting) {
    window.location.reload();
    return;
  }
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
    once: true,
  });
  waiting.postMessage({ type: "SKIP_WAITING" });
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => state.updateReady,
    () => state.updateReady,
  );
}

/** iPhone/iPad Safari, not yet on the Home Screen: no install prompt, show a hint. */
export function isIosBrowser(ua: string, standalone: boolean): boolean {
  return /iphone|ipad|ipod/i.test(ua) && !standalone;
}

export function useInstall(): { canInstall: boolean; installed: boolean; install: () => void } {
  const canInstall = useSyncExternalStore(
    subscribe,
    () => state.canInstall,
    () => state.canInstall,
  );
  const installed = useSyncExternalStore(
    subscribe,
    () => state.installed,
    () => state.installed,
  );
  return {
    canInstall,
    installed,
    install: () => {
      const e = deferred;
      if (!e) return;
      void e.prompt().then(() =>
        e.userChoice.then(({ outcome }) => {
          deferred = null;
          set({ canInstall: false, installed: outcome === "accepted" });
        }),
      );
    },
  };
}

/** For tests. */
export function resetPwa(): void {
  state = { updateReady: false, canInstall: false, installed: false };
  deferred = null;
  registration = null;
}

/**
 * Pages where switching to a new version can't interrupt a game: never the
 * lobby, the game or the TV (`host`, `join`, `game`, `table`), whatever their state.
 */
const SAFE_TO_UPDATE: ReadonlySet<string> = new Set([
  "home",
  "rules",
  "history",
  "gallery",
  "notFound",
]);

/** Whether the app may offer a downloaded update on this page. */
export function mayOfferUpdate(route: string): boolean {
  return SAFE_TO_UPDATE.has(route);
}
