/**
 * Host preferences kept on the device in IndexedDB (PLAN.md Phase 7, ported
 * from brew): the last settings used for each game, so the next room starts
 * with the same house rules and answer time. The dealer is not remembered
 * (the players differ from game to game).
 */
import type { Registry } from "@cards/engine";
import { type LobbySettings, settingsProblem } from "@cards/protocol";

const DB = "cards-prefs";
const STORE = "kv";
const key = (game: string) => `settings:${game}`;

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function run<T>(
  factory: IDBFactory,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await open(factory);
  try {
    return await new Promise<T>((resolve, reject) => {
      const r = fn(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}

/**
 * The settings this device last hosted `game` with, or null (none, unreadable,
 * or no longer valid for this build's rules).
 */
export async function loadSettings(
  game: string,
  registry: Registry,
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<LobbySettings | null> {
  if (!factory) return null;
  try {
    const raw = (await run(factory, "readonly", (s) => s.get(key(game)))) as unknown;
    if (typeof raw !== "object" || raw === null) return null;
    const settings = { ...(raw as LobbySettings), game, dealer: "random" as const };
    return settingsProblem(settings, registry) === null ? settings : null;
  } catch {
    return null;
  }
}

export async function saveSettings(
  settings: LobbySettings,
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<void> {
  if (!factory) return;
  try {
    const { game, houseRules, claimSeconds } = settings;
    const value = JSON.parse(JSON.stringify({ game, houseRules, claimSeconds }));
    await run(factory, "readwrite", (s) => s.put(value, key(game)));
  } catch {
    // Not remembered this time; the game is unaffected.
  }
}
