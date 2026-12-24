/**
 * The transport abstraction (PLAN.md §6): runtimes only see peers and
 * JSON messages, so the same host and client code runs over the in-memory
 * loopback (tests, the host's own UI), BroadcastChannel (several tabs) and
 * Trystero/WebRTC (real phones).
 */

/** A peer's ID on this transport (opaque; changes when the peer reconnects with a new connection). */
export type PeerId = string;

export type Unsubscribe = () => void;

export interface Transport {
  /** This side's own peer ID. */
  readonly self: PeerId;
  /** Send to one peer. Silently dropped if the peer isn't connected. */
  send(peer: PeerId, message: unknown): void;
  /** Send to every connected peer. */
  broadcast(message: unknown): void;
  onMessage(handler: (peer: PeerId, message: unknown) => void): Unsubscribe;
  onPeerJoin(handler: (peer: PeerId) => void): Unsubscribe;
  onPeerLeave(handler: (peer: PeerId) => void): Unsubscribe;
  /** Peers connected right now. */
  peers(): PeerId[];
  /** Leave; no more events afterwards. */
  close(): void;
}

/** A tiny listener list used by every transport. */
export class Emitter<A extends unknown[]> {
  private readonly handlers = new Set<(...args: A) => void>();

  on(handler: (...args: A) => void): Unsubscribe {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  emit(...args: A): void {
    for (const h of [...this.handlers]) h(...args);
  }

  clear(): void {
    this.handlers.clear();
  }
}

/** Messages must survive the wire: a JSON round trip (catches undefined, Maps, cycles early). */
export function wireCopy<T>(message: T): T {
  return JSON.parse(JSON.stringify(message)) as T;
}
