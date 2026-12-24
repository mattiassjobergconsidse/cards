import { afterEach, describe, expect, it, vi } from "vitest";
import { setSetting } from "../settings/settings";
import { type AudioLike, playSound, RECIPES, SOUND_NAMES } from "./sounds";

/** A fake Web Audio context that records what each recipe builds. */
function fakeAudio() {
  const log: string[] = [];
  const param = () => ({
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = (kind: string) => ({
    kind,
    connect: vi.fn(),
    start: vi.fn(() => log.push(`start ${kind}`)),
    stop: vi.fn(),
    frequency: param(),
    gain: param(),
    Q: param(),
    type: "",
    buffer: null as unknown,
  });
  const ctx = {
    currentTime: 1,
    sampleRate: 8000,
    destination: {} as AudioNode,
    createOscillator: () => node("osc"),
    createGain: () => node("gain"),
    createBiquadFilter: () => node("filter"),
    createBuffer: (_c: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
    createBufferSource: () => node("noise"),
  } as unknown as AudioLike;
  return { ctx, log };
}

afterEach(() => {
  vi.unstubAllGlobals();
  setSetting("sound", true);
});

describe("generated sounds", () => {
  it("every sound builds and starts at least one voice", () => {
    expect(Object.keys(RECIPES).sort()).toEqual([...SOUND_NAMES].sort());
    for (const name of SOUND_NAMES) {
      const { ctx, log } = fakeAudio();
      RECIPES[name](ctx, 1);
      expect(log.length, name).toBeGreaterThan(0);
    }
  });

  it("does nothing where the browser has no Web Audio", () => {
    expect(() => playSound("snap")).not.toThrow();
  });

  it("plays through the shared context only while sound is on", () => {
    const { ctx, log } = fakeAudio();
    class FakeAudioContext {
      constructor() {
        // biome-ignore lint/correctness/noConstructorReturn: hands the shared fake to playSound
        return ctx;
      }
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    setSetting("sound", false);
    playSound("deal");
    expect(log).toHaveLength(0);
    setSetting("sound", true);
    playSound("deal");
    playSound("goOut");
    expect(log.length).toBeGreaterThan(1);
  });
});
