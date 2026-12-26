// Bubbles after dark: the night look's own Bubbles, the same approved drawing in other colours.
import { BubblesFigure } from "../../day/BubblesFigure";
import "../../dusk.css";

export function AfterDark({ uid }: { uid: string }) {
  return <BubblesFigure uid={uid} dusk pose="idle" />;
}
