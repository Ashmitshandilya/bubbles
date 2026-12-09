import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_TIMER, SOUNDS, TIMERS, VOLUME, clampVolume, createPlayer, drone, dropTimes, fadeSeconds, noise, rain, render, sea } from "./calm-audio";

// A stand-in for the browser's audio system that remembers what was built, so no speaker is needed.
function fake() {
  const log = { contexts: 0, closed: 0, sources: [] as Array<{ kind: string; started: number | null; stopped: number | null }>, ramps: [] as Array<[string, number, number]> };
  const param = (name: string, value = 0) => ({
    value,
    setValueAtTime: (v: number, t: number) => void log.ramps.push([`${name}:set`, v, t]),
    linearRampToValueAtTime: (v: number, t: number) => void log.ramps.push([`${name}:ramp`, v, t]),
    cancelScheduledValues: () => {},
  });
  const node = () => {
    const self: Record<string, unknown> = { connect: (to: unknown) => to, disconnect: () => {} };
    return self;
  };
  class Ctx {
    sampleRate = 8000;
    currentTime = 10;
    destination = node();
    constructor() { log.contexts += 1; }
    resume() { return Promise.resolve(); }
    close() { log.closed += 1; return Promise.resolve(); }
    createGain() { return { ...node(), gain: param("gain") }; }
    createBiquadFilter() { return { ...node(), frequency: param("freq"), Q: param("q"), type: "" }; }
    createBuffer(_c: number, length: number) { return { length, copyToChannel: () => {} }; }
    createBufferSource() {
      const rec = { kind: "buffer", started: null as number | null, stopped: null as number | null };
      log.sources.push(rec);
      return { ...node(), buffer: null, loop: false, playbackRate: param("rate", 1), start: (t: number) => { rec.started = t; }, stop: (t?: number) => { rec.stopped = t ?? rec.stopped ?? -1; } };
    }
    createOscillator() {
      const rec = { kind: "osc", started: null as number | null, stopped: null as number | null };
      log.sources.push(rec);
      return { ...node(), frequency: param("hz"), start: (t: number) => { rec.started = t; }, stop: (t?: number) => { rec.stopped = t ?? rec.stopped ?? -1; } };
    }
  }
  return { log, Ctx: Ctx as unknown as typeof AudioContext };
}

describe("sound never starts without a tap", () => {
  it("making a player, reading its state and changing the volume build no audio system", () => {
    const { log, Ctx } = fake();
    const player = createPlayer({ Ctx });
    player.setVolume(0.5);
    player.stop();
    expect(player.playing()).toBeNull();
    expect(log.contexts).toBe(0);
  });

  it("the audio system is made in exactly one place, inside play(), and nowhere else in the app", () => {
    const here = readFileSync(join(__dirname, "calm-audio.ts"), "utf8").replace(/\/\/.*$/gm, "");
    expect((here.match(/new Ctor\(/g) ?? []).length).toBe(1);
    expect(here.indexOf("new Ctor(")).toBeGreaterThan(here.indexOf("play(id, minutes, volume)"));
    const root = join(__dirname, "..", "..");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (["node_modules", ".next", ".git"].includes(name)) continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && /\b(AudioContext|webkitAudioContext)\b/.test(readFileSync(full, "utf8"))) hits.push(full.slice(root.length + 1));
      }
    };
    walk(join(root, "app"));
    walk(join(root, "components"));
    expect(hits).toEqual(["app/lib/calm-audio.ts"]);
  });

  it("with no audio system in the browser, play() says so and does not throw", () => {
    expect(createPlayer({ Ctx: undefined }).play("rain", 15, 0.4)).toBeNull();
  });
});

describe("play", () => {
  it.each(SOUNDS.map((s) => s.id))("%s: one context, one looping source, started now and stopped on the audio clock after the timer", (id) => {
    vi.useFakeTimers();
    const { log, Ctx } = fake();
    const player = createPlayer({ Ctx });
    const playing = player.play(id, 30, 0.4)!;
    expect(log.contexts).toBe(1);
    expect(playing).toMatchObject({ id, endsAt: 10 + 1800 });
    expect(log.sources).toHaveLength(1);   // the whole sound is baked into one buffer: the audio thread has almost nothing to do
    expect(log.sources[0].started).toBe(10);
    expect(log.sources[0].stopped).toBeCloseTo(10 + 1800 + 0.1);
    player.dispose();
    expect(log.closed).toBe(1);
    vi.useRealTimers();
  });

  it("asks for a slow, low-power context at a low sample rate, and falls back when a browser refuses an option", () => {
    const seen: unknown[] = [];
    const { Ctx } = fake();
    class Picky extends (Ctx as unknown as new () => object) {
      constructor(options?: { sampleRate?: number }) {
        super();
        seen.push(options);
        if (options?.sampleRate) throw new Error("no custom rate here");
      }
    }
    expect(createPlayer({ Ctx: Picky as unknown as typeof AudioContext }).play("pink", 15, 0.4)).not.toBeNull();
    expect(seen).toEqual([{ latencyHint: "playback", sampleRate: 22050 }, { latencyHint: "playback" }]);
  });

  it("starts silent, rises slowly, holds, then fades to nothing exactly at the end", () => {
    vi.useFakeTimers();
    const { log, Ctx } = fake();
    createPlayer({ Ctx }).play("brown", 15, 0.4);
    const master = log.ramps.filter(([name]) => name.startsWith("gain"));
    expect(master[0]).toEqual(["gain:set", 0, 10]);
    expect(master[1][1]).toBeCloseTo(0.2);   // 0.4 on the slider is 0.2 at the speaker
    expect(master[1][2]).toBeGreaterThan(11);
    const end = master[master.length - 1];
    expect(end).toEqual(["gain:ramp", 0, 10 + 900]);
    expect(master[master.length - 2][2]).toBeCloseTo(10 + 900 - fadeSeconds(900));
    vi.useRealTimers();
  });

  it("the timer closes the audio system by itself", () => {
    vi.useFakeTimers();
    const { log, Ctx } = fake();
    const player = createPlayer({ Ctx });
    player.play("pink", 15, 0.4);
    vi.advanceTimersByTime(15 * 60 * 1000 + 1500);
    expect(player.playing()).toBeNull();
    expect(log.closed).toBe(1);
    vi.useRealTimers();
  });

  it("stop() fades then lets go, and dispose() stops at once; a new sound replaces the old one", () => {
    vi.useFakeTimers();
    const { log, Ctx } = fake();
    const player = createPlayer({ Ctx });
    player.play("sea", 30, 0.4);
    player.stop(3);
    expect(log.closed).toBe(0);
    vi.advanceTimersByTime(3400);
    expect(log.closed).toBe(1);
    player.play("rain", 30, 0.4);
    player.play("drone", 30, 0.4);
    expect(log.contexts).toBe(3);
    expect(log.closed).toBe(2);   // the rain was let go of when the drone began
    player.dispose();
    expect(log.closed).toBe(3);
    vi.useRealTimers();
  });
});

describe("the sounds themselves", () => {
  const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const peak = (d: Float32Array) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  /** How far apart neighbouring samples are in the middle of the loop; a seam should jump no more than a few of these. */
  const step = (d: Float32Array) => d.slice(1000, 2000).reduce((sum, v, i, a) => (i ? sum + Math.abs(v - a[i - 1]) : sum), 0) / 999;

  it.each(["brown", "pink"] as const)("%s noise is loopable, quiet at the seam and peaks at 0.9", (kind) => {
    const data = noise(kind, 8000, seeded(3));
    expect(data.length).toBe(64000);
    expect(peak(data)).toBeCloseTo(0.9, 5);
    expect(Math.abs(data[data.length - 1] - data[0])).toBeLessThan(step(data) * 8 + 0.05);
    expect(data.every(Number.isFinite)).toBe(true);
  });

  it("brown noise is smoother than pink, which is smoother than white", () => {
    const rough = (d: Float32Array) => d.reduce((sum, v, i) => (i ? sum + Math.abs(v - d[i - 1]) : sum), 0) / d.length;
    const white = Float32Array.from({ length: 64000 }, seeded(5));
    const w = white.map((v) => (v * 2 - 1) * 0.9);
    expect(rough(noise("brown", 8000, seeded(1)))).toBeLessThan(rough(noise("pink", 8000, seeded(1))));
    expect(rough(noise("pink", 8000, seeded(1)))).toBeLessThan(rough(w));
  });

  it("the drone loops without a seam, whatever the sample rate", () => {
    for (const rate of [8000, 22050, 44100]) {
      const d = drone(rate);
      expect(Math.abs(d[d.length - 1] - d[0])).toBeLessThan(0.05);
      expect(peak(d)).toBeCloseTo(0.9, 5);
    }
  });

  it("the sea swells and ebbs: louder at the crest of a wave than in the trough, and the loop joins up", () => {
    const rate = 4000;
    const data = sea(rate, seeded(4));
    const level = (from: number, to: number) => Math.sqrt(data.slice(from * rate, to * rate).reduce((sum, v) => sum + v * v, 0) / ((to - from) * rate));
    expect(level(1, 4)).toBeGreaterThan(level(6, 9) * 1.3);   // wave 1 rises through 2.5 s and has ebbed by 7.5 s
    expect(Math.abs(data[data.length - 1] - data[0])).toBeLessThan(0.2);
  });

  it("the rain is steady hiss with drops, loops, and never goes loud", () => {
    const data = rain(8000, seeded(6), 10);
    expect(data.length).toBe(80000);
    expect(peak(data)).toBeCloseTo(0.9, 5);
    expect(Math.abs(data[data.length - 1] - data[0])).toBeLessThan(step(data) * 8 + 0.05);
    expect(data.every(Number.isFinite)).toBe(true);
  });

  it("every sound is drawn the same way twice from the same seed, and no two sounds are alike", () => {
    const ids = SOUNDS.map((s) => s.id);
    const first = ids.map((id) => render(id, 4000, seeded(8)));
    ids.forEach((id, i) => expect(render(id, 4000, seeded(8))).toEqual(first[i]));
    for (let a = 0; a < ids.length; a += 1) for (let b = a + 1; b < ids.length; b += 1) expect(first[a].slice(0, 2000)).not.toEqual(first[b].slice(0, 2000));
  });

  it("drops fall about as often as asked and never closer than 40 ms", () => {
    const times = dropTimes(0, 600, 7, seeded(2));
    expect(times.length / 600).toBeGreaterThan(5);
    expect(times.length / 600).toBeLessThan(9);
    times.forEach((t, i) => i && expect(t - times[i - 1]).toBeGreaterThanOrEqual(0.04 - 1e-9));
  });
});

describe("limits", () => {
  it("the volume stays inside the slider, whatever arrives", () => {
    expect(clampVolume(5)).toBe(VOLUME.max);
    expect(clampVolume(-1)).toBe(VOLUME.min);
    expect(clampVolume(Number.NaN)).toBe(VOLUME.start);
  });

  it("the fade is a fifth of the timer, between 15 and 40 seconds", () => {
    expect(fadeSeconds(900)).toBe(40);
    expect(fadeSeconds(60)).toBe(15);
    expect(fadeSeconds(30)).toBe(15);
    expect(TIMERS).toContain(DEFAULT_TIMER);
  });
});
