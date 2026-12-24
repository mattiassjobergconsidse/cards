/** @cards/net: transports, HostRuntime and ClientRuntime (PLAN.md §6). Ported from brew. */
import { PROTOCOL_VERSION } from "@cards/protocol";

export const NET_PROTOCOL_VERSION = PROTOCOL_VERSION;

export { type ChannelLike, channelName, createBroadcastChannelTransport } from "./broadcastChannel";
export {
  type ClientOptions,
  ClientRuntime,
  type ClientSnapshot,
  type ConnectionStatus,
  type IntentResult,
} from "./client";
export { combineTransports } from "./combine";
export { type BotMoveInput, type HostOptions, HostRuntime, type HostStatus } from "./host";
export { LoopbackNetwork } from "./loopback";
export { adoptBackup, type HostBackup, hashToken, makeBackup } from "./migration";
export { peekLobby } from "./peek";
export {
  type HostGameRecord,
  type HostPlayerRecord,
  type HostSnapshot,
  type HostStore,
  IndexedDbHostStore,
  MemoryHostStore,
} from "./store";
export { realTimers, type Timers } from "./timers";
export { Emitter, type PeerId, type Transport, type Unsubscribe, wireCopy } from "./transport";
export {
  createTrysteroTransport,
  DEFAULT_CONNECT_TIMEOUT_MS,
  type JoinRoomFn,
  type RoomLike,
  type SignalingStrategy,
  type TrysteroDiagnostics,
  type TrysteroOptions,
  type TrysteroTransport,
  type TurnServer,
} from "./trystero";
export { loadDefaultStrategies } from "./trysteroStrategies";
