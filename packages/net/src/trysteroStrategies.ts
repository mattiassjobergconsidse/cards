/**
 * The real Trystero signaling strategies, loaded on demand (they pull in
 * relay clients, so they're kept out of the main bundle until a game starts).
 * Nostr first (Trystero's default), MQTT as the fallback.
 */
import type { JoinRoomFn, SignalingStrategy } from "./trystero";

export async function loadDefaultStrategies(): Promise<SignalingStrategy[]> {
  const [nostr, mqtt] = await Promise.all([
    import("@trystero-p2p/nostr"),
    import("@trystero-p2p/mqtt"),
  ]);
  return [
    { name: "nostr", joinRoom: nostr.joinRoom as unknown as JoinRoomFn },
    { name: "mqtt", joinRoom: mqtt.joinRoom as unknown as JoinRoomFn },
  ];
}
