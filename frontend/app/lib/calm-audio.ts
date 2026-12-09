// Sleep sounds for /calm, made with Web Audio: no audio files, nothing fetched. Brown and pink noise, rain, sea and a low drone.
//
// Rules this file keeps (plan Phase Z, and the test next to it holds each one):
//   - Nothing here touches the audio system until `play()` is called, and the screen calls `play()` only from a tap. Importing or rendering makes no
//     AudioContext. (The old scan sound toggle stays off by default and is a different thing: it is for the kit's own ticks.)
//   - The graph is as small as it can be: each sound is drawn once into ONE looping buffer when Play is pressed (the filters, the swell of the sea and the
//     drops of the rain are all baked into it), so the audio thread only plays one buffer through one gain. `scripts/calm-audio-load.mjs` measures it.
//   - A timer fades the sound out and the source is stopped on the audio clock, so the sound ends by itself even if the page is frozen in a pocket.
//   - Leaving the page stops it (`dispose`).

export const SOUNDS = [
  { id: "brown", name: "Brown noise", how: "A deep, soft rumble." },
  { id: "pink", name: "Pink noise", how: "Like a steady, soft hush." },
  { id: "rain", name: "Rain", how: "Steady rain with soft drops." },
  { id: "sea", name: "Sea", how: "Slow swells, one after another." },
  { id: "drone", name: "Low drone", how: "A warm, low hum." },
] as const;
export type SoundId = (typeof SOUNDS)[number]["id"];

export const TIMERS = [15, 30, 60] as const;
export const DEFAULT_TIMER = 30;
export const VOLUME = { min: 0.1, max: 0.8, start: 0.4 } as const;

/** What reaches the speaker is the slider times this, so the top of the slider is still a soft sound. */
const HEADROOM = 0.5;
const SEAM_SECONDS = 0.25;
const RAMP_IN_SECONDS = 2.5;
/** Nothing here needs more than this: the brightest sound (rain) has little above 8 kHz. A lower rate halves the work of the audio thread. */
const SAMPLE_RATE = 22050;
const TWO_PI = Math.PI * 2;

export const clampVolume = (v: number) => (Number.isFinite(v) ? Math.min(VOLUME.max, Math.max(VOLUME.min, v)) : VOLUME.start);

/** The last stretch of the timer is a slow fade: a fifth of it, between 15 and 40 seconds. */
export const fadeSeconds = (totalSeconds: number) => Math.min(40, Math.max(15, totalSeconds / 5));

// --- drawing the sounds (pure; `random` is injected so tests are repeatable) ----------------------------------------------------------------

type Random = () => number;

/** Scales to a peak of 0.9 so every sound starts at the same loudness. */
function normalise(out: Float32Array): Float32Array {
  let peak = 0;
  for (let i = 0; i < out.length; i += 1) peak = Math.max(peak, Math.abs(out[i]));
  const scale = peak > 0 ? 0.9 / peak : 1;
  for (let i = 0; i < out.length; i += 1) out[i] *= scale;
  return out;
}

/** Blends the last stretch into the first, so a loop has no click. */
function seam(out: Float32Array, sampleRate: number): void {
  const n = out.length;
  const len = Math.min(Math.floor(sampleRate * SEAM_SECONDS), Math.floor(n / 2));
  for (let i = 0; i < len; i += 1) {
    const t = i / len;
    out[n - len + i] = out[n - len + i] * (1 - t) + out[i] * t;
  }
}

/** One loopable stretch of noise. Brown is a leaky running sum (low frequencies swell); pink is Paul Kellet's refined filter (about -3 dB an octave). */
export function noise(kind: "brown" | "pink", sampleRate: number, random: Random = Math.random, seconds = 8): Float32Array {
  const n = Math.max(2, Math.floor(sampleRate * seconds));
  const out = new Float32Array(n);
  if (kind === "brown") {
    let last = 0;
    for (let i = 0; i < n; i += 1) {
      last = (last + 0.02 * (random() * 2 - 1)) / 1.02;
      out[i] = last;
    }
  } else {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i += 1) {
      const white = random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
    }
  }
  seam(out, sampleRate);
  return normalise(out);
}

/** Three low notes a fifth apart (55, 82.5 and 110 Hz) under a slow swell. Whole numbers of cycles fit the 16 seconds, so it loops without a seam. */
export function drone(sampleRate: number, seconds = 16): Float32Array {
  const n = Math.floor(sampleRate * seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / sampleRate;
    const swell = 0.82 + 0.18 * Math.sin((TWO_PI * t) / seconds);
    out[i] = swell * (0.5 * Math.sin(TWO_PI * 55 * t) + 0.3 * Math.sin(TWO_PI * 82.5 * t) + 0.2 * Math.sin(TWO_PI * 110 * t));
  }
  return normalise(out);
}

/** Brown noise through a low-pass that opens as each wave rises, under a swell: a wave about every ten seconds. */
export function sea(sampleRate: number, random: Random = Math.random, seconds = 20): Float32Array {
  const src = noise("brown", sampleRate, random, seconds);
  const out = new Float32Array(src.length);
  let y = 0;
  const run = (write: boolean) => {
    for (let i = 0; i < src.length; i += 1) {
      const wave = 0.5 + 0.5 * Math.sin((TWO_PI * i) / sampleRate / 10);
      const cutoff = 220 + 300 * wave;
      y += (1 - Math.exp((-TWO_PI * cutoff) / sampleRate)) * (src[i] - y);
      if (write) out[i] = y * (0.35 + 0.65 * wave);
    }
  };
  run(false);   // a first pass only to bring the filter to where the loop ends, so the second one starts where the last one left off
  run(true);
  return normalise(out);
}

/** Where the next drops fall, in seconds from `from`, about `perSecond` a second, never closer than 40 ms. Poisson: gaps are exponential. */
export function dropTimes(from: number, until: number, perSecond: number, random: Random = Math.random): number[] {
  const out: number[] = [];
  let t = from;
  for (;;) {
    t += Math.max(0.04, -Math.log(1 - random()) / perSecond);
    if (t >= until) return out;
    out.push(t);
  }
}

/** Steady rain (pink noise with the low end taken out) and soft drops, about seven a second, mixed in. Drops that run past the end wrap round to the start. */
export function rain(sampleRate: number, random: Random = Math.random, seconds = 30, perSecond = 7): Float32Array {
  const hiss = noise("pink", sampleRate, random, seconds);
  const n = hiss.length;
  const out = new Float32Array(n);
  const keep = Math.exp((-TWO_PI * 700) / sampleRate);
  let low = 0;
  for (let i = 0; i < n; i += 1) {
    low = (1 - keep) * hiss[i] + keep * low;   // a one-pole low-pass; what it leaves out is the hiss we keep
    out[i] = 0.5 * (hiss[i] - low);
  }
  const length = Math.floor(sampleRate * 0.04);
  for (const at of dropTimes(0, seconds, perSecond, random)) {
    const start = Math.floor(at * sampleRate);
    const level = 0.05 + random() * 0.14;
    const rate = 0.7 + random() * 0.8;
    let prev = 0;
    for (let k = 0; k < length; k += 1) {
      const white = random() * 2 - 1;
      const bright = white - prev * 0.6;   // a touch of high-pass, so a drop is a tick and not a thud
      prev = white;
      out[(start + Math.floor(k / rate)) % n] += level * bright * Math.exp((-6 * k) / length);
    }
  }
  seam(out, sampleRate);
  return normalise(out);
}

/** The loop for one sound at one sample rate. */
export function render(id: SoundId, sampleRate: number, random: Random = Math.random): Float32Array {
  return id === "brown" || id === "pink" ? noise(id, sampleRate, random) : id === "rain" ? rain(sampleRate, random) : id === "sea" ? sea(sampleRate, random) : drone(sampleRate);
}

// --- the player ---------------------------------------------------------------------------------------------------------------------------

type Ctx = typeof AudioContext;

interface Playing {
  id: SoundId;
  /** Audio-clock time the sound ends by itself. */
  endsAt: number;
  /** Seconds of the fade at the end. */
  fade: number;
}

export interface CalmPlayer {
  /** Starts a sound. Must be called from a tap: this is the only place an AudioContext is made. */
  play(id: SoundId, minutes: number, volume: number): Playing | null;
  setVolume(volume: number): void;
  /** Fades out over `seconds` (0 for at once) and lets go of everything. */
  stop(seconds?: number): void;
  playing(): Playing | null;
  /** Stops at once: for leaving the page. */
  dispose(): void;
}

export function createPlayer(deps: { Ctx?: Ctx | undefined; random?: Random; setTimer?: typeof setTimeout; clearTimer?: typeof clearTimeout } = {}): CalmPlayer {
  const random = deps.random ?? Math.random;
  const setTimer = deps.setTimer ?? setTimeout;
  const clearTimer = deps.clearTimer ?? clearTimeout;
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let source: AudioBufferSourceNode | null = null;
  let current: Playing | null = null;
  let closer: ReturnType<typeof setTimeout> | null = null;

  function release() {
    if (closer) clearTimer(closer);
    closer = null;
    try { source?.stop(); } catch { /* already stopped */ }
    try { source?.disconnect(); } catch { /* already gone */ }
    try { master?.disconnect(); } catch { /* already gone */ }
    void ctx?.close().catch(() => {});
    ctx = master = source = null;
    current = null;
  }

  return {
    play(id, minutes, volume) {
      release();   // one sound at a time
      const Ctor = deps.Ctx ?? (typeof window !== "undefined" ? ((window as unknown as { AudioContext?: Ctx }).AudioContext ?? (window as unknown as { webkitAudioContext?: Ctx }).webkitAudioContext) : undefined);
      if (!Ctor) return null;
      try {
        // a slow, low-power context at a low sample rate; a browser that refuses an option gets the next simpler one
        let c: AudioContext | null = null;
        for (const options of [{ latencyHint: "playback", sampleRate: SAMPLE_RATE }, { latencyHint: "playback" }, undefined] as const) {
          try {
            c = new Ctor(options as AudioContextOptions | undefined);
            break;
          } catch { /* try the next one */ }
        }
        if (!c) return null;
        ctx = c;
        void c.resume().catch(() => {});
        const data = render(id, c.sampleRate, random);
        const buffer = c.createBuffer(1, data.length, c.sampleRate);
        buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
        const total = Math.max(1, minutes) * 60;
        const fade = fadeSeconds(total);
        const now = c.currentTime;
        const level = clampVolume(volume) * HEADROOM;
        master = c.createGain();
        master.gain.setValueAtTime(0, now);
        master.gain.linearRampToValueAtTime(level, now + RAMP_IN_SECONDS);
        master.gain.setValueAtTime(level, now + total - fade);   // holds the level, then the fade begins
        master.gain.linearRampToValueAtTime(0, now + total);
        master.connect(c.destination);
        source = c.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(master);
        source.start(now);
        source.stop(now + total + 0.1);   // on the audio clock: it ends even if the page's timers are frozen
        current = { id, endsAt: now + total, fade };
        closer = setTimer(() => release(), (total + 1) * 1000);
        return current;
      } catch {
        release();
        return null;
      }
    },
    setVolume(volume) {
      if (!ctx || !master || !current) return;
      const t = ctx.currentTime;
      const level = clampVolume(volume) * HEADROOM;
      // changes the level now and keeps the fade at the end of the timer
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      if (current.endsAt - current.fade > t + 0.5) {
        master.gain.linearRampToValueAtTime(level, t + 0.3);
        master.gain.setValueAtTime(level, current.endsAt - current.fade);
      }
      master.gain.linearRampToValueAtTime(0, current.endsAt);
    },
    stop(seconds = 3) {
      if (!ctx || !master) return;
      if (seconds <= 0) return release();
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(0, t + seconds);
      if (closer) clearTimer(closer);
      closer = setTimer(() => release(), (seconds + 0.3) * 1000);
      current = null;
    },
    playing: () => current,
    dispose: release,
  };
}
