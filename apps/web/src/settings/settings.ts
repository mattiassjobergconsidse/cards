/**
 * Device settings (PLAN.md Phase 7, ported from brew): sound, vibration and
 * less motion. Kept in localStorage per device; every switch is a tiny
 * external store so any component can read it with a hook.
 *
 * "Less motion" is on when the player turns it on here **or** the system asks
 * for reduced motion; it puts `reduce-motion` on `<html>`, which the CSS uses
 * for all game motion (fades only, no flying cards).
 */
import { useSyncExternalStore } from "react";

export type SettingKey = "sound" | "vibration" | "reduceMotion";

const STORAGE: Record<SettingKey, string> = {
  sound: "cards.sound",
  vibration: "cards.vibration",
  reduceMotion: "cards.reduceMotion",
};

export const DEFAULTS: Record<SettingKey, boolean> = {
  sound: true,
  vibration: true,
  reduceMotion: false,
};

/** Stored as "1"/"0" (brew also wrote "on"/"off"; both are read). */
function parse(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  return raw === "on" || raw === "1" || raw === "true";
}

function read(key: SettingKey): boolean {
  try {
    return parse(globalThis.localStorage?.getItem(STORAGE[key]) ?? null, DEFAULTS[key]);
  } catch {
    return DEFAULTS[key];
  }
}

const values = Object.fromEntries(
  (Object.keys(STORAGE) as SettingKey[]).map((k) => [k, read(k)]),
) as Record<SettingKey, boolean>;
const listeners = new Set<() => void>();

export function getSetting(key: SettingKey): boolean {
  return values[key];
}

export function setSetting(key: SettingKey, on: boolean): void {
  values[key] = on;
  try {
    globalThis.localStorage?.setItem(STORAGE[key], on ? "1" : "0");
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  applyMotion();
  for (const l of listeners) l();
}

export function useSetting(key: SettingKey): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => values[key],
    () => values[key],
  );
}

/** Does the system ask for reduced motion? */
function systemReducedMotion(): boolean {
  try {
    return !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Less motion: the player's switch or the system setting. */
export function lessMotion(): boolean {
  return values.reduceMotion || systemReducedMotion();
}

/** Put `reduce-motion` on `<html>` when motion should be reduced. */
export function applyMotion(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("reduce-motion", lessMotion());
}

/** Vibrate (Android) if the player allows it; a no-op elsewhere. */
export function vibrate(pattern: number | number[]): void {
  if (!values.vibration) return;
  (globalThis.navigator as { vibrate?: (p: number | number[]) => boolean } | undefined)?.vibrate?.(
    pattern,
  );
}

/** Start following the system's reduced-motion setting (call once at startup). */
export function initSettings(): void {
  applyMotion();
  try {
    globalThis
      .matchMedia?.("(prefers-reduced-motion: reduce)")
      .addEventListener("change", applyMotion);
  } catch {
    // Old browsers: the class is still set once at startup.
  }
}
