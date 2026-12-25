/**
 * Host persistence (PLAN.md §6, ported from brew): after every change the host saves a
 * snapshot (lobby, setup, seed, the action log and the state) so a reloaded
 * host tab can pick up the same game in the same room. Two stores:
 * `MemoryHostStore` (tests) and `IndexedDbHostStore` (the browser).
 */
import type { Action, GameSetup, GameState, PlayerId } from "@cards/engine";
import type { BotLevel, HostMessage, LobbySettings } from "@cards/protocol";
import { wireCopy } from "./transport";

export interface HostPlayerRecord {
  readonly id: PlayerId;
  /** The device's secret player token (never sent to other players). */
  readonly token: string;
  readonly name: string;
  readonly ready: boolean;
  readonly host: boolean;
  /** A computer player run by the host ; absent for people. */
  readonly bot?: BotLevel;
  /** A person who is away, played by a computer at this level until they're back. */
  readonly standIn?: BotLevel;
}

export interface HostGameRecord {
  readonly setup: GameSetup;
  readonly seed: string;
  readonly log: readonly Action[];
  readonly state: GameState;
  readonly version: number;
}

/** Recent acks per player, so a retried intent gets its original answer. */
export type AckMemory = Readonly<Record<PlayerId, readonly (HostMessage & { t: "ack" })[]>>;

export interface HostSnapshot {
  readonly schema: 1;
  readonly roomId: string;
  readonly secret: string;
  readonly hostToken: string;
  /** Players in seat order. */
  readonly players: readonly HostPlayerRecord[];
  readonly settings: LobbySettings;
  readonly nextPlayer: number;
  readonly game: HostGameRecord | null;
  readonly acks: AckMemory;
  readonly savedAt: number;
  /** Host migration : how many times the host has moved; absent = 0. */
  readonly epoch?: number;
}

export interface HostStore {
  load(roomId: string): Promise<HostSnapshot | null>;
  save(snapshot: HostSnapshot): Promise<void>;
  remove(roomId: string): Promise<void>;
  /** The most recently saved snapshot (to offer "resume game" after a reload). */
  latest(): Promise<HostSnapshot | null>;
}

export class MemoryHostStore implements HostStore {
  private readonly rooms = new Map<string, HostSnapshot>();
  saves = 0;

  async load(roomId: string) {
    const s = this.rooms.get(roomId);
    return s ? wireCopy(s) : null;
  }
  async save(snapshot: HostSnapshot) {
    this.saves += 1;
    this.rooms.set(snapshot.roomId, wireCopy(snapshot));
  }
  async remove(roomId: string) {
    this.rooms.delete(roomId);
  }
  async latest() {
    const all = [...this.rooms.values()].sort((a, b) => b.savedAt - a.savedAt);
    return all[0] ? wireCopy(all[0]) : null;
  }
}

const STORE = "hosts";

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Browser store: one record per room in IndexedDB database `dbName` (default "cards"). */
export class IndexedDbHostStore implements HostStore {
  private db: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly dbName = "cards",
    private readonly factory: IDBFactory = globalThis.indexedDB,
  ) {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const r = this.factory.open(this.dbName, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore(STORE, { keyPath: "roomId" });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return this.db;
  }

  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
    const db = await this.open();
    return request(fn(db.transaction(STORE, mode).objectStore(STORE)));
  }

  async load(roomId: string) {
    return ((await this.tx("readonly", (s) => s.get(roomId))) as HostSnapshot | undefined) ?? null;
  }
  async save(snapshot: HostSnapshot) {
    await this.tx("readwrite", (s) => s.put(wireCopy(snapshot)));
  }
  async remove(roomId: string) {
    await this.tx("readwrite", (s) => s.delete(roomId));
  }
  async latest() {
    const all = (await this.tx("readonly", (s) => s.getAll())) as HostSnapshot[];
    return all.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
  }
}
