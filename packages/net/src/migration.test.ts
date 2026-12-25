/** Host migration's backup and adopt (Phase 12 addition: stand-ins). */
import { createRegistry } from "@cards/games";
import { defaultLobbySettings } from "@cards/protocol";
import { describe, expect, it } from "vitest";
import { adoptBackup, makeBackup } from "./migration";
import type { HostSnapshot } from "./store";

const snapshot = (): HostSnapshot => ({
  schema: 1,
  roomId: "ABCDEFGHJK",
  secret: "s3cret-s3cret-s3cret-xy",
  hostToken: "host-token-0123456789",
  players: [
    { id: "p1", token: "host-token-0123456789", name: "Ada", ready: true, host: true },
    {
      id: "p2",
      token: "bo-token-0123456789ab",
      name: "Bo",
      ready: true,
      host: false,
      standIn: "normal",
    },
    {
      id: "p3",
      token: "cy-token-0123456789ab",
      name: "Cy",
      ready: true,
      host: false,
      standIn: "normal",
    },
  ],
  settings: defaultLobbySettings("hollywood"),
  nextPlayer: 4,
  game: null,
  acks: {},
  savedAt: 0,
  epoch: 0,
});

describe("stand-ins across a host handover", () => {
  it("keep standing in for the others; the new host's own seat is never stood in for", async () => {
    const backup = await makeBackup(snapshot());
    const adopted = await adoptBackup(backup, "bo-token-0123456789ab", createRegistry());
    const bo = adopted.players.find((p) => p.id === "p2");
    const cy = adopted.players.find((p) => p.id === "p3");
    expect(bo?.host).toBe(true);
    expect(bo?.standIn).toBeUndefined();
    expect(cy?.standIn).toBe("normal");
    expect(adopted.players.find((p) => p.id === "p1")?.host).toBe(false);
  });
});
