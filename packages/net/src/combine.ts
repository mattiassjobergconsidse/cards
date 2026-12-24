/**
 * One transport over several: the host listens on the network transport(s)
 * and on the loopback its own UI uses, through a single interface. Peer IDs
 * are prefixed with the transport's index ("0:abc"), so they never clash.
 */
import { Emitter, type PeerId, type Transport } from "./transport";

export function combineTransports(transports: readonly Transport[], self = "host"): Transport {
  const message = new Emitter<[PeerId, unknown]>();
  const join = new Emitter<[PeerId]>();
  const leave = new Emitter<[PeerId]>();
  const unsubs = transports.flatMap((t, i) => [
    t.onMessage((peer, m) => message.emit(`${i}:${peer}`, m)),
    t.onPeerJoin((peer) => join.emit(`${i}:${peer}`)),
    t.onPeerLeave((peer) => leave.emit(`${i}:${peer}`)),
  ]);
  const split = (peer: PeerId): [Transport | undefined, PeerId] => {
    const at = peer.indexOf(":");
    return [transports[Number(peer.slice(0, at))], peer.slice(at + 1)];
  };
  return {
    self,
    send: (peer, m) => {
      const [t, inner] = split(peer);
      t?.send(inner, m);
    },
    broadcast: (m) => {
      for (const t of transports) t.broadcast(m);
    },
    onMessage: (h) => message.on(h),
    onPeerJoin: (h) => join.on(h),
    onPeerLeave: (h) => leave.on(h),
    peers: () => transports.flatMap((t, i) => t.peers().map((p) => `${i}:${p}`)),
    close: () => {
      for (const u of unsubs) u();
      for (const t of transports) t.close();
      message.clear();
      join.clear();
      leave.clear();
    },
  };
}
