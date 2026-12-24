/**
 * Room codes, room secrets and the join link (PLAN.md §6.2).
 *
 *   https://<user>.github.io/<repo>/#/join?r=<roomId>&k=<roomSecret>
 *
 * The secret is the Trystero room password, so it encrypts signaling. It lives
 * in the URL fragment, which browsers never send to the web server.
 * Randomness is passed in (`randomBytes`), so these functions stay pure.
 *
 * **Join codes (Phase 8).** A room made with `newRoom` can also be joined by
 * typing one 16-character code, shown as `ABCD-EFGH-JKMN-PQRS`. The first 10
 * characters are the room ID and the whole code is the secret (80 random
 * bits), so the code alone is enough to join and the link carries the same
 * two values.
 */

/** Crockford base32: no I, L, O or U, so a code typed by hand is hard to get wrong. */
export const ROOM_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const ROOM_ID_LENGTH = 10;
export const ROOM_SECRET_BYTES = 16;

export type RandomBytes = (n: number) => Uint8Array;

/** A new room ID: 10 base32 characters. */
export function newRoomId(randomBytes: RandomBytes): string {
  return Array.from(randomBytes(ROOM_ID_LENGTH), (b) => ROOM_ALPHABET[b % 32]).join("");
}

const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** base64url without padding. */
export function base64url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a = 0, b = 0, c = 0] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | (b << 8) | c;
    const chars = [n >> 18, (n >> 12) & 63, (n >> 6) & 63, n & 63].map((x) => B64URL[x]);
    out += chars.slice(0, Math.min(4, bytes.length - i + 1)).join("");
  }
  return out;
}

/** A new room secret: 16 random bytes, base64url (22 characters). */
export function newRoomSecret(randomBytes: RandomBytes): string {
  return base64url(randomBytes(ROOM_SECRET_BYTES));
}

/** Normalise a room ID typed by hand: upper case, no spaces or dashes, O→0, I/L→1. */
export function normaliseRoomId(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

export function isRoomId(value: string): boolean {
  return value.length === ROOM_ID_LENGTH && [...value].every((c) => ROOM_ALPHABET.includes(c));
}

export const JOIN_CODE_LENGTH = 16;

/** A secret is either a typed join code (16 base32 characters) or 22+ base64url characters. */
export function isRoomSecret(value: string): boolean {
  return isJoinCode(value) || /^[A-Za-z0-9_-]{22,}$/.test(value);
}

function isJoinCode(value: string): boolean {
  return value.length === JOIN_CODE_LENGTH && [...value].every((c) => ROOM_ALPHABET.includes(c));
}

/** A new room that can be joined by link, QR code or a typed join code. */
export function newRoom(randomBytes: RandomBytes): RoomRef {
  const code = Array.from(randomBytes(JOIN_CODE_LENGTH), (b) => ROOM_ALPHABET[b % 32]).join("");
  return { roomId: code.slice(0, ROOM_ID_LENGTH), secret: code };
}

/** The typed join code for a room ("ABCD-EFGH-JKMN-PQRS"), or null if the room has none. */
export function formatJoinCode(room: RoomRef): string | null {
  if (!isJoinCode(room.secret) || !room.secret.startsWith(room.roomId)) return null;
  return room.secret.match(/.{4}/g)?.join("-") ?? null;
}

/** Read a typed join code (case, spaces, dashes and O/I/L mix-ups forgiven); null if invalid. */
export function parseJoinCode(input: string): RoomRef | null {
  const code = normaliseRoomId(input);
  return isJoinCode(code) ? { roomId: code.slice(0, ROOM_ID_LENGTH), secret: code } : null;
}

export interface RoomRef {
  readonly roomId: string;
  readonly secret: string;
}

/** The join link for a room. `appUrl` is the app's base URL, e.g. "https://x.github.io/cards/". */
export function joinUrl(appUrl: string, room: RoomRef): string {
  const base = appUrl.split("#")[0] ?? appUrl;
  return `${base}#/join?r=${room.roomId}&k=${room.secret}`;
}

/** Read the room from a join link or fragment ("#/join?r=…&k=…"); null if it isn't a valid one. */
export function parseJoinFragment(urlOrHash: string): RoomRef | null {
  const hash = urlOrHash.includes("#") ? urlOrHash.slice(urlOrHash.indexOf("#") + 1) : urlOrHash;
  const [path, query = ""] = hash.split("?");
  if (path !== "/join") return null;
  const params = new Map(
    query.split("&").map((pair) => {
      const [key = "", value = ""] = pair.split("=");
      return [key, value] as const;
    }),
  );
  const roomId = normaliseRoomId(params.get("r") ?? "");
  const secret = decodeURIComponent(params.get("k") ?? "");
  return isRoomId(roomId) && isRoomSecret(secret) ? { roomId, secret } : null;
}
