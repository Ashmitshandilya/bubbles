import type { Words } from "../app/lib/voice";

/** Both wordings are in the page and the stylesheet shows one, so the day and night switch changes them at once. */
export function Spoken({ words }: { words: Words }) {
  if (words.day === words.night) return words.day;
  return (
    <>
      <span className="day-words">{words.day}</span>
      <span className="night-words">{words.night}</span>
    </>
  );
}
