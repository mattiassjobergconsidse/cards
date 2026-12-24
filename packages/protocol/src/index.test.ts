import { ENGINE_API_VERSION } from "@cards/engine";
import { createRegistry } from "@cards/games";
import { describe, expect, it } from "vitest";
import {
  base64url,
  DEFAULT_CLAIM_SECONDS,
  defaultLobbySettings,
  formatJoinCode,
  isRoomId,
  isRoomSecret,
  joinUrl,
  lobbyChangeSchema,
  lobbyViewSchema,
  newRoom,
  newRoomId,
  newRoomSecret,
  normaliseRoomId,
  PROTOCOL_ENGINE_API,
  PROTOCOL_VERSION,
  parseClientMessage,
  parseHostMessage,
  parseJoinCode,
  parseJoinFragment,
  ROOM_ALPHABET,
  seatRange,
  settingsProblem,
} from "./index";

const bytes = (...b: number[]) => Uint8Array.from(b);
const counting = (n: number) => Uint8Array.from({ length: n }, (_, i) => i * 7);

describe("versions", () => {
  it("has a protocol version tied to the engine API", () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(PROTOCOL_ENGINE_API).toBe(ENGINE_API_VERSION);
  });
});

describe("room codes and links (PLAN.md §6.2)", () => {
  it("makes 10-character base32 room IDs and 22-character secrets", () => {
    const id = newRoomId(counting);
    expect(id).toHaveLength(10);
    expect([...id].every((c) => ROOM_ALPHABET.includes(c))).toBe(true);
    expect(isRoomId(id)).toBe(true);
    const secret = newRoomSecret(counting);
    expect(secret).toHaveLength(22);
    expect(isRoomSecret(secret)).toBe(true);
  });

  it("encodes base64url without padding", () => {
    expect(base64url(bytes())).toBe("");
    expect(base64url(bytes(0xff))).toBe("_w");
    expect(base64url(bytes(0xfb, 0xff))).toBe("-_8");
    expect(base64url(bytes(0x4d, 0x61, 0x6e))).toBe("TWFu");
  });

  it("normalises hand-typed codes", () => {
    expect(normaliseRoomId("abcd-efgh o1")).toBe("ABCDEFGH01");
    expect(normaliseRoomId("il")).toBe("11");
    expect(isRoomId("ABCDEFGHIK")).toBe(false); // I is not in the alphabet
    expect(isRoomId("ABC")).toBe(false);
    expect(isRoomSecret("short")).toBe(false);
  });

  it("makes rooms joinable by one typed code", () => {
    const room = newRoom(counting);
    expect(room.secret).toHaveLength(16);
    expect(room.secret.startsWith(room.roomId)).toBe(true);
    expect(isRoomId(room.roomId) && isRoomSecret(room.secret)).toBe(true);
    const code = formatJoinCode(room) as string;
    expect(code).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
    expect(parseJoinCode(code)).toEqual(room);
    expect(parseJoinCode(` ${code.toLowerCase().replaceAll("-", " ")} `)).toEqual(room);
    expect(parseJoinCode(code.replaceAll("0", "o"))).toEqual(room);
    expect(parseJoinCode("ABCD-EFGH")).toBeNull();
    expect(parseJoinCode("ABCD-EFGH-JKMN-PQR!")).toBeNull();
    // A link-only room (long secret) has no typed code.
    expect(formatJoinCode({ roomId: room.roomId, secret: newRoomSecret(counting) })).toBeNull();
    expect(formatJoinCode({ roomId: "ZZZZZZZZZZ", secret: room.secret })).toBeNull();
    expect(parseJoinFragment(joinUrl("https://x/", room))).toEqual(room);
  });

  it("builds and reads join links", () => {
    const room = { roomId: "ABCDEFGH01", secret: "abcdefghijklmnopqrstuv" };
    const url = joinUrl("https://x.github.io/cards/#/old", room);
    expect(url).toBe("https://x.github.io/cards/#/join?r=ABCDEFGH01&k=abcdefghijklmnopqrstuv");
    expect(parseJoinFragment(url)).toEqual(room);
    expect(parseJoinFragment("#/join?r=abcd-efgh-01&k=abcdefghijklmnopqrstuv")).toEqual(room);
    expect(parseJoinFragment("/join?k=abcdefghijklmnopqrstuv&r=ABCDEFGH01")).toEqual(room);
    expect(parseJoinFragment("#/game")).toBeNull();
    expect(parseJoinFragment("#/join?r=ABCDEFGH01")).toBeNull();
    expect(parseJoinFragment("#/join?r=BAD&k=abcdefghijklmnopqrstuv")).toBeNull();
    expect(parseJoinFragment("#/join")).toBeNull();
  });
});

describe("client messages", () => {
  const hello = { t: "hello", protocol: 1, build: "b", playerToken: "x".repeat(16), name: " Ada " };

  it("accepts every kind, trimming names", () => {
    expect(parseClientMessage(hello)).toEqual({ ...hello, name: "Ada" });
    for (const m of [
      { t: "intent", seq: 1, action: { type: "step", player: "p1", name: "drawStock" } },
      {
        t: "intent",
        seq: 2,
        action: {
          type: "step",
          player: "p1",
          name: "meld",
          payload: { melds: [{ cards: ["c1"] }] },
        },
      },
      {
        t: "intent",
        seq: 3,
        action: { type: "answerPrompt", player: "p1", prompt: "p4", answer: null },
      },
      { t: "intent", seq: 4, action: { type: "commit", player: "p1", payload: 3 } },
      {
        t: "intent",
        seq: 5,
        action: { type: "react", player: "p1", reaction: "r2", answer: "buy" },
      },
      {
        t: "intent",
        seq: 6,
        action: { type: "arrange", player: "p1", zone: "hand:p1", order: ["c2", "c1"] },
      },
      { t: "lobby", change: { kind: "ready", ready: true } },
      { t: "lobby", change: { kind: "kick", player: "p2" } },
      {
        t: "lobby",
        change: { kind: "settings", settings: { houseRules: { jokers: 4 }, claimSeconds: null } },
      },
      { t: "lobby", change: { kind: "addBot", name: "Robot", level: "easy" } },
      { t: "ping", ts: 5 },
      { t: "watch", protocol: 1, build: "dev" },
      { t: "peek", protocol: 1, build: "dev" },
      { t: "lobby", change: { kind: "playAgain" } },
      { t: "takeover", epoch: 2 },
    ])
      expect(parseClientMessage(m), JSON.stringify(m)).toEqual(m);
  });

  it("rejects anything malformed", () => {
    for (const m of [
      null,
      "hello",
      { t: "nope" },
      { ...hello, playerToken: "short" },
      { ...hello, name: "" },
      { ...hello, name: "x".repeat(21) },
      { ...hello, color: "red" },
      { ...hello, extra: 1 },
      { t: "takeover", epoch: 0 },
      { t: "intent", seq: 0, action: { type: "step", player: "p1", name: "draw" } },
      {
        t: "intent",
        seq: 1,
        action: { type: "step", player: "p1", name: "draw", payload: undefined, x: 1 },
      },
      { t: "intent", seq: 1, action: { type: "bogus", player: "p1" } },
      { t: "intent", seq: 1, action: { type: "commit", player: "p1" } },
      { t: "intent", seq: 1, action: { type: "closeReaction", player: "@host", reaction: "r1" } },
      {
        t: "intent",
        seq: 1,
        action: { type: "arrange", player: "p1", zone: "hand:p1", order: [1] },
      },
      { t: "lockstep", round: 1, tick: 0, choice: "draw" },
      { t: "watch", protocol: 1, build: "dev", playerToken: "x".repeat(20) },
      { t: "watch", protocol: 1 },
      { t: "lobby", change: { kind: "color", color: "red" } },
      { t: "lobby", change: { kind: "settings", settings: { claimSeconds: 1 } } },
      { t: "lobby", change: { kind: "settings", settings: { boardSide: "testTubes" } } },
      { t: "lobby", change: { kind: "addBot", name: "R", level: "genius" } },
      { t: "lobby", change: { kind: "seatOrder", order: Array(9).fill("p") } },
    ])
      expect(parseClientMessage(m), JSON.stringify(m)).toBeNull();
  });
});

describe("host messages", () => {
  const lobby = {
    players: [{ id: "p1", name: "Ada", ready: true, connected: true, host: true, bot: null }],
    settings: defaultLobbySettings("hollywood"),
    started: false,
    minPlayers: 4,
    maxPlayers: 6,
    watchers: 0,
    successor: null,
    epoch: 0,
  };
  const state = {
    t: "state",
    version: 3,
    view: { round: 1 },
    events: [{ type: "gameStarted" }],
    actions: [],
  };

  it("accepts every kind", () => {
    for (const m of [
      { t: "welcome", seat: "p1", lobby, lastSeq: 0 },
      { t: "welcome", seat: null, lobby, lastSeq: 3 },
      { t: "reject", reason: "replaced" },
      { t: "lobby", lobby },
      { ...state, deadline: null },
      { ...state, deadline: { reaction: "r4", msLeft: 7500 } },
      { t: "ack", seq: 1, ok: false, error: { code: "INVALID_PAYLOAD", message: "no" } },
      { t: "ack", seq: 1, ok: true },
      { t: "pong", ts: 1 },
      { t: "backup", backup: { kind: "cards-backup", snapshot: {} } },
      { t: "lobby", lobby: { ...lobby, successor: "p2", epoch: 3 } },
    ])
      expect(parseHostMessage(m), JSON.stringify(m)).toEqual(m);
  });

  it("rejects anything malformed", () => {
    for (const m of [
      { t: "reject", reason: "bored" },
      { t: "welcome", seat: "p1", lobby },
      state,
      { ...state, deadline: { reaction: "r1", msLeft: -1 } },
      { t: "state", version: 1, view: [], events: [], actions: [], deadline: null },
      { t: "state", version: 1, view: {}, events: [1], actions: [], deadline: null },
      { t: "lobby", lobby: { ...lobby, started: "no" } },
      { t: "lobby", lobby: { ...lobby, watchers: -1 } },
      { t: "lobby", lobby: { ...lobby, epoch: -1 } },
      { t: "lobby", lobby: { ...lobby, players: [{ ...lobby.players[0], color: "red" }] } },
      { t: "backup", backup: "everything" },
    ])
      expect(parseHostMessage(m), JSON.stringify(m)).toBeNull();
  });

  it("lobby schemas match the defaults", () => {
    expect(lobbyViewSchema.parse(lobby)).toEqual(lobby);
    expect(lobbyChangeSchema.parse({ kind: "start" })).toEqual({ kind: "start" });
  });
});

describe("game-generic settings (PLAN.md §6.2)", () => {
  const registry = createRegistry();

  it("default settings: the game's rules, a random dealer, 8 seconds to answer", () => {
    expect(defaultLobbySettings("hollywood")).toEqual({
      game: "hollywood",
      houseRules: {},
      dealer: "random",
      claimSeconds: DEFAULT_CLAIM_SECONDS,
    });
    expect(DEFAULT_CLAIM_SECONDS).toBe(8);
    expect(seatRange(defaultLobbySettings("hollywood"), registry)).toEqual({ min: 4, max: 6 });
  });

  it("checks the game and its house rules against the registry", () => {
    const ok = defaultLobbySettings("hollywood");
    expect(settingsProblem(ok, registry)).toBeNull();
    expect(
      settingsProblem({ ...ok, houseRules: { jokers: 6, goOutBonus: 10 } }, registry),
    ).toBeNull();
    expect(settingsProblem({ ...ok, claimSeconds: null, dealer: "p2" }, registry)).toBeNull();
    expect(settingsProblem({ ...ok, game: "chess" }, registry)).toBe("unknown game chess");
    expect(settingsProblem({ ...ok, houseRules: { jokers: 9 } }, registry)).toMatch(/jokers/);
    expect(settingsProblem({ ...ok, houseRules: { flying: true } }, registry)).toMatch(
      /unknown house rule flying/,
    );
    expect(settingsProblem({ ...ok, claimSeconds: 2 }, registry)).toBe("malformed settings");
    expect(settingsProblem({ ...ok, extra: 1 }, registry)).toBe("malformed settings");
    expect(settingsProblem(null, registry)).toBe("malformed settings");
  });
});

describe("unique names", () => {
  it("compares names without case and spaces, and numbers duplicates", async () => {
    const { sameName, uniqueName, MAX_NAME_LENGTH } = await import("./lobby");
    expect(sameName(" Bo", "bo ")).toBe(true);
    expect(sameName("Bo", "Bob")).toBe(false);
    expect(uniqueName("Cy", ["Bo"])).toBe("Cy");
    expect(uniqueName("Bo", ["bo", "Bo 2"])).toBe("Bo 3");
    const long = "x".repeat(MAX_NAME_LENGTH);
    const made = uniqueName(long, [long]);
    expect(made).toHaveLength(MAX_NAME_LENGTH);
    expect(made.endsWith(" 2")).toBe(true);
  });
});
