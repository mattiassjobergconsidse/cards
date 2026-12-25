/**
 * Host migration (PLAN.md §6, ported from brew): if the host's device disappears during a
 * game, the successor's device takes over from the host's latest backup.
 *
 * - The host sends the successor a **backup**: the saved snapshot without the
 *   game state (the successor replays the log) and with every device token
 *   replaced by its SHA-256 hash, so the successor can recognise players
 *   without being able to pose as them.
 * - `adoptBackup` turns a backup into a snapshot the successor's device can
 *   host from: its own token back in clear, it is now the host, the epoch is
 *   one higher (a returning old host learns it was replaced).
 *
 * Trade-off (accepted among friends, PLAN.md): the successor's device holds
 * the game's seed, so in principle it could work out coming draws.
 */
import { type Registry, replay } from "@cards/engine";
import type { HostGameRecord, HostPlayerRecord, HostSnapshot } from "./store";

export const HASHED = "sha256:";

/** A token's SHA-256 (hex) with the `sha256:` prefix. Already-hashed tokens stay as they are. */
export async function hashToken(token: string): Promise<string> {
  if (token.startsWith(HASHED)) return token;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return HASHED + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface HostBackup {
  readonly kind: "cards-backup";
  readonly snapshot: Omit<HostSnapshot, "game" | "hostToken"> & {
    readonly game: Omit<HostGameRecord, "state"> | null;
  };
}

/** The successor's copy of a snapshot: no state, no tokens in clear. */
export async function makeBackup(snapshot: HostSnapshot): Promise<HostBackup> {
  const { game, hostToken: _hostToken, ...rest } = snapshot;
  const players = await Promise.all(
    snapshot.players.map(async (p) => ({ ...p, token: await hashToken(p.token) })),
  );
  return {
    kind: "cards-backup",
    snapshot: {
      ...rest,
      players,
      game: game
        ? { setup: game.setup, seed: game.seed, log: game.log, version: game.version }
        : null,
    },
  };
}

function isBackup(x: unknown): x is HostBackup {
  const b = x as Partial<HostBackup> | null;
  return (
    !!b &&
    b.kind === "cards-backup" &&
    !!b.snapshot &&
    Array.isArray(b.snapshot.players) &&
    typeof b.snapshot.roomId === "string"
  );
}

/**
 * Make the successor's device the host: rebuild the game state from the log,
 * put this device's token back in clear on its own seat and mark it the host.
 * Throws if the backup is malformed or this device has no seat in it.
 */
export async function adoptBackup(
  backup: unknown,
  myToken: string,
  registry: Registry,
): Promise<HostSnapshot> {
  if (!isBackup(backup)) throw new Error("not a host backup");
  const s = backup.snapshot;
  const mine = await hashToken(myToken);
  if (!s.players.some((p) => p.token === mine))
    throw new Error("this device has no seat in the backup");
  const players: HostPlayerRecord[] = s.players.map((p) => {
    if (p.token !== mine) return { ...p, host: false };
    // The new host plays its own seat: never a computer standing in for it.
    const { standIn: _, ...own } = p;
    return { ...own, token: myToken, host: true };
  });
  const game = s.game
    ? { ...s.game, state: replay(s.game.setup, s.game.seed, s.game.log, registry) }
    : null;
  return { ...s, players, game, hostToken: myToken, epoch: (s.epoch ?? 0) + 1 };
}
