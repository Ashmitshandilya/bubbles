// Optional sound (plan 3.6): off by default, a speaker toggle in Settings and the landing header, loaded only after the person turns it on.
// Two placeholder files for now (public/sound). Never played in Talk, safety or health detail screens: only the scan kit calls it.

export const SOUND_KEY = "bubbles.sound";

const SOUNDS = { tick: "/sound/tick.wav", sweep: "/sound/sweep.wav" } as const;
export type SoundName = keyof typeof SOUNDS;

type Read = Pick<Storage, "getItem">;
type Write = Pick<Storage, "setItem">;

/** Default OFF: only an explicit "1" turns it on. */
export function readSound(store: Read | null | undefined): boolean {
  try {
    return store?.getItem(SOUND_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSound(store: Write | null | undefined, on: boolean): boolean {
  try {
    if (!store) return false;
    store.setItem(SOUND_KEY, on ? "1" : "0");
    return true;
  } catch {
    return false;
  }
}

/** Plays one sound if sound is on. The file is fetched only now, never before the person has opted in. Failures are silent. */
export function playScanSound(name: SoundName, enabled: boolean, make: (src: string) => Pick<HTMLAudioElement, "play" | "volume"> = (src) => new Audio(src)): boolean {
  if (!enabled) return false;
  try {
    const audio = make(SOUNDS[name]);
    audio.volume = 0.5;
    void Promise.resolve(audio.play()).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
