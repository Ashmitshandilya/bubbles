import { describe, expect, it } from "vitest";
import { SOUND_KEY, readSound, writeSound, playScanSound } from "./scan-sound";

describe("scan sound", () => {
  it("is off until someone turns it on", () => {
    expect(readSound(null)).toBe(false);
    expect(readSound({ getItem: () => null })).toBe(false);
    expect(readSound({ getItem: () => { throw new Error("blocked"); } })).toBe(false);
    const data: Record<string, string> = {};
    expect(writeSound({ setItem: (k, v) => { data[k] = v; } }, true)).toBe(true);
    expect(readSound({ getItem: (k) => data[k] ?? null })).toBe(true);
    expect(data[SOUND_KEY]).toBe("1");
  });

  it("never loads a file while sound is off", () => {
    let made = 0;
    expect(playScanSound("tick", false, () => { made++; return { play: async () => {}, volume: 1 }; })).toBe(false);
    expect(made).toBe(0);
  });

  it("plays softly when on and survives a blocked player", () => {
    let src = "";
    const audio = { play: () => Promise.reject(new Error("autoplay blocked")), volume: 1 };
    expect(playScanSound("sweep", true, (s) => { src = s; return audio; })).toBe(true);
    expect(src).toBe("/sound/sweep.wav");
    expect(audio.volume).toBeLessThanOrEqual(0.5);
    expect(playScanSound("tick", true, () => { throw new Error("no audio"); })).toBe(false);
  });
});
