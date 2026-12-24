import { describe, expect, it } from "vitest";
import { ManualTimers, settle } from "./__tests__/manualTimers";
import { type ChannelLike, channelName, createBroadcastChannelTransport } from "./broadcastChannel";
import { combineTransports } from "./combine";
import { LoopbackNetwork } from "./loopback";
import { Emitter, type Transport, wireCopy } from "./transport";
import { createTrysteroTransport, type JoinRoomFn, type RoomLike } from "./trystero";
import { loadDefaultStrategies } from "./trysteroStrategies";

function record(t: Transport) {
  const log: string[] = [];
  t.onMessage((peer, m) => log.push(`${peer}:${JSON.stringify(m)}`));
  t.onPeerJoin((peer) => log.push(`+${peer}`));
  t.onPeerLeave((peer) => log.push(`-${peer}`));
  return log;
}

describe("Emitter and wireCopy", () => {
  it("adds, removes and clears listeners", () => {
    const e = new Emitter<[number]>();
    const seen: number[] = [];
    const off = e.on((n) => seen.push(n));
    e.emit(1);
    off();
    e.emit(2);
    e.on((n) => seen.push(n * 10));
    e.clear();
    e.emit(3);
    expect(seen).toEqual([1]);
  });

  it("copies through JSON", () => {
    const m = { a: [1, { b: undefined }] };
    expect(wireCopy(m)).toEqual({ a: [1, {}] });
    expect(wireCopy(m)).not.toBe(m);
  });
});

describe("LoopbackNetwork", () => {
  it("connects peers both ways, delivers in order, asynchronously and as copies", async () => {
    const net = new LoopbackNetwork();
    const a = net.connect("a");
    const b = net.connect("b");
    const la = record(a);
    const lb = record(b);
    const payload = { n: 1 };
    a.send("b", payload);
    a.send("b", { n: 2 });
    expect(lb).toEqual([]); // nothing synchronous
    await settle();
    expect(la).toEqual(["+b"]);
    expect(lb).toEqual(["+a", 'a:{"n":1}', 'a:{"n":2}']);
    expect(a.peers()).toEqual(["b"]);
    b.broadcast("hi");
    a.send("nobody", "lost");
    await settle();
    expect(la.at(-1)).toBe('b:"hi"');
    expect(net.sent).toBe(3);
    expect(() => net.connect("a")).toThrow(/already connected/);
  });

  it("drops and reconnects a peer", async () => {
    const net = new LoopbackNetwork();
    const a = net.connect("a");
    const b = net.connect("b");
    const la = record(a);
    const lb = record(b);
    await settle();
    net.disconnect("b");
    net.disconnect("b"); // twice is harmless
    a.send("b", "lost");
    b.send("a", "lost too");
    await settle();
    expect(la).toEqual(["+b", "-b"]);
    expect(lb).toEqual(["+a", "-a"]);
    expect(b.peers()).toEqual([]);
    net.reconnect("b");
    net.reconnect("b");
    net.reconnect("ghost");
    await settle();
    a.send("b", "back");
    await settle();
    expect(lb.slice(-2)).toEqual(["+a", 'a:"back"']);
  });

  it("close leaves the network for good; the ID can be used again", async () => {
    const net = new LoopbackNetwork();
    const a = net.connect("a");
    const b = net.connect("b");
    const la = record(a);
    await settle();
    b.close();
    await settle();
    expect(la).toEqual(["+b", "-b"]);
    const b2 = net.connect("b");
    await settle();
    expect(la.at(-1)).toBe("+b");
    expect(b2.peers()).toEqual(["a"]);
  });
});

describe("BroadcastChannel transport", () => {
  it("finds the other tabs, delivers direct and broadcast messages, and says bye", async () => {
    const room = { roomId: "ABCDEFGH01", secret: "abcdefghijklmnopqrstuv" };
    const a = createBroadcastChannelTransport({ ...room, self: "a" });
    const la = record(a);
    const b = createBroadcastChannelTransport({ ...room, self: "b" });
    const lb = record(b);
    // Another room's tab is never seen.
    const other = createBroadcastChannelTransport({
      ...room,
      secret: "zzzzzzzzzzzzzzzzzzzzzz",
      self: "z",
    });
    await settle(5);
    expect(a.peers()).toEqual(["b"]);
    expect(b.peers()).toEqual(["a"]);
    a.send("b", { hi: 1 });
    b.broadcast("all");
    a.send("z", "not a peer");
    await settle(5);
    expect(lb).toContain('a:{"hi":1}');
    expect(la).toContain('b:"all"');
    b.close();
    b.close();
    await settle(5);
    expect(la.at(-1)).toBe("-b");
    expect(a.peers()).toEqual([]);
    a.close();
    other.close();
  });

  it("ignores foreign and misaddressed envelopes", () => {
    let handler: ((e: { data: unknown }) => void) | null = null;
    const posted: unknown[] = [];
    const fake: ChannelLike = {
      postMessage: (m) => posted.push(m),
      get onmessage() {
        return handler;
      },
      set onmessage(h) {
        handler = h;
      },
      close: () => {},
    };
    const names: string[] = [];
    const t = createBroadcastChannelTransport({
      roomId: "R",
      secret: "S",
      self: "me",
      open: (name) => {
        names.push(name);
        return fake;
      },
    });
    const log = record(t);
    expect(names).toEqual([channelName("R", "S")]);
    expect(posted).toEqual([{ from: "me", to: null, kind: "hello" }]);
    const feed = (data: unknown) => handler?.({ data });
    feed("junk");
    feed({ from: "me", to: null, kind: "hello" });
    feed({ from: "x", to: "other", kind: "hello" });
    feed({ from: "x", to: null, kind: "msg", data: 1 }); // not a peer yet
    feed({ from: "x", to: null, kind: "weird" });
    expect(log).toEqual([]);
    feed({ from: "x", to: "me", kind: "here" });
    feed({ from: "x", to: "me", kind: "here" }); // once only
    feed({ from: "x", to: null, kind: "msg", data: 2 });
    feed({ from: "y", to: null, kind: "bye" }); // unknown peer
    feed({ from: "x", to: null, kind: "bye" });
    expect(log).toEqual(["+x", "x:2", "-x"]);
    t.close();
    expect(handler).toBeNull();
    t.broadcast("after close");
    expect(posted.at(-1)).toEqual({ from: "me", to: null, kind: "bye" });
  });
});

/** A fake Trystero: rooms on the same strategy and room ID see each other. */
function fakeTrystero() {
  const rooms: {
    strategy: string;
    roomId: string;
    password: string;
    peerId: string;
    api: FakeRoom;
  }[] = [];
  let n = 0;
  class FakeRoom implements RoomLike {
    readonly msg = new Emitter<[unknown, { peerId: string }]>();
    readonly join = new Emitter<[{ peerId: string }]>();
    readonly leaveE = new Emitter<[{ peerId: string }]>();
    readonly errors = new Emitter<[{ code: string; message: string }]>();
    left = false;
    constructor(
      readonly strategy: string,
      readonly roomId: string,
      readonly peerId: string,
    ) {}
    makeAction() {
      return {
        send: async (data: unknown, options?: { target?: string | string[] | null }) => {
          for (const r of rooms) {
            const other = r.api;
            if (other === this || other.left || other.strategy !== this.strategy) continue;
            if (options?.target && options.target !== other.peerId) continue;
            other.msg.emit(data, { peerId: this.peerId });
          }
        },
        onMessage: (h: (d: unknown, c: { peerId: string }) => unknown) => this.msg.on(h),
      };
    }
    onPeerJoin(h: (c: { peerId: string }) => unknown) {
      return this.join.on(h);
    }
    onPeerLeave(h: (c: { peerId: string }) => unknown) {
      return this.leaveE.on(h);
    }
    onError(h: (e: { code: string; message: string }) => unknown) {
      return this.errors.on(h);
    }
    getPeers() {
      const out: Record<string, unknown> = {};
      for (const r of rooms)
        if (r.api !== this && !r.api.left && r.strategy === this.strategy)
          out[r.peerId] = { pc: r.peerId };
      return out;
    }
    async leave() {
      this.left = true;
      for (const r of rooms)
        if (r.api !== this && !r.api.left && r.strategy === this.strategy)
          r.api.leaveE.emit({ peerId: this.peerId });
    }
  }
  const strategy = (name: string, up = true): { name: string; joinRoom: JoinRoomFn } => ({
    name,
    joinRoom: (config, roomId) => {
      const api = new FakeRoom(name, roomId, `peer${++n}`);
      if (up) {
        for (const r of rooms) {
          if (
            r.api.left ||
            r.strategy !== name ||
            r.roomId !== roomId ||
            r.password !== config.password
          )
            continue;
          // Like the real thing: peers meet a little later, not inside joinRoom().
          queueMicrotask(() => {
            r.api.join.emit({ peerId: api.peerId });
            api.join.emit({ peerId: r.api.peerId });
          });
        }
      }
      rooms.push({ strategy: name, roomId, password: config.password, peerId: api.peerId, api });
      return api;
    },
  });
  return { strategy, rooms };
}

describe("Trystero transport", () => {
  const base = { appId: "brygd-test", roomId: "ABCDEFGH01", secret: "abcdefghijklmnopqrstuv" };

  it("host joins every strategy; peers see each other and exchange messages", async () => {
    const f = fakeTrystero();
    const strategies = [f.strategy("nostr"), f.strategy("mqtt")];
    const timers = new ManualTimers();
    const errors: string[] = [];
    const host = createTrysteroTransport({
      ...base,
      strategies,
      mode: "host",
      timers,
      turnConfig: [{ urls: "turn:x" }],
      onError: (s, e) => errors.push(`${s}:${e.code}`),
    });
    const lh = record(host);
    expect(host.diagnostics().strategies).toEqual(["nostr", "mqtt"]);
    const client = createTrysteroTransport({ ...base, strategies, mode: "client", timers });
    const lc = record(client);
    await settle();
    expect(lh).toEqual(["+nostr:peer3"]);
    expect(lc).toEqual(["+nostr:peer1"]);
    client.send("nostr:peer1", { hello: true });
    host.broadcast("everyone");
    client.send("nostr:ghost", "dropped");
    expect(lh).toContain('nostr:peer3:{"hello":true}');
    expect(lc).toContain('nostr:peer1:"everyone"');
    // The WebRTC connection per peer, for the diagnostics panel (only connected peers).
    expect([...client.peerConnections()]).toEqual([["nostr:peer1", { pc: "peer1" }]]);
    f.rooms[0]?.api.errors.emit({ code: "relay-failed", message: "x" });
    expect(errors).toEqual(["nostr:relay-failed"]);
    // A wrong secret never meets the room.
    const stranger = createTrysteroTransport({
      ...base,
      secret: "wrong-wrong-wrong-wrong",
      strategies,
      mode: "client",
      timers,
    });
    expect(stranger.peers()).toEqual([]);
    client.close();
    client.close();
    expect(lh.at(-1)).toBe("-nostr:peer3");
    host.close();
    stranger.close();
  });

  it("a client falls back to the next strategy when nobody shows up in time", async () => {
    const f = fakeTrystero();
    const timers = new ManualTimers();
    const host = createTrysteroTransport({
      ...base,
      strategies: [f.strategy("mqtt")],
      mode: "host",
      timers,
    });
    const client = createTrysteroTransport({
      ...base,
      strategies: [f.strategy("nostr", false), f.strategy("mqtt")],
      mode: "client",
      connectTimeoutMs: 1000,
      timers,
    });
    expect(client.diagnostics()).toEqual({ strategies: ["nostr"], peers: [], fallbacks: 0 });
    timers.advance(999);
    expect(client.diagnostics().fallbacks).toBe(0);
    timers.advance(1);
    await settle();
    expect(client.diagnostics()).toEqual({
      strategies: ["mqtt"],
      peers: ["mqtt:peer1"],
      fallbacks: 1,
    });
    expect(host.peers()).toEqual(["mqtt:peer3"]);
    // Once connected, the timer is gone.
    expect(timers.count).toBe(0);
    client.close();
    host.close();
  });

  it("a single strategy keeps waiting; at least one strategy is needed", () => {
    const f = fakeTrystero();
    const timers = new ManualTimers();
    const client = createTrysteroTransport({
      ...base,
      strategies: [f.strategy("nostr")],
      mode: "client",
      timers,
    });
    timers.advance(60_000);
    expect(client.diagnostics()).toEqual({ strategies: ["nostr"], peers: [], fallbacks: 0 });
    client.close();
    expect(timers.count).toBe(0);
    expect(() => createTrysteroTransport({ ...base, strategies: [], mode: "host" })).toThrow(
      /at least one/,
    );
  });

  it("loads the real strategies (Nostr first, MQTT as fallback)", async () => {
    const strategies = await loadDefaultStrategies();
    expect(strategies.map((s) => s.name)).toEqual(["nostr", "mqtt"]);
    for (const s of strategies) expect(typeof s.joinRoom).toBe("function");
  });
});

describe("combineTransports", () => {
  it("prefixes peers by transport and routes sends", async () => {
    const n1 = new LoopbackNetwork();
    const n2 = new LoopbackNetwork();
    const host = combineTransports([n1.connect("h"), n2.connect("h")]);
    const lh = record(host);
    const a = n1.connect("a");
    const b = n2.connect("b");
    const la = record(a);
    const lb = record(b);
    await settle();
    expect(host.self).toBe("host");
    expect(host.peers().sort()).toEqual(["0:a", "1:b"]);
    a.send("h", "from a");
    host.send("1:b", "to b");
    host.broadcast("all");
    await settle();
    expect(lh).toContain('0:a:"from a"');
    expect(lb).toEqual(["+h", 'h:"to b"', 'h:"all"']);
    expect(la).toEqual(["+h", 'h:"all"']);
    n2.disconnect("b");
    await settle();
    expect(lh.at(-1)).toBe("-1:b");
    host.close();
    await settle();
    expect(la.at(-1)).toBe("-h");
  });
});

describe("realTimers", () => {
  it("wraps the environment's clock and timers", async () => {
    const { realTimers } = await import("./timers");
    expect(Math.abs(realTimers.now() - Date.now())).toBeLessThan(50);
    const fired: string[] = [];
    const cancelled = realTimers.setTimeout(() => fired.push("cancelled"), 1);
    realTimers.clearTimeout(cancelled);
    realTimers.setTimeout(() => fired.push("once"), 1);
    const every = realTimers.setInterval(() => fired.push("tick"), 1);
    await new Promise((r) => setTimeout(r, 30));
    realTimers.clearInterval(every);
    const ticks = fired.filter((f) => f === "tick").length;
    await new Promise((r) => setTimeout(r, 20));
    expect(fired).toContain("once");
    expect(fired).not.toContain("cancelled");
    expect(ticks).toBeGreaterThan(0);
    expect(fired.filter((f) => f === "tick").length).toBe(ticks);
  });
});
