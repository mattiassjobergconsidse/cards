/**
 * i18n (PLAN.md tech stack: a small typed dictionary, no library). Swedish is
 * the default; the choice is remembered in localStorage.
 */
import { useSyncExternalStore } from "react";
import { en } from "./en";
import { type StringKey, sv } from "./sv";

export type Language = "sv" | "en";
export type { StringKey };

export const LANGUAGES: readonly Language[] = ["sv", "en"];
const DICTS: Record<Language, Record<StringKey, string>> = { sv, en };
const STORAGE_KEY = "cards.lang";

/** Fill `{name}` placeholders. Unknown placeholders are left as they are. */
export function format(
  template: string,
  vars: Readonly<Record<string, string | number>> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in vars ? String(vars[name]) : m,
  );
}

export function translate(
  lang: Language,
  key: StringKey,
  vars?: Readonly<Record<string, string | number>>,
): string {
  return format(DICTS[lang][key], vars);
}

function stored(): Language {
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY);
    return v === "en" ? "en" : "sv";
  } catch {
    return "sv";
  }
}

let current: Language = stored();
const listeners = new Set<() => void>();

export function getLanguage(): Language {
  return current;
}

export function setLanguage(lang: Language): void {
  current = lang;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  if (typeof document !== "undefined") document.documentElement.lang = lang;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type Translate = (
  key: StringKey,
  vars?: Readonly<Record<string, string | number>>,
) => string;

/** The current language and a `t()` bound to it; re-renders on a language switch. */
export function useT(): { lang: Language; t: Translate } {
  const lang = useSyncExternalStore(subscribe, getLanguage, getLanguage);
  return { lang, t: (key, vars) => translate(lang, key, vars) };
}

/** Is `key` a dictionary key? (For keys built at runtime, e.g. from a prompt topic.) */
export function hasKey(key: string): key is StringKey {
  return Object.hasOwn(sv, key);
}

/** The text with its first letter in upper case ("du drog …" → "Du drog …"). */
export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}
