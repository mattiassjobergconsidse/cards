/**
 * In-memory transport (PLAN.md §6.1): the host's own UI talks to the host
 * runtime through it, and tests use it for whole networks. Delivery is
 * asynchronous (a microtask) and in order per link, like a real data channel,
 * and every message is copied through JSON.
 *
 * Test controls: `disconnect(peer)` drops a peer as if its connection broke;
 * `reconnect(peer)` brings it back with the same ID; `lose` drops chosen
 * messages while the connection stays up.
 */
import { Emitter, type PeerId, type Transport, wireCopy } from "./transport";

interface Endpoint {
  readonly id: PeerId;
  connected: boolean;
  readonly message: Emitter<[PeerId, unknown]>;
  readonly join: Emitter<[PeerId]>;
  readonly leave: Emitter<[PeerId]>;
}

export class LoopbackNetwork {
  private readonly endpoints = new Map<PeerId, Endpoint>();
  /** Messages sent, for tests that count traffic. */
  sent = 0;
  /** Test control: messages for which this returns true are silently lost. */
  lose: ((from: PeerId, to: PeerId, message: unknown) => boolean) | null = null;

  /** Join the network as `id`. Everyone already connected sees the new peer, and it sees them. */
  connect(id: PeerId): Transport {
    if (this.endpoints.get(id)?.connected) throw new Error(`peer ${id} is already connected`);
    const ep: Endpoint = this.endpoints.get(id) ?? {
      id,
      connected: false,
      message: new Emitter(),
      join: new Emitter(),
      leave: new Emitter(),
    };
    this.endpoints.set(id, ep);
    this.bringUp(ep);
    return this.transportFor(ep);
  }

  /** Drop a peer's connection (it and everyone else see a leave). */
  disconnect(id: PeerId): void {
    const ep = this.endpoints.get(id);
    if (!ep?.connected) return;
    ep.connected = false;
    for (const other of this.others(ep)) {
      queueMicrotask(() => {
        other.leave.emit(id);
        ep.leave.emit(other.id);
      });
    }
  }

  /** Bring a dropped peer back with the same ID and listeners. */
  reconnect(id: PeerId): void {
    const ep = this.endpoints.get(id);
    if (!ep || ep.connected) return;
    this.bringUp(ep);
  }

  private bringUp(ep: Endpoint): void {
    ep.connected = true;
    for (const other of this.others(ep)) {
      queueMicrotask(() => {
        if (!ep.connected || !other.connected) return;
        other.join.emit(ep.id);
        ep.join.emit(other.id);
      });
    }
  }

  private others(ep: Endpoint): Endpoint[] {
    return [...this.endpoints.values()].filter((e) => e !== ep && e.connected);
  }

  private deliver(from: Endpoint, to: Endpoint | undefined, message: unknown): void {
    if (!from.connected || !to?.connected) return;
    if (this.lose?.(from.id, to.id, message)) return;
    const copy = wireCopy(message);
    this.sent += 1;
    queueMicrotask(() => {
      if (from.connected && to.connected) to.message.emit(from.id, copy);
    });
  }

  private transportFor(ep: Endpoint): Transport {
    return {
      self: ep.id,
      send: (peer, message) => this.deliver(ep, this.endpoints.get(peer), message),
      broadcast: (message) => {
        for (const other of this.others(ep)) this.deliver(ep, other, message);
      },
      onMessage: (h) => ep.message.on(h),
      onPeerJoin: (h) => ep.join.on(h),
      onPeerLeave: (h) => ep.leave.on(h),
      peers: () => (ep.connected ? this.others(ep).map((e) => e.id) : []),
      close: () => {
        this.disconnect(ep.id);
        queueMicrotask(() => {
          ep.message.clear();
          ep.join.clear();
          ep.leave.clear();
          this.endpoints.delete(ep.id);
        });
      },
    };
  }
}
