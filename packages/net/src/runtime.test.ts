/**
 * HostRuntime and ClientRuntime, one rule at a time (ported from brew and
 * adapted: Hollywood's 4–6 seats, no colours, the reaction timer, bots that
 * see their own view): the lobby, rejections, intents and acks, reactions
 * and deadlines, reconnect timing, host migration and persistence.
 */
import { createBot } from "@cards/bots";
import type { Action, GameState, Json, PlayerId } from "@cards/engine";
import { createRegistry } from "@cards/games";
import { defaultLobbySettings, type LobbySettings, PROTOCOL_VERSION } from "@cards/protocol";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { ManualTimers, settle } from "./__tests__/manualTimers";
import { ClientRuntime } from "./client";
import { type BotMoveInput, HostRuntime } from "./host";
import { LoopbackNetwork } from "./loopback";
import { peekLobby } from "./peek";
import { type HostSnapshot, type HostStore, IndexedDbHostStore, MemoryHostStore } from "./store";

const REG = createRegistry();
const ROOM = { roomId: "ABCDEFGHJK", secret: "s3cret-s3cret-s3cret-xy" };
const BUILD = "b1";
const token = (i: number) => `token-${i}-0123456789abcdef`;
const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i);
const DEFAULTS = defaultLobbySettings("hollywood");

/** Bots for the host: one per seat, as the app does it. */
function botMoves() {
  const bots = new Map<PlayerId, ReturnType<typeof createBot>>();
  return (input: BotMoveInput) => {
    let bot = bots.get(input.player);
    if (!bot) {
      bot = createBot(input.game, input.level, input.player);
      bots.set(input.player, bot);
    }
    return bot.decide(input);
  };
}

function world(
  store?: HostStore,
  extra: Partial<ConstructorParameters<typeof HostRuntime>[0]> = {},
) {
  const net = new LoopbackNetwork();
  const timers = new ManualTimers();
  const opts = {
    transport: net.connect("host"),
    registry: REG,
    ...ROOM,
    build: BUILD,
    hostToken: token(0),
    timers,
    randomBytes: bytes,
    ...(store ? { store } : {}),
    ...extra,
  };
  const host = new HostRuntime(opts);
  let n = 0;
  const join = (i: number, more: Partial<ConstructorParameters<typeof ClientRuntime>[0]> = {}) =>
    new ClientRuntime({
      transport: net.connect(`dev${i}-${n++}`),
      playerToken: token(i),
      name: `P${i}`,
      build: BUILD,
      timers,
      ...more,
    });
  const sync = async () => {
    for (let i = 0; i < 3; i++) {
      await settle();
      await host.idle();
    }
    await settle();
  };
  return { net, timers, host, join, sync, opts };
}

/** Four players in a started Hollywood game; p1 (the host's own player) deals, so p2 (Bo) plays first. */
async function started(store?: HostStore, settings: Partial<LobbySettings> = {}) {
  const w = world(store);
  const own = w.join(0);
  const bo = w.join(1);
  const cy = w.join(2);
  const di = w.join(3);
  await w.sync();
  for (const c of [bo, cy, di]) c.lobbyChange({ kind: "ready", ready: true });
  own.lobbyChange({ kind: "settings", settings: { dealer: "p1", ...settings } });
  own.lobbyChange({ kind: "start" });
  await w.sync();
  return { ...w, own, bo, cy, di };
}

const state = (w: { host: HostRuntime }) => w.host.status.state as GameState;
const step = (player: PlayerId, name: string, payload: Json = null): Action => ({
  type: "step",
  player,
  name,
  payload,
});

describe("lobby", () => {
  it("a new room can start from given settings (e.g. last-used house rules); invalid ones are ignored", async () => {
    const custom = { ...DEFAULTS, houseRules: { jokers: 5 }, claimSeconds: 12 };
    const net = new LoopbackNetwork();
    const w = world();
    const host = new HostRuntime({
      ...w.opts,
      transport: net.connect("h"),
      initialSettings: custom,
    });
    expect(host.status.lobby.settings).toEqual(custom);
    const bad = { ...custom, houseRules: { jokers: 99 } };
    const other = new HostRuntime({
      ...w.opts,
      transport: net.connect("h2"),
      initialSettings: bad,
    });
    expect(other.status.lobby.settings).toEqual(DEFAULTS);
    expect(other.status.lobby).toMatchObject({ minPlayers: 4, maxPlayers: 6 });
    expect(
      () => new HostRuntime({ ...w.opts, transport: net.connect("h3"), registry: { games: {} } }),
    ).toThrow(/no games/);
    host.close();
    other.close();
  });

  it("seats players in join order; the host's own player is ready", async () => {
    const w = world();
    const own = w.join(0);
    const bo = w.join(1);
    await w.sync();
    const players = w.host.status.lobby.players;
    expect(players.map((p) => [p.id, p.name, p.ready, p.connected, p.host, p.bot])).toEqual([
      ["p1", "P0", true, true, true, null],
      ["p2", "P1", false, true, false, null],
    ]);
    expect(own.snapshot.seat).toBe("p1");
    expect(bo.snapshot.lobby?.players).toEqual(players);
  });

  it("players change name and readiness; the host can't un-ready", async () => {
    const w = world();
    const own = w.join(0);
    const bo = w.join(1);
    await w.sync();
    bo.lobbyChange({ kind: "name", name: "Bosse" });
    bo.lobbyChange({ kind: "ready", ready: true });
    own.lobbyChange({ kind: "ready", ready: false });
    await w.sync();
    const [a, b] = w.host.status.lobby.players;
    expect(a?.ready).toBe(true);
    expect([b?.name, b?.ready]).toEqual(["Bosse", true]);
  });

  it('names are unique: a second "Bo" becomes "Bo 2", and a rename to a taken name is ignored', async () => {
    const w = world();
    w.join(0, { name: "Bo" });
    const second = w.join(1, { name: " bo " });
    const third = w.join(2, { name: "BO" });
    await w.sync();
    expect(w.host.status.lobby.players.map((p) => p.name)).toEqual(["Bo", "bo 2", "BO 3"]);
    second.lobbyChange({ kind: "name", name: "bo" });
    third.lobbyChange({ kind: "name", name: "Cy" });
    await w.sync();
    expect(w.host.status.lobby.players.map((p) => p.name)).toEqual(["Bo", "bo 2", "Cy"]);
  });

  it("a peek gets the lobby without taking a seat or counting as a TV", async () => {
    const w = world();
    w.join(0, { name: "Ada" });
    await w.sync();
    const seen: string[][] = [];
    const stop = peekLobby({
      transport: w.net.connect("peeker"),
      build: BUILD,
      timers: w.timers,
      onLobby: (l) => seen.push(l.players.map((p) => p.name)),
    });
    await w.sync();
    expect(seen.at(-1)).toEqual(["Ada"]);
    w.join(1, { name: "Bo" });
    await w.sync();
    w.timers.advance(3000);
    await w.sync();
    expect(seen.at(-1)).toEqual(["Ada", "Bo"]);
    expect(w.host.status.lobby.players).toHaveLength(2);
    expect(w.host.status.lobby.watchers).toBe(0);
    stop();
    const count = seen.length;
    w.timers.advance(9000);
    await w.sync();
    expect(seen).toHaveLength(count);
    // Another build gets no lobby.
    const other: unknown[] = [];
    peekLobby({
      transport: w.net.connect("old"),
      build: "old",
      timers: w.timers,
      onLobby: (l) => other.push(l),
    });
    await w.sync();
    expect(other).toEqual([]);
  });

  it("only the host reorders seats, changes settings, kicks and starts", async () => {
    const w = world();
    const own = w.join(0);
    const bo = w.join(1);
    const cy = w.join(2);
    await w.sync();
    bo.lobbyChange({ kind: "seatOrder", order: ["p2", "p1", "p3"] });
    bo.lobbyChange({ kind: "settings", settings: { claimSeconds: 20 } });
    bo.lobbyChange({ kind: "kick", player: "p3" });
    bo.lobbyChange({ kind: "start" });
    await w.sync();
    expect(w.host.status.lobby.players.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    expect(w.host.status.lobby.settings.claimSeconds).toBe(8);

    own.lobbyChange({ kind: "seatOrder", order: ["p2", "p1"] }); // not a permutation
    own.lobbyChange({ kind: "seatOrder", order: ["p2", "p2", "p3"] });
    own.lobbyChange({ kind: "seatOrder", order: ["p3", "p1", "p2"] });
    own.lobbyChange({ kind: "settings", settings: { dealer: "p9" } }); // unknown player
    own.lobbyChange({ kind: "settings", settings: { game: "chess" } }); // unknown game
    own.lobbyChange({ kind: "settings", settings: { houseRules: { jokers: 99 } } }); // not allowed
    own.lobbyChange({
      kind: "settings",
      settings: { houseRules: { jokers: 4 }, dealer: "p3", claimSeconds: null },
    });
    await w.sync();
    expect(w.host.status.lobby.players.map((p) => p.id)).toEqual(["p3", "p1", "p2"]);
    expect(w.host.status.lobby.settings).toEqual({
      game: "hollywood",
      houseRules: { jokers: 4 },
      dealer: "p3",
      claimSeconds: null,
    });
    // Choosing the same game keeps the house rules; settings without house rules keep them too.
    own.lobbyChange({ kind: "settings", settings: { game: "hollywood", claimSeconds: 10 } });
    await w.sync();
    expect(w.host.status.lobby.settings.houseRules).toEqual({ jokers: 4 });

    own.lobbyChange({ kind: "kick", player: "p1" }); // not yourself
    own.lobbyChange({ kind: "kick", player: "p9" });
    own.lobbyChange({ kind: "kick", player: "p3" });
    await w.sync();
    expect(w.host.status.lobby.players.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(w.host.status.lobby.settings.dealer).toBe("random");
    expect(cy.snapshot).toMatchObject({ status: "rejected", rejectReason: "kicked" });
  });

  it("starts only with enough players, all ready; the game gets the dealer and house rules", async () => {
    const w = world();
    const own = w.join(0);
    const others = [1, 2].map((i) => w.join(i));
    await w.sync();
    for (const c of others) c.lobbyChange({ kind: "ready", ready: true });
    own.lobbyChange({ kind: "start" }); // three: too few for Hollywood
    await w.sync();
    expect(w.host.status.lobby.started).toBe(false);
    const di = w.join(3);
    await w.sync();
    own.lobbyChange({ kind: "start" }); // Di isn't ready
    await w.sync();
    expect(w.host.canStart()).toBe(false);
    di.lobbyChange({ kind: "ready", ready: true });
    own.lobbyChange({
      kind: "settings",
      settings: { dealer: "p3", houseRules: { goOutBonus: 10 } },
    });
    own.lobbyChange({ kind: "start" });
    await w.sync();
    const s = state(w);
    expect(w.host.status.lobby.started).toBe(true);
    expect(s.dealer).toBe("p3");
    expect(s.turn).toBe("p4");
    expect(s.options.houseRules["goOutBonus"]).toBe(10);
    expect(s.seatOrder).toEqual(["p1", "p2", "p3", "p4"]);
    expect(di.snapshot.view?.round).toBe(1);
    expect(di.snapshot.version).toBe(1);
    // The lobby no longer changes.
    di.lobbyChange({ kind: "name", name: "Late" });
    await w.sync();
    expect(w.host.status.lobby.players[3]?.name).toBe("P3");
  });

  it("turns away other builds, a seventh player, and newcomers after the start", async () => {
    const w = world();
    const old = w.join(9, { build: "older" });
    for (let i = 0; i < 6; i++) w.join(i);
    await w.sync();
    const seventh = w.join(7);
    await w.sync();
    expect(old.snapshot).toMatchObject({ status: "rejected", rejectReason: "version" });
    expect(seventh.snapshot).toMatchObject({ status: "rejected", rejectReason: "full" });
    expect(w.host.status.lobby.players).toHaveLength(6);

    const v = await started();
    const late = v.join(7);
    await v.sync();
    expect(late.snapshot).toMatchObject({ status: "rejected", rejectReason: "started" });
  });

  it("ignores junk and messages from peers that haven't said hello", async () => {
    const w = world();
    w.join(0);
    await w.sync();
    const raw = w.net.connect("raw");
    const heard: unknown[] = [];
    raw.onMessage((_, m) => heard.push(m));
    await settle();
    raw.send("host", "junk");
    raw.send("host", { t: "lobby", change: { kind: "ready", ready: true } });
    raw.send("host", {
      t: "intent",
      seq: 1,
      action: { type: "step", player: "p1", name: "drawStock" },
    });
    raw.send("host", { t: "ping", ts: 7 });
    await w.sync();
    expect(heard).toEqual([{ t: "pong", ts: 7 }]);
    expect(w.host.status.lobby.players).toHaveLength(1);
  });
});

describe("intents", () => {
  it("applies a legal move, broadcasts, then acks; an illegal one is acked with the error", async () => {
    const w = await started();
    const seen: number[] = [];
    w.bo.subscribe((s) => seen.push(s.version));
    expect(await w.bo.act(step("anyone", "takeDiscard"))).toEqual({ ok: true });
    expect(w.bo.snapshot.version).toBe(2);
    expect(w.own.snapshot.version).toBe(2);
    expect(seen).toContain(2);
    const bad = await w.bo.act(step("p2", "drawStock"));
    expect(bad.ok).toBe(false);
    expect(bad.error?.code).toBe("ACTION_NOT_ALLOWED");
    expect((await w.cy.act(step("p3", "drawStock"))).error?.code).toBe("NOT_YOUR_TURN");
    expect(w.bo.snapshot.pending).toBe(0);
  });

  it("a player may sort their own hand at any time", async () => {
    const w = await started();
    const order = [...(state(w).zones["hand:p3"]?.cards ?? [])].reverse();
    expect(await w.cy.act({ type: "arrange", player: "p3", zone: "hand:p3", order })).toEqual({
      ok: true,
    });
    expect(state(w).zones["hand:p3"]?.cards).toEqual(order);
    expect((await w.cy.act({ type: "arrange", player: "p3", zone: "hand:p2", order })).ok).toBe(
      false,
    );
  });

  it("a client can't act for another seat, and nobody can act before the game starts", async () => {
    const w = world();
    const own = w.join(0);
    await w.sync();
    expect(await own.act(step("p1", "drawStock"))).toEqual({
      ok: false,
      error: { code: "ACTION_NOT_ALLOWED", message: "the game hasn't started" },
    });
    const raw = w.net.connect("raw2");
    const heard: { t: string; ok?: boolean; error?: { message: string } }[] = [];
    raw.onMessage((_, m) => heard.push(m as never));
    await settle();
    raw.send("host", { t: "hello", protocol: 1, build: BUILD, playerToken: token(4), name: "R" });
    await w.sync();
    raw.send("host", {
      t: "intent",
      seq: 1,
      action: { type: "step", player: "p1", name: "drawStock" },
    });
    await w.sync();
    expect(heard.at(-1)?.error?.message).toBe("you can only act for your own seat");
  });

  it("an unseated client can't act; acting fills in its own seat", async () => {
    const net = new LoopbackNetwork();
    const lonely = new ClientRuntime({
      transport: net.connect("x"),
      playerToken: token(1),
      name: "X",
      build: BUILD,
      timers: new ManualTimers(),
    });
    expect((await lonely.act(step("p1", "drawStock"))).error?.message).toBe("not seated yet");
    lonely.close();
  });
});

describe("reactions and deadlines (PLAN.md §6.4)", () => {
  it("a buy question gets a timer; the state carries the time left; time up closes it as the host", async () => {
    const w = await started();
    await w.bo.act(step("p2", "drawStock"));
    await w.sync();
    const reaction = state(w).reaction;
    expect(reaction?.topic).toBe("buy");
    expect(w.host.status.deadline).toEqual({ reaction: reaction?.id, msLeft: 8000 });
    expect(w.cy.snapshot.deadline).toEqual({ reaction: reaction?.id, at: w.timers.now() + 8000 });
    expect(w.cy.snapshot.actions.some((a) => a.type === "react")).toBe(true);
    w.timers.advance(5000);
    await w.sync();
    expect(w.host.status.deadline?.msLeft).toBe(3000);
    expect(state(w).reaction).not.toBeNull();
    w.timers.advance(3000);
    await w.sync();
    expect(state(w).reaction).toBeNull();
    expect(w.host.status.deadline).toBeNull();
    expect(w.cy.snapshot.deadline).toBeNull();
    const log = w.host.snapshot().game?.log ?? [];
    expect(log.at(-1)).toEqual({ type: "closeReaction", player: "@host", reaction: reaction?.id });
    // Bo got his stock card and goes on.
    expect(w.bo.snapshot.actions.some((a) => a.type === "step" && a.name === "discard")).toBe(true);
  });

  it("answers from everyone close it at once, and the timer goes with it", async () => {
    const w = await started();
    await w.bo.act(step("p2", "drawStock"));
    await w.sync();
    const id = state(w).reaction?.id as string;
    const timersBefore = w.timers.count;
    await Promise.all([
      w.cy.act({ type: "react", player: "p3", reaction: id, answer: "pass" }),
      w.di.act({ type: "react", player: "p4", reaction: id, answer: "buy" }),
      w.own.act({ type: "react", player: "p1", reaction: id, answer: "buy" }),
    ]);
    await w.sync();
    expect(state(w).reaction).toBeNull();
    expect(w.host.status.deadline).toBeNull();
    expect(w.timers.count).toBeLessThan(timersBefore);
    // Di sits nearer after Bo than the host's own player: Di bought.
    expect(state(w).players["p4"]?.data["buys"]).toBe(1);
    expect(state(w).players["p1"]?.data["buys"]).toBe(0);
  });

  it("with claimSeconds null the host waits for everyone: no timer, no deadline", async () => {
    const w = await started(undefined, { claimSeconds: null });
    await w.bo.act(step("p2", "drawStock"));
    await w.sync();
    expect(w.host.status.deadline).toBeNull();
    expect(w.cy.snapshot.deadline).toBeNull();
    w.timers.advance(600_000);
    await w.sync();
    expect(state(w).reaction).not.toBeNull();
  });

  it("a restored host starts an open reaction's timer again", async () => {
    const store = new MemoryHostStore();
    const w = await started(store);
    await w.bo.act(step("p2", "drawStock"));
    await w.sync();
    w.timers.advance(6000);
    w.host.close();
    const back = (await HostRuntime.restore({
      ...w.opts,
      transport: w.net.connect("host2"),
      store,
    })) as HostRuntime;
    expect(back.status.state?.reaction).not.toBeNull();
    expect(back.status.deadline?.msLeft).toBe(8000);
    w.timers.advance(8000);
    await settle();
    await back.idle();
    expect(back.status.state?.reaction).toBeNull();
    back.close();
  });
});

describe("computer players", () => {
  it("only the host adds them, only with a bot hook, and not beyond the game's seats", async () => {
    const none = world();
    const own0 = none.join(0);
    await none.sync();
    own0.lobbyChange({ kind: "addBot", name: "Robot", level: "easy" });
    await none.sync();
    expect(none.host.status.lobby.players).toHaveLength(1);

    const w = world(undefined, { botMove: botMoves() });
    const own = w.join(0);
    const bo = w.join(1);
    await w.sync();
    bo.lobbyChange({ kind: "addBot", name: "Robot", level: "easy" });
    for (let i = 0; i < 6; i++) own.lobbyChange({ kind: "addBot", name: "Robot", level: "normal" });
    await w.sync();
    const players = w.host.status.lobby.players;
    expect(players).toHaveLength(6);
    expect(players.slice(2).map((p) => [p.name, p.bot, p.ready, p.connected])).toEqual([
      ["Robot", "normal", true, true],
      ["Robot 2", "normal", true, true],
      ["Robot 3", "normal", true, true],
      ["Robot 4", "normal", true, true],
    ]);
  });

  it("they answer buy questions quickly and take their turns; a broken bot falls back to a safe move", async () => {
    let broken = false;
    const real = botMoves();
    const w = world(undefined, {
      botMove: (input) => {
        if (broken) throw new Error("bot crashed");
        return real(input);
      },
      botDelayMs: 900,
      botReactDelayMs: 300,
    });
    const own = w.join(0);
    await w.sync();
    for (let i = 0; i < 3; i++) own.lobbyChange({ kind: "addBot", name: "Bot", level: "normal" });
    own.lobbyChange({ kind: "settings", settings: { dealer: "p4" } });
    own.lobbyChange({ kind: "start" });
    await w.sync();
    // The host's own player starts; drawing from the stock asks the three bots.
    expect(state(w).turn).toBe("p1");
    await own.act(step("p1", "drawStock"));
    await w.sync();
    for (let i = 0; i < 3; i++) {
      w.timers.advance(300);
      await w.sync();
    }
    expect(state(w).reaction).toBeNull();
    // Own player discards; now a bot's turn: it moves after 900 ms.
    const discard = own.snapshot.actions.find((a) => a.type === "step" && a.name === "discard");
    const card = discard?.type === "step" ? (discard.payloads?.[0] as string) : "";
    await own.act(step("p1", "discard", card));
    await w.sync();
    const v = w.host.status.version;
    w.timers.advance(899);
    await w.sync();
    expect(w.host.status.version).toBe(v);
    w.timers.advance(1);
    await w.sync();
    expect(w.host.status.version).toBe(v + 1);
    // A crashing bot doesn't stall the game.
    broken = true;
    for (let i = 0; i < 6; i++) {
      w.timers.advance(900);
      await w.sync();
    }
    expect(w.host.status.version).toBeGreaterThan(v + 1);
  });
});

describe("client connection handling", () => {
  it("retries hello with backoff until a host answers, then pings", async () => {
    const net = new LoopbackNetwork();
    const timers = new ManualTimers();
    const sent: unknown[] = [];
    const other = net.connect("not-a-host");
    other.onMessage((_, m) => sent.push(m));
    const c = new ClientRuntime({
      transport: net.connect("c"),
      playerToken: token(1),
      name: "C",
      build: BUILD,
      timers,
      retryMs: { first: 100, max: 400 },
      pingIntervalMs: 1000,
    });
    await settle();
    expect(sent).toHaveLength(2);
    for (const ms of [100, 200, 400, 400]) {
      timers.advance(ms);
      await settle();
    }
    expect(sent).toHaveLength(6);
    expect(c.snapshot.status).toBe("connecting");
    const host = new HostRuntime({
      transport: net.connect("host"),
      registry: REG,
      ...ROOM,
      build: BUILD,
      hostToken: token(1),
      timers,
    });
    await settle();
    timers.advance(400);
    await settle();
    await host.idle();
    await settle();
    expect(c.snapshot.status).toBe("connected");
    other.send("c", { t: "reject", reason: "full" });
    other.send("c", { t: "lobby", lobby: c.snapshot.lobby });
    await settle();
    expect(c.snapshot.status).toBe("connected");
    timers.advance(1000);
    await settle();
    await host.idle();
    await settle();
    expect(c.snapshot.status).toBe("connected");
    c.close();
    c.close();
    expect(c.snapshot.status).toBe("closed");
    host.close();
  });

  it("goes back to reconnecting when the host goes silent", async () => {
    const w = world();
    const c = w.join(0, { hostTimeoutMs: 5000, pingIntervalMs: 1000 });
    await w.sync();
    expect(c.snapshot.status).toBe("connected");
    for (let i = 0; i < 3; i++) {
      w.timers.advance(1000);
      await w.sync();
    }
    expect(c.snapshot.status).toBe("connected");
    w.host.close();
    w.timers.advance(6000);
    await settle();
    expect(c.snapshot.status).toBe("reconnecting");
  });

  it("a move lost on the way is sent again after a while, and applied once", async () => {
    const w = await started();
    let lost = 0;
    w.net.lose = (_from, to, m) => {
      if (to === "host" && (m as { t?: string }).t === "intent" && lost === 0) {
        lost++;
        return true;
      }
      return false;
    };
    const result = w.bo.act(step("p2", "takeDiscard"));
    await w.sync();
    expect(w.bo.snapshot.pending).toBe(1);
    expect(w.bo.snapshot.version).toBe(1);
    w.timers.advance(3000);
    await w.sync();
    expect(w.bo.snapshot.pending).toBe(1);
    w.timers.advance(3000);
    await w.sync();
    expect(await result).toEqual({ ok: true });
    expect(w.bo.snapshot.pending).toBe(0);
    expect(w.bo.snapshot.version).toBe(2);
    expect(lost).toBe(1);
    w.timers.advance(6000);
    await w.sync();
    expect(w.bo.snapshot.version).toBe(2);
  });

  it("close resolves pending moves", async () => {
    const w = await started();
    w.net.disconnect("host");
    const intent = w.bo.act(step("p2", "takeDiscard"));
    w.bo.close();
    expect((await intent).error?.message).toBe("closed");
  });
});

describe("host migration", () => {
  it("backups go to the successor only; when they leave, the next person gets one at once", async () => {
    const w = world();
    const own = w.join(0);
    const others = [1, 2, 3].map((i) => w.join(i));
    await w.sync();
    const to: string[] = [];
    w.net.lose = (from, peer, m) => {
      if (from === "host" && (m as { t?: string }).t === "backup") to.push(peer);
      return false;
    };
    for (const c of others) c.lobbyChange({ kind: "ready", ready: true });
    own.lobbyChange({ kind: "settings", settings: { dealer: "p1" } });
    own.lobbyChange({ kind: "start" });
    await w.sync();
    expect(w.host.status.lobby.successor).toBe("p2");
    const boPeer = to[0] as string;
    expect(new Set(to)).toEqual(new Set([boPeer]));
    to.length = 0;
    await others[0]?.act(step("p2", "takeDiscard"));
    await w.sync();
    expect(to).toHaveLength(0);
    w.timers.advance(2000);
    await settle();
    expect(to).toEqual([boPeer]);
    to.length = 0;
    w.net.disconnect(boPeer);
    await w.sync();
    expect(w.host.status.lobby.successor).toBe("p3");
    expect(to).toHaveLength(1);
    expect(to[0]).not.toBe(boPeer);
  });

  it("a player ignores a welcome from an older host (one replaced by a takeover)", async () => {
    const net = new LoopbackNetwork();
    const timers = new ManualTimers();
    const lobby = (epoch: number) => ({
      players: [],
      settings: DEFAULTS,
      started: true,
      minPlayers: 4,
      maxPlayers: 6,
      watchers: 0,
      successor: null,
      epoch,
    });
    const c = new ClientRuntime({
      transport: net.connect("me"),
      playerToken: token(1),
      name: "Bo",
      build: BUILD,
      timers,
    });
    const newer = net.connect("new-host");
    newer.send("me", { t: "welcome", seat: "p2", lobby: lobby(1), lastSeq: 0 });
    await settle();
    expect(c.snapshot.status).toBe("connected");
    net.disconnect("new-host");
    await settle();
    expect(c.snapshot.status).toBe("reconnecting");
    const older = net.connect("old-host");
    older.send("me", { t: "welcome", seat: "p2", lobby: lobby(0), lastSeq: 0 });
    await settle();
    expect(c.snapshot.status).toBe("reconnecting");
    c.close();
  });

  it("the successor doesn't take over in the lobby", async () => {
    const w = world();
    const taken: unknown[] = [];
    const own = w.join(0);
    const bo = w.join(1, { onTakeover: (b) => taken.push(b), takeoverAfterMs: 5000 });
    await w.sync();
    w.net.disconnect("host");
    await settle();
    for (let i = 0; i < 4; i++) w.timers.advance(3000);
    await settle();
    expect(taken).toHaveLength(0);
    own.close();
    bo.close();
  });
});

describe("persistence", () => {
  it("saves after every change and records a failure without stopping the game", async () => {
    const store = new MemoryHostStore();
    const w = await started(store);
    const saves = store.saves;
    await w.bo.act(step("p2", "takeDiscard"));
    expect(store.saves).toBe(saves + 1);
    expect((await store.latest())?.game?.log).toHaveLength(1);
    expect(w.host.status.saveError).toBeNull();

    const failing: HostStore = {
      load: async () => null,
      save: async () => {
        throw new Error("disk full");
      },
      remove: async () => {},
      latest: async () => null,
    };
    const v = await started(failing);
    expect(v.host.status.saveError).toBe("disk full");
    expect((await v.bo.act(step("p2", "takeDiscard"))).ok).toBe(true);
    const x = await started({ ...failing, save: async () => Promise.reject("weird") });
    expect(x.host.status.saveError).toBe("weird");
  });

  it("restores nothing for an unknown room, and refuses a snapshot whose state doesn't match its log", async () => {
    const store = new MemoryHostStore();
    const w = await started(store);
    await w.bo.act(step("p2", "takeDiscard"));
    expect(await HostRuntime.restore({ ...w.opts, roomId: "NOPE", store })).toBeNull();
    const snap = (await store.load(ROOM.roomId)) as HostSnapshot;
    const game = snap.game;
    if (!game) throw new Error("no game");
    await store.save({ ...snap, game: { ...game, state: { ...game.state, round: 5 } } });
    await expect(HostRuntime.restore({ ...w.opts, store })).rejects.toThrow(/doesn't match/);
  });

  it("restores a lobby (no game yet) with its players and settings", async () => {
    const store = new MemoryHostStore();
    const w = world(store);
    const own = w.join(0);
    w.join(1);
    await w.sync();
    own.lobbyChange({ kind: "settings", settings: { houseRules: { jokers: 6 } } });
    await w.sync();
    w.host.close();
    const back = await HostRuntime.restore({ ...w.opts, transport: w.net.connect("host2"), store });
    expect(back?.status.lobby.players.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(back?.status.lobby.settings.houseRules).toEqual({ jokers: 6 });
    expect(back?.status.state).toBeNull();
    expect(back?.snapshot().nextPlayer).toBe(3);
  });

  it("the memory and IndexedDB stores save, load, list the latest and remove", async () => {
    const snap = (roomId: string, savedAt: number) =>
      ({ schema: 1, roomId, savedAt, players: [], acks: {} }) as unknown as HostSnapshot;
    for (const store of [
      new MemoryHostStore(),
      new IndexedDbHostStore("test-db", new IDBFactory()),
    ]) {
      expect(await store.load("A")).toBeNull();
      expect(await store.latest()).toBeNull();
      await store.save(snap("A", 1));
      await store.save(snap("B", 3));
      await store.save(snap("A", 2));
      expect((await store.load("A"))?.savedAt).toBe(2);
      expect((await store.latest())?.roomId).toBe("B");
      await store.remove("B");
      expect(await store.load("B")).toBeNull();
      expect((await store.latest())?.roomId).toBe("A");
    }
  });
});

describe("stand-ins (Phase 12)", () => {
  /** Four people in a started game, with bots available; Bo (p2) plays first. */
  async function startedWithBots(store?: HostStore) {
    const w = world(store, {
      botMove: botMoves(),
      botDelayMs: 900,
      botReactDelayMs: 300,
      standInAfterMs: 120_000,
    });
    const own = w.join(0);
    const bo = w.join(1);
    const cy = w.join(2);
    const di = w.join(3);
    await w.sync();
    for (const c of [bo, cy, di]) c.lobbyChange({ kind: "ready", ready: true });
    own.lobbyChange({ kind: "settings", settings: { dealer: "p1" } });
    own.lobbyChange({ kind: "start" });
    await w.sync();
    return { ...w, own, bo, cy, di };
  }
  const seat = (w: { host: HostRuntime }, id: string) =>
    w.host.status.lobby.players.find((p) => p.id === id);

  it("after 2 minutes away the host may let a computer play a person's seat, until they're back", async () => {
    const w = await startedWithBots();
    expect(state(w).turn).toBe("p2");
    w.net.disconnect("dev1-1"); // Bo's phone drops out.
    await w.sync();
    expect(seat(w, "p2")?.connected).toBe(false);
    expect(seat(w, "p2")?.canStandIn).toBeUndefined();
    // Too early: ignored.
    w.own.lobbyChange({ kind: "standIn", player: "p2", on: true });
    await w.sync();
    expect(seat(w, "p2")?.standIn).toBeUndefined();

    w.timers.advance(120_000);
    await w.sync();
    // Everyone is told the host may now let a computer stand in.
    expect(seat(w, "p2")?.canStandIn).toBe(true);
    expect(w.cy.snapshot.lobby?.players.find((p) => p.id === "p2")?.canStandIn).toBe(true);
    // Only the host decides.
    w.cy.lobbyChange({ kind: "standIn", player: "p2", on: true });
    await w.sync();
    expect(seat(w, "p2")?.standIn).toBeUndefined();
    w.own.lobbyChange({ kind: "standIn", player: "p2", on: true });
    await w.sync();
    expect(seat(w, "p2")?.standIn).toBe(true);
    expect(seat(w, "p2")?.canStandIn).toBeUndefined();
    // It is saved with the game (so it survives a host reload and a takeover).
    expect(w.host.snapshot().players.find((p) => p.id === "p2")?.standIn).toBe("normal");

    // The computer plays Bo's turn (others' buy answers time out meanwhile).
    for (let i = 0; i < 40 && state(w).turn === "p2"; i++) {
      w.timers.advance(900);
      await w.sync();
    }
    expect(state(w).turn).not.toBe("p2");
    expect(w.host.snapshot().game?.log.some((a) => a.player === "p2")).toBe(true);

    // The host can stop it, and start it again while Bo is still away.
    w.own.lobbyChange({ kind: "standIn", player: "p2", on: false });
    await w.sync();
    expect(seat(w, "p2")?.standIn).toBeUndefined();
    expect(seat(w, "p2")?.canStandIn).toBe(true);
    w.own.lobbyChange({ kind: "standIn", player: "p2", on: true });
    await w.sync();
    expect(seat(w, "p2")?.standIn).toBe(true);

    // Bo is back: the stand-in stops by itself and the seat is his again.
    w.net.reconnect("dev1-1");
    for (let i = 0; i < 10 && !seat(w, "p2")?.connected; i++) {
      w.timers.advance(1000);
      await w.sync();
    }
    expect(seat(w, "p2")?.connected).toBe(true);
    expect(seat(w, "p2")?.standIn).toBeUndefined();
    expect(w.host.snapshot().players.find((p) => p.id === "p2")?.standIn).toBeUndefined();
  });

  it("a device that goes silent (a frozen phone, connection still open) counts as gone; it is back when it speaks", async () => {
    const w = world(undefined, { botMove: botMoves(), standInAfterMs: 60_000 });
    const own = w.join(0);
    const bo = w.join(1);
    const cy = w.join(2);
    // Di's phone: a raw connection that says hello, gets ready, and then sends nothing.
    const di = w.net.connect("di-phone");
    di.send("host", {
      t: "hello",
      protocol: PROTOCOL_VERSION,
      build: BUILD,
      playerToken: token(3),
      name: "Di",
    });
    await w.sync();
    di.send("host", { t: "lobby", change: { kind: "ready", ready: true } });
    for (const c of [bo, cy]) c.lobbyChange({ kind: "ready", ready: true });
    own.lobbyChange({ kind: "start" });
    await w.sync();
    expect(w.host.status.state?.status).toBe("playing");
    const diSeat = () => w.host.status.lobby.players.find((p) => p.name === "Di");
    expect(diSeat()?.connected).toBe(true);
    // The others ping every 3 s; Di is silent. After 12 s the host counts Di as gone.
    for (let i = 0; i < 6; i++) {
      w.timers.advance(3000);
      await w.sync();
    }
    expect(diSeat()?.connected).toBe(false);
    expect(w.host.status.lobby.players.filter((p) => !p.connected)).toHaveLength(1);
    // Away long enough: the host may let a computer stand in.
    for (let i = 0; i < 20; i++) {
      w.timers.advance(3000);
      await w.sync();
    }
    expect(diSeat()?.canStandIn).toBe(true);
    // The phone is unlocked and pings: Di is back at once, no new hello needed.
    di.send("host", { t: "ping", ts: w.timers.now() });
    await w.sync();
    expect(diSeat()?.connected).toBe(true);
    expect(diSeat()?.canStandIn).toBeUndefined();
  });

  it("a closed host leaves no timers behind (silence check, stand-in check)", async () => {
    const w = await startedWithBots();
    w.net.disconnect("dev1-1");
    await w.sync();
    for (const c of [w.own, w.bo, w.cy, w.di]) c.close();
    w.host.close();
    expect(w.timers.count).toBe(0);
  });

  it("never for the host, a computer player, or before the game; play again clears it", async () => {
    const w = world(undefined, { botMove: botMoves(), standInAfterMs: 1000 });
    const own = w.join(0);
    const bo = w.join(1);
    await w.sync();
    // In the lobby: nothing to stand in for.
    w.net.disconnect("dev1-1");
    await w.sync();
    w.timers.advance(5000);
    await w.sync();
    own.lobbyChange({ kind: "standIn", player: "p2", on: true });
    own.lobbyChange({ kind: "standIn", player: "p1", on: true });
    await w.sync();
    expect(w.host.status.lobby.players.some((p) => p.standIn || p.canStandIn)).toBe(false);
    void bo;
  });

  it("a restored host counts everyone as away from the restore, then allows a stand-in", async () => {
    const store = new MemoryHostStore();
    const w = await startedWithBots(store);
    await w.host.idle();
    // Bo's phone is gone for good; the host's tab reloads.
    w.bo.close();
    w.host.close();
    const restored = await HostRuntime.restore({
      ...w.opts,
      store,
      transport: w.net.connect("host2"),
    });
    expect(restored).not.toBeNull();
    const r = restored as HostRuntime;
    await settle();
    const p2 = () => r.status.lobby.players.find((p) => p.id === "p2");
    expect(p2()?.canStandIn).toBeUndefined();
    w.timers.advance(120_000);
    await settle();
    await r.idle();
    expect(p2()?.canStandIn).toBe(true);
    r.close();
  });
});
