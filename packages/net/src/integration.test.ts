/**
 * Phase 6 acceptance (PLAN.md): whole Hollywood games through the runtimes
 * and the loopback transport (no UI), with faults injected.
 *
 * Game A: six player devices (the host's own UI is one) and a TV. Bots on
 * each device play from what the device receives. One device never answers
 * buy questions, so they time out; others buy, so buys get contested. Mid-
 * game a player drops while a buy question is open and rejoins (a buy sent
 * while away is applied once); later the host tab restarts while a buy
 * question is open (its timer starts again). The game ends; the log replays
 * to the host's state; every raw message the TV received is checked: it
 * never shows a hand or a card from the stock.
 *
 * Game B: host migration. Four seats, two of them computer players run by
 * the host. The host's device vanishes while a buy question is open; the
 * successor takes over from its backup and the game ends.
 */
import { createBot, createHollywoodBot } from "@cards/bots";
import {
  type Action,
  type ActionDescriptor,
  type GameEvent,
  type GameState,
  legalActions,
  type PlayerId,
  replay,
  viewFor,
} from "@cards/engine";
import { createRegistry } from "@cards/games";
import type { HostMessage } from "@cards/protocol";
import { describe, expect, it } from "vitest";
import { ManualTimers, settle } from "./__tests__/manualTimers";
import { ClientRuntime } from "./client";
import { type BotMoveInput, HostRuntime } from "./host";
import { LoopbackNetwork } from "./loopback";
import { adoptBackup } from "./migration";
import { MemoryHostStore } from "./store";

const REG = createRegistry();
const ROOM = { roomId: "ABCDEFGHJK", secret: "s3cret-s3cret-s3cret-xy" };
const BUILD = "test-build";
const NAMES = ["Ada", "Bo", "Cy", "Di", "Ek", "Fia"];
const token = (i: number) => `token-${i}-0123456789abcdef`;
const seededBytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) & 255);

interface Table {
  net: LoopbackNetwork;
  store: MemoryHostStore;
  timers: ManualTimers;
  host: HostRuntime;
  /** Player devices (index = player token number). */
  clients: ClientRuntime[];
  /** Devices that never answer buy questions. */
  silent: Set<number>;
}

function hostOptions(t: Pick<Table, "net" | "store" | "timers">, peer = "host") {
  return {
    transport: t.net.connect(peer),
    registry: REG,
    ...ROOM,
    build: BUILD,
    hostToken: token(0),
    store: t.store,
    timers: t.timers,
    randomBytes: seededBytes,
  };
}

function device(t: Pick<Table, "net" | "timers">, i: number, peer = `dev${i}`, extra = {}) {
  return new ClientRuntime({
    transport: t.net.connect(peer),
    playerToken: token(i),
    name: NAMES[i] as string,
    build: BUILD,
    timers: t.timers,
    ...extra,
  });
}

async function sync(t: Table, rounds = 3) {
  for (let i = 0; i < rounds; i++) {
    await settle(1);
    await t.host.idle();
  }
}

const hostState = (t: Table) => t.host.status.state as GameState;
const isMove = (a: ActionDescriptor) => a.type !== "arrange";
const reactionOpen = (t: Table) => hostState(t).reaction;

/** Are all connected clients showing the host's latest version? */
const inSync = (t: Table) =>
  t.clients.every(
    (c) => c.snapshot.status !== "connected" || c.snapshot.version === t.host.status.version,
  );

/**
 * Bots on the devices play through the client runtimes until `stop` says so.
 * Before each move, the device's legal actions must equal the engine's for
 * the host's state. Silent devices don't answer buy questions: when only
 * they are left, time runs on until the host closes the question.
 */
async function play(t: Table, stop: (s: GameState) => boolean = () => false) {
  const bots = new Map(
    t.clients.map((_, i) => [i, createHollywoodBot(i % 2 === 0 ? "normal" : "easy", `b${i}`)]),
  );
  for (let n = 0; n < 20_000; n++) {
    await sync(t, 1);
    const state = hostState(t);
    if (state.status === "finished" || stop(state)) return;
    if (!inSync(t)) continue;
    const i = t.clients.findIndex(
      (c, k) =>
        c.snapshot.status === "connected" &&
        c.snapshot.actions.some(isMove) &&
        !(t.silent.has(k) && c.snapshot.actions.some((a) => a.type === "react")),
    );
    const actor = t.clients[i];
    if (!actor) {
      if (!state.reaction) throw new Error(`nobody can act in round ${state.round}`);
      t.timers.advance(1000); // Only silent devices left to answer: let the timer run.
      continue;
    }
    const seat = actor.snapshot.seat as PlayerId;
    expect(actor.snapshot.actions).toEqual(
      JSON.parse(JSON.stringify(legalActions(state, seat, REG))),
    );
    const view = actor.snapshot.view;
    if (!view) throw new Error("no view");
    const action = bots
      .get(i)
      ?.decide({ view, player: seat, actions: actor.snapshot.actions }) as Action;
    const result = await actor.act(action);
    expect(result.ok, JSON.stringify({ action, result })).toBe(true);
  }
  throw new Error("game didn't finish");
}

function expectViewsMatch(t: Table) {
  const state = hostState(t);
  for (const c of t.clients) {
    if (c.snapshot.status !== "connected") continue;
    expect(c.snapshot.version).toBe(t.host.status.version);
    expect(c.snapshot.view).toEqual(
      JSON.parse(JSON.stringify(viewFor(state, c.snapshot.seat as string, REG))),
    );
  }
}

/** Buy questions in the log: how many had two or more buyers, and how many the host closed. */
function buyStats(log: readonly Action[]) {
  const buyers = new Map<string, number>();
  let timeouts = 0;
  for (const a of log) {
    if (a.type === "react" && a.answer === "buy")
      buyers.set(a.reaction, (buyers.get(a.reaction) ?? 0) + 1);
    if (a.type === "closeReaction" && a.player === "@host") timeouts += 1;
  }
  return { contested: [...buyers.values()].filter((n) => n >= 2).length, timeouts };
}

describe("Phase 6 acceptance: whole Hollywood games over the loopback", () => {
  it("6 devices and a TV: contested buys, timeouts, a drop mid-question, a host restart mid-question", async () => {
    const net = new LoopbackNetwork();
    const store = new MemoryHostStore();
    const timers = new ManualTimers();
    const base = { net, store, timers };
    const t: Table = {
      ...base,
      host: new HostRuntime(hostOptions(base)),
      clients: [],
      silent: new Set([5]),
    };
    t.clients = NAMES.map((_, i) => device(t, i));

    // The TV, with every raw host message captured before any client-side handling.
    const tvTransport = net.connect("tv");
    const raw: HostMessage[] = [];
    tvTransport.onMessage((_peer, data) => raw.push(data as HostMessage));
    const tv = new ClientRuntime({
      transport: tvTransport,
      playerToken: token(9),
      name: "TV",
      build: BUILD,
      timers,
      role: "spectator",
    });
    await sync(t);
    expect(t.host.status.lobby.players).toHaveLength(6);
    expect(t.host.status.lobby.watchers).toBe(1);
    expect(tv.snapshot.seat).toBeNull();

    // Start: 6 players, 3 seconds to answer a buy question.
    const [own] = t.clients as [ClientRuntime];
    for (const c of t.clients.slice(1)) c.lobbyChange({ kind: "ready", ready: true });
    own.lobbyChange({ kind: "settings", settings: { claimSeconds: 3 } });
    own.lobbyChange({ kind: "start" });
    await sync(t);
    expect(hostState(t).seatOrder).toHaveLength(6);

    // ── A player drops while a buy question waits for them, and rejoins. ──
    await play(t, (s) => s.round === 2 && s.reaction !== null && s.reaction.invited.includes("p3"));
    const cy = t.clients[2] as ClientRuntime;
    const question = reactionOpen(t)?.id as string;
    net.disconnect("dev2");
    await sync(t);
    expect(cy.snapshot.status).toBe("reconnecting");
    expect(t.host.status.lobby.players.find((p) => p.id === "p3")?.connected).toBe(false);
    // Cy taps "buy" while offline: it stays pending.
    const buying = cy.act({ type: "react", player: "p3", reaction: question, answer: "buy" });
    await sync(t);
    expect(cy.snapshot.pending).toBe(1);
    net.reconnect("dev2");
    timers.advance(1000); // The hello retry (well within the 3-second question).
    await sync(t);
    expect(cy.snapshot.status).toBe("connected");
    expect(await buying).toEqual({ ok: true });
    const answers = (t.host.snapshot().game?.log ?? []).filter(
      (a) => a.type === "react" && a.player === "p3" && a.reaction === question,
    );
    expect(answers).toHaveLength(1);
    expectViewsMatch(t);

    // ── The host tab restarts while a buy question is open. ──
    await play(t, (s) => s.round === 4 && s.reaction !== null);
    const before = hostState(t);
    const version = t.host.status.version;
    timers.advance(2000); // Most of the time is used up…
    t.host.close();
    net.disconnect("host");
    await settle(3);
    expect(t.clients.map((c) => c.snapshot.status).every((s) => s === "reconnecting")).toBe(true);
    const restored = await HostRuntime.restore(hostOptions(t, "host"));
    if (!restored) throw new Error("no snapshot");
    t.host = restored;
    expect(t.host.status.state).toEqual(before);
    expect(t.host.status.version).toBe(version);
    // …but the restored host gives the question its full time again.
    expect(t.host.status.deadline).toEqual({ reaction: before.reaction?.id, msLeft: 3000 });
    await sync(t);
    timers.advance(1000);
    await sync(t);
    expect(t.clients.every((c) => c.snapshot.status === "connected")).toBe(true);
    expect(tv.snapshot.status).toBe("connected");
    expectViewsMatch(t);

    // ── Play to the end. ──
    await play(t);
    const final = hostState(t);
    expect(final.status).toBe("finished");
    expect(final.results).toHaveLength(6);
    const game = (await store.load(ROOM.roomId))?.game;
    if (!game) throw new Error("no saved game");
    expect(replay(game.setup, game.seed, game.log, REG)).toEqual(final);
    const stats = buyStats(game.log);
    expect(stats.timeouts).toBeGreaterThan(0);
    expect(stats.contested).toBeGreaterThan(0);
    expectViewsMatch(t);

    // ── The TV: the whole game, never a hand or a stock card. ──
    expect(tv.snapshot.view).toEqual(JSON.parse(JSON.stringify(viewFor(final, "spectator", REG))));
    expect(tv.snapshot.actions).toEqual([]);
    const states = raw.filter((m): m is HostMessage & { t: "state" } => m.t === "state");
    expect(states.length).toBeGreaterThan(500);
    const seenFaceUp = new Set<string>();
    for (const m of states) {
      expect(m.view.viewer).toBe("spectator");
      expect(m.actions).toEqual([]);
      for (const z of Object.values(m.view.zones)) {
        if (z.id.startsWith("hand:") || z.id === "stock")
          expect(z.cards.every((c) => c === null)).toBe(true);
        for (const c of z.cards) if (c) seenFaceUp.add(c.id);
      }
      // A move that names its cards must touch a public zone (the discard pile or a meld):
      // a card going from the stock to a hand, or between hidden zones, is never named.
      const visible = (z: unknown) => z === "discard" || String(z).startsWith("meld:");
      for (const e of m.events as GameEvent[]) {
        if (!Array.isArray(e["cards"])) continue;
        expect(
          visible(e["from"]) || visible(e["to"]),
          `${e.type} ${e["from"]}→${e["to"]} names cards`,
        ).toBe(true);
        for (const id of e["cards"] as string[]) seenFaceUp.add(id);
      }
    }
    // And the TV did see cards: the discard pile and every meld.
    expect(seenFaceUp.size).toBeGreaterThan(50);

    // Buys: the TV learns who bought which (public) discard, but the penalty card
    // drawn from the stock reaches it only as a count, never as a card.
    let buys = 0;
    for (const m of states) {
      const events = m.events as GameEvent[];
      if (!events.some((e) => e.type === "bought")) continue;
      buys++;
      const fromStock = events.filter((e) => e.type === "cardsMoved" && e["from"] === "stock");
      expect(fromStock.length).toBeGreaterThan(0);
      for (const e of fromStock) {
        expect(e["cards"], "a penalty card was named to the TV").toBeUndefined();
        expect(typeof e["count"]).toBe("number");
      }
    }
    expect(buys).toBeGreaterThan(0);
  }, 120_000);

  it("host migration mid-question: the successor takes over from its backup and the game ends", async () => {
    const net = new LoopbackNetwork();
    const store = new MemoryHostStore();
    const timers = new ManualTimers();
    const base = { net, store, timers };
    // The host runs two computer players, one bot per seat.
    const brains = new Map<string, ReturnType<typeof createBot>>();
    const botMove = (input: BotMoveInput) => {
      const bot = brains.get(input.player) ?? createBot(input.game, input.level, input.player);
      brains.set(input.player, bot);
      return bot.decide(input);
    };
    let superseded = 0;
    const host = new HostRuntime({
      ...hostOptions(base),
      botMove,
      onSuperseded: () => superseded++,
    });
    const takeovers: unknown[] = [];
    const clients = [0, 1].map((i) =>
      device(base, i, `dev${i}`, { onTakeover: (b: unknown) => takeovers.push(b) }),
    );
    const t: Table = { ...base, host, clients, silent: new Set() };
    await sync(t);
    const [ada, bo] = clients as [ClientRuntime, ClientRuntime];
    ada.lobbyChange({ kind: "addBot", name: "Robot", level: "normal" });
    ada.lobbyChange({ kind: "addBot", name: "Robot", level: "easy" });
    bo.lobbyChange({ kind: "ready", ready: true });
    ada.lobbyChange({ kind: "settings", settings: { dealer: "p4" } });
    ada.lobbyChange({ kind: "start" });
    await sync(t);
    expect(host.status.lobby.successor).toBe("p2");
    const backups: unknown[] = [];
    net.lose = (from, to, m) => {
      if (from === "host" && (m as { t?: string }).t === "backup") {
        expect(to).toBe("dev1");
        backups.push((m as { backup: unknown }).backup);
      }
      return false;
    };

    // Bots answer on their own timers: let time run while the people play.
    const playWithBots = async (stop: (s: GameState) => boolean) => {
      for (let n = 0; n < 20_000; n++) {
        const s = hostState(t);
        if (s.status === "finished" || stop(s)) return;
        const busy = t.clients.some(
          (c) => c.snapshot.status === "connected" && c.snapshot.actions.some(isMove),
        );
        if (busy)
          await play(
            t,
            (x) =>
              x.status === "finished" ||
              stop(x) ||
              !t.clients.some((c) => c.snapshot.actions.some(isMove)),
          );
        else {
          timers.advance(300);
          await sync(t);
        }
      }
      throw new Error("game didn't finish");
    };
    await playWithBots((s) => s.round === 2 && s.reaction !== null);
    timers.advance(2500);
    await sync(t);
    expect(backups.length).toBeGreaterThan(0);
    // No device token travels in clear, and no game state (the successor replays the log).
    const wire = JSON.stringify(backups.at(-1));
    for (let i = 0; i < 2; i++) expect(wire).not.toContain(token(i));
    expect(wire).not.toContain('"state"');

    // The host's device vanishes with a buy question open. Bo's device takes over once it
    // has been gone 20 s (checked with each 3-second ping), nobody else's.
    const version = host.status.version;
    host.close();
    net.disconnect("host");
    await settle(3);
    let waited = 0;
    while (takeovers.length === 0 && waited < 30_000) {
      timers.advance(1000);
      waited += 1000;
      await settle(3);
    }
    expect(takeovers).toHaveLength(1);
    expect(waited).toBeGreaterThanOrEqual(20_000);
    expect(waited).toBeLessThanOrEqual(23_000);

    const snapshot = await adoptBackup(takeovers[0], token(1), REG);
    expect(snapshot.epoch).toBe(1);
    expect(snapshot.players.find((p) => p.id === "p2")?.host).toBe(true);
    expect(snapshot.game?.state.reaction).not.toBeNull();
    bo.close();
    const host2 = new HostRuntime(
      { ...hostOptions(t, "host2"), store: new MemoryHostStore(), hostToken: token(1), botMove },
      snapshot,
    );
    t.host = host2;
    t.clients = [ada, device(base, 1, "dev1-host")];
    for (let i = 0; i < 4; i++) {
      timers.advance(1000);
      await sync(t);
    }
    for (const c of t.clients) {
      expect(c.snapshot.status).toBe("connected");
      expect(c.snapshot.lobby?.epoch).toBe(1);
    }
    expect(t.host.status.version).toBeGreaterThanOrEqual(version);
    expect(host2.status.lobby.players.find((p) => p.id === "p1")?.host).toBe(false);
    // The old host comes back: it learns it was replaced.
    const old = await HostRuntime.restore({
      ...hostOptions(t, "host"),
      botMove,
      onSuperseded: () => superseded++,
    });
    await sync(t);
    await old?.idle();
    expect(superseded).toBe(1);

    await playWithBots(() => false);
    expect(hostState(t).status).toBe("finished");
    expect(hostState(t).results).toHaveLength(6);
  }, 120_000);
});
