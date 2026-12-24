/** The host's last settings per game, kept in IndexedDB. */
import { defaultLobbySettings } from "@cards/protocol";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { REGISTRY } from "../games";
import { loadSettings, saveSettings } from "./prefs";

describe("remembered settings", () => {
  it("round-trips a game's settings, without the dealer", async () => {
    const idb = new IDBFactory();
    expect(await loadSettings("hollywood", REGISTRY, idb)).toBeNull();
    const settings = {
      ...defaultLobbySettings("hollywood"),
      houseRules: { jokers: 6, runWrap: true },
      dealer: "p2",
      claimSeconds: null,
    };
    await saveSettings(settings, idb);
    expect(await loadSettings("hollywood", REGISTRY, idb)).toEqual({
      ...settings,
      dealer: "random",
    });
  });

  it("drops settings that no longer fit the game's rules", async () => {
    const idb = new IDBFactory();
    await saveSettings({ ...defaultLobbySettings("hollywood"), houseRules: { jokers: 99 } }, idb);
    expect(await loadSettings("hollywood", REGISTRY, idb)).toBeNull();
  });

  it("works without IndexedDB, or when it fails", async () => {
    expect(await loadSettings("hollywood", REGISTRY, undefined)).toBeNull();
    await saveSettings(defaultLobbySettings("hollywood"), undefined);
    const failing = {
      open: () => {
        throw new Error("blocked");
      },
    } as unknown as IDBFactory;
    expect(await loadSettings("hollywood", REGISTRY, failing)).toBeNull();
    await saveSettings(defaultLobbySettings("hollywood"), failing);
  });
});
