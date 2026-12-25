/**
 * Game history and stats (PLAN.md Phase 10, ported from brew and made
 * game-generic): every finished game this device played is saved in
 * IndexedDB — the game, who played, totals and places. Nothing leaves the
 * device. "Best" follows the game: in Hollywood the lowest total is best.
 */
import type { PlayerId, PlayerView } from "@cards/engine";
import type { LobbyPlayer } from "@cards/protocol";

export interface HistoryPlayer {
  readonly id: PlayerId;
  readonly name: string;
  readonly score: number;
  readonly place: number;
  readonly bot: boolean;
}

export interface GameRecord {
  /** Room + final standings: the same finished game is saved once. */
  readonly id: string;
  readonly game: string;
  readonly finishedAt: number;
  readonly rounds: number;
  /** Lower totals are better (Hollywood: penalty points). */
  readonly lowWins: boolean;
  /** This device's player, if it had a seat. */
  readonly me: PlayerId | null;
  readonly players: readonly HistoryPlayer[];
}

/** Games whose totals count against you. */
const LOW_WINS: ReadonlySet<string> = new Set(["hollywood"]);

/** Build the record of a finished game from the final view. */
export function recordOf(
  roomId: string,
  view: PlayerView,
  lobby: readonly LobbyPlayer[],
  now: number,
): GameRecord {
  const places = new Map<PlayerId, number>();
  let place = 1;
  for (const group of view.ranking ?? []) {
    for (const p of group) places.set(p, place);
    place += group.length;
  }
  const players = view.seatOrder
    .map((id) => ({
      id,
      name: view.players[id]?.name ?? id,
      score: view.players[id]?.score ?? 0,
      place: places.get(id) ?? view.seatOrder.length,
      bot: lobby.find((l) => l.id === id)?.bot != null,
    }))
    .sort((a, b) => a.place - b.place || a.id.localeCompare(b.id));
  return {
    id: `${roomId}:${players.map((p) => `${p.id}=${p.score}`).join(",")}`,
    game: view.game,
    finishedAt: now,
    rounds: view.results.length,
    lowWins: LOW_WINS.has(view.game),
    me: view.viewer === "spectator" ? null : view.viewer,
    players,
  };
}

export interface Stats {
  readonly played: number;
  readonly wins: number;
  /** Best total (lowest where low wins). */
  readonly best: number | null;
  readonly average: number | null;
  readonly averagePlace: number | null;
}

export function statsOf(games: readonly GameRecord[]): Stats {
  const mine = games.flatMap((g) => {
    const me = g.players.find((p) => p.id === g.me);
    return me ? [{ ...me, lowWins: g.lowWins }] : [];
  });
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const low = mine.every((p) => p.lowWins);
  const scores = mine.map((p) => p.score);
  return {
    played: mine.length,
    wins: mine.filter((p) => p.place === 1).length,
    best: scores.length ? (low ? Math.min(...scores) : Math.max(...scores)) : null,
    average: avg(scores),
    averagePlace: avg(mine.map((p) => p.place)),
  };
}

// ── IndexedDB ─────────────────────────────────────────────────────────────────

const DB = "cards-history";
const STORE = "games";
/** Keep the newest games only. */
export const MAX_GAMES = 200;

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function loadGames(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<GameRecord[]> {
  if (!factory) return [];
  try {
    const db = await open(factory);
    try {
      const all = await request(db.transaction(STORE).objectStore(STORE).getAll());
      return (all as GameRecord[]).sort((a, b) => b.finishedAt - a.finishedAt);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

/** Save a finished game (once; a second save of the same game changes nothing). */
export async function saveGame(
  record: GameRecord,
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<void> {
  if (!factory) return;
  const db = await open(factory);
  try {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    if (await request(store.get(record.id))) return;
    await request(store.add(record));
  } finally {
    db.close();
  }
  const games = await loadGames(factory);
  if (games.length > MAX_GAMES) {
    const db2 = await open(factory);
    try {
      const store = db2.transaction(STORE, "readwrite").objectStore(STORE);
      for (const old of games.slice(MAX_GAMES)) await request(store.delete(old.id));
    } finally {
      db2.close();
    }
  }
}

export async function clearGames(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): Promise<void> {
  if (!factory) return;
  const db = await open(factory);
  try {
    await request(db.transaction(STORE, "readwrite").objectStore(STORE).clear());
  } finally {
    db.close();
  }
}
