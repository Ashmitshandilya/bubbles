// Fixed interface words that differ between day and night. Facts, health sentences, replies and safety wording never do.
// Night's dry voice is only for everyday things; anything sensitive (mood here) reads the same in both.
import type { CheckKind } from "./check-in";

export interface Words { day: string; night: string }

export const greetingWords = (hello: string, name: string | null | undefined): Words =>
  name ? { day: `${hello}, ${name}.`, night: `${name}. Let's read it.` } : { day: `${hello}.`, night: "Let's read it." };

export const savedWords = (kind: CheckKind, said: string): Words => ({
  day: `Saved ${said}.`,
  night: kind === "mood" ? `Saved ${said}.` : `Locked in: ${said}.`,
});
