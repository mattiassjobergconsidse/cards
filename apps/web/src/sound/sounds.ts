/**
 * The sound set (STYLE_GUIDE §7; engine ported from brew), generated in code
 * with the Web Audio API: no recorded files, so nothing to license
 * (docs/design/CREDITS.md). Each sound is a short recipe of oscillators and
 * filtered noise: paper and felt, not bleeps.
 *
 * Sounds start only after a user gesture (browsers require it), are kept
 * quiet, and play only while the *Sound* setting is on. Phase 9 hooks them
 * to game events.
 */
import { getSetting } from "../settings/settings";

export const SOUND_NAMES = ["deal", "draw", "snap", "shuffle", "buy", "goOut"] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

/** The part of the Web Audio API the recipes use (so tests can pass a fake). */
export interface AudioLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNode;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  createBiquadFilter(): BiquadFilterNode;
  createBuffer(channels: number, length: number, rate: number): AudioBuffer;
  createBufferSource(): AudioBufferSourceNode;
}

/** A gain envelope: quick attack, exponential decay to silence. */
function envelope(
  ctx: AudioLike,
  at: number,
  peak: number,
  decay: number,
  attack = 0.005,
): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(ctx.destination);
  return g;
}

function tone(
  ctx: AudioLike,
  opts: {
    at: number;
    type: OscillatorType;
    from: number;
    to?: number;
    peak: number;
    decay: number;
  },
) {
  const o = ctx.createOscillator();
  o.type = opts.type;
  o.frequency.setValueAtTime(opts.from, opts.at);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, opts.at + opts.decay);
  o.connect(envelope(ctx, opts.at, opts.peak, opts.decay));
  o.start(opts.at);
  o.stop(opts.at + opts.decay + 0.05);
}

function noise(
  ctx: AudioLike,
  opts: {
    at: number;
    seconds: number;
    peak: number;
    filter: BiquadFilterType;
    freq: number;
    q?: number;
    seed?: number;
  },
) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * opts.seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // A fixed pseudo-random sequence: every play sounds the same.
  let seed = opts.seed ?? 7;
  for (let i = 0; i < length; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 2147483647) * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const f = ctx.createBiquadFilter();
  f.type = opts.filter;
  f.frequency.setValueAtTime(opts.freq, opts.at);
  f.Q.setValueAtTime(opts.q ?? 1, opts.at);
  src.connect(f);
  f.connect(envelope(ctx, opts.at, opts.peak, opts.seconds));
  src.start(opts.at);
  src.stop(opts.at + opts.seconds + 0.05);
}

export const RECIPES: Readonly<Record<SoundName, (ctx: AudioLike, at: number) => void>> = {
  /** A card slides across the felt: a short, soft brush. */
  deal: (ctx, at) =>
    noise(ctx, { at, seconds: 0.09, peak: 0.22, filter: "bandpass", freq: 2400, q: 0.8 }),
  /** A card drawn from the stock: a lighter brush with a little lift at the end. */
  draw: (ctx, at) => {
    noise(ctx, { at, seconds: 0.07, peak: 0.18, filter: "bandpass", freq: 3200, q: 1 });
    noise(ctx, {
      at: at + 0.06,
      seconds: 0.03,
      peak: 0.1,
      filter: "highpass",
      freq: 5000,
      seed: 11,
    });
  },
  /** A card put down firmly (discard, meld): a short papery snap. */
  snap: (ctx, at) => {
    noise(ctx, { at, seconds: 0.035, peak: 0.35, filter: "highpass", freq: 1800 });
    tone(ctx, { at, type: "triangle", from: 240, to: 120, peak: 0.12, decay: 0.06 });
  },
  /** A riffle shuffle: a quick run of tiny clicks. */
  shuffle: (ctx, at) => {
    for (let i = 0; i < 18; i++)
      noise(ctx, {
        at: at + i * 0.028 + (i % 3) * 0.004,
        seconds: 0.018,
        peak: 0.12 + (i % 4) * 0.02,
        filter: "bandpass",
        freq: 2600 + (i % 5) * 300,
        q: 2,
        seed: 7 + i,
      });
  },
  /** Someone buys: two cards swept in and a soft chime. */
  buy: (ctx, at) => {
    noise(ctx, { at, seconds: 0.08, peak: 0.16, filter: "bandpass", freq: 2400 });
    noise(ctx, {
      at: at + 0.1,
      seconds: 0.08,
      peak: 0.16,
      filter: "bandpass",
      freq: 2800,
      seed: 13,
    });
    tone(ctx, { at: at + 0.12, type: "sine", from: 1318, peak: 0.08, decay: 0.35 });
  },
  /** A player goes out: a short, bright three-note flourish. */
  goOut: (ctx, at) => {
    for (const [i, f] of [659, 784, 1047].entries())
      tone(ctx, {
        at: at + i * 0.11,
        type: "triangle",
        from: f,
        peak: 0.16,
        decay: i === 2 ? 0.6 : 0.16,
      });
  },
};

let shared: AudioLike | null = null;

/** Play a sound now, if the player wants sound (creates the audio context on first use). */
export function playSound(name: SoundName): void {
  if (!getSetting("sound")) return;
  const Ctor = (globalThis as { AudioContext?: new () => AudioLike }).AudioContext;
  if (!Ctor) return;
  shared ??= new Ctor();
  RECIPES[name](shared, shared.currentTime + 0.01);
}
