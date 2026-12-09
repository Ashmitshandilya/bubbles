"use client";

import { OrbitFrame } from "./OrbitKit";
import { DraftStudio } from "./DraftStudio";

/** Before I text them: the draft studio as a page of its own (the same studio opens as a sheet in Heart-to-heart). */
export function TextClient() {
  return (
    <OrbitFrame title="Before I text them" lede="Write the message you want to send. Bubbles shows where it may land hard, and can say it more gently. Nothing is sent.">
      <DraftStudio />
    </OrbitFrame>
  );
}
