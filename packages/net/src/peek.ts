/**
 * A look at a room's lobby before joining it (the join form greys out taken
 * colours and names): "peek" to every peer, again every `everyMs`, and pass
 * each lobby the host sends back to `onLobby`. The host keeps no record of a
 * peek, so it takes no seat and isn't counted as a TV.
 */
import { type LobbyView, PROTOCOL_VERSION, parseHostMessage } from "@cards/protocol";
import { realTimers, type Timers } from "./timers";
import type { Transport } from "./transport";

export function peekLobby(options: {
  readonly transport: Transport;
  readonly build: string;
  readonly onLobby: (lobby: LobbyView) => void;
  readonly timers?: Timers;
  /** Default 3 s. */
  readonly everyMs?: number;
}): () => void {
  const { transport, build, onLobby } = options;
  const timers = options.timers ?? realTimers;
  const peek = (peer: string) =>
    transport.send(peer, { t: "peek", protocol: PROTOCOL_VERSION, build });
  const unsubs = [
    transport.onPeerJoin(peek),
    transport.onMessage((_peer, data) => {
      const msg = parseHostMessage(data);
      if (msg?.t === "lobby") onLobby(msg.lobby);
    }),
  ];
  const all = () => {
    for (const p of transport.peers()) peek(p);
  };
  all();
  const timer = timers.setInterval(all, options.everyMs ?? 3000);
  return () => {
    timers.clearInterval(timer);
    for (const u of unsubs) u();
  };
}
