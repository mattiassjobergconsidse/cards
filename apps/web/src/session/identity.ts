/**
 * Who this device is: a secret player token (reclaims your seat after a
 * reload or a dropped connection) and the last name used. Ported from brew
 * (without player colours: card games have none).
 *
 * The token is kept in localStorage, so it survives closing the tab. In
 * `net=tabs` mode (several tabs as several players) it's kept per tab in
 * sessionStorage instead, or every tab would be the same player.
 */
import { base64url, MAX_NAME_LENGTH } from "@cards/protocol";
import type { NetMode } from "./config";

const TOKEN_KEY = "cards.token";
const PROFILE_KEY = "cards.profile";
const JOINED_KEY = "cards.joined";

export interface Profile {
  readonly name: string;
}

/** Storage that may be missing or throw (private mode): every access is guarded. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function safeGet(store: KeyValue | undefined, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(store: KeyValue | undefined, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Not persisted; fine for this visit.
  }
}

export function newToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(24)));
}

export function playerToken(
  net: NetMode,
  stores: { local?: KeyValue; session?: KeyValue } = {
    local: globalThis.localStorage,
    session: globalThis.sessionStorage,
  },
): string {
  const store = net === "tabs" ? stores.session : stores.local;
  const existing = safeGet(store, TOKEN_KEY);
  if (existing && existing.length >= 16) return existing;
  const token = newToken();
  safeSet(store, TOKEN_KEY, token);
  return token;
}

export function loadProfile(store: KeyValue | undefined = globalThis.localStorage): Profile {
  try {
    const raw = JSON.parse(safeGet(store, PROFILE_KEY) ?? "{}") as Partial<Profile>;
    return { name: typeof raw.name === "string" ? raw.name.slice(0, MAX_NAME_LENGTH) : "" };
  } catch {
    return { name: "" };
  }
}

export function saveProfile(
  profile: Profile,
  store: KeyValue | undefined = globalThis.localStorage,
): void {
  safeSet(store, PROFILE_KEY, JSON.stringify(profile));
}

/** The room this tab joined as a player: a reload rejoins it without the form. */
export function joinedRoom(store: KeyValue | undefined = globalThis.sessionStorage): string | null {
  return safeGet(store, JOINED_KEY);
}

export function rememberJoined(
  roomId: string,
  store: KeyValue | undefined = globalThis.sessionStorage,
): void {
  safeSet(store, JOINED_KEY, roomId);
}
