// What the report reader says about a row or a file it is unsure of. Shared by the web sheet (ReaderSheet.tsx) and the Android app's
// reader page (native/reader/entry.ts), so both say the same words.

import type { ParsedRow, RowReason } from "./labParse";

export const REASON_TEXT: Record<RowReason, (row: ParsedRow, usual: string) => string> = {
  unknown_test: () => "Bubbles does not have this test on its list yet. Check the name against your report, then tick it to save.",
  unit_missing: (_r, usual) => `No unit was found on this line.${usual ? ` Most labs print ${usual}.` : ""}`,
  unit_unknown: () => "I could not match this unit. Check it against your report.",
  unit_mismatch: (row) => `This unit does not usually go with ${row.name}. Check it against your report.`,
  out_of_bounds: () => "This number does not look like a real result in this unit, so it may have been misread. Check your report and fix the number to save it.",
  qualifier: () => "Your report prints this with a sign. It is saved as printed, as text.",
  repeated: () => "This test appears twice with different numbers. Tick the one that is right.",
};

export const NOTHING_FOUND = "I could not find any results in that file. Try a clearer photo, with the whole page in view and good light, or pick the PDF your lab sent.";
export const UNREADABLE = "I could not read that file on this phone. Try the PDF your lab sent, or a clearer photo.";
