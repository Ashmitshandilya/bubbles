// What is sent when the person saves the rows they confirmed, and how a row that is already saved is told. Pure.
// Only the confirmed fields leave the phone: test name, number, unit, the range as printed, the day, one plain note. Never the picture
// or the text of the report.

import { findRange, indexCatalog, nameKey, readNumber, type Catalog, type ParsedRow } from "./labParse";

export type SaveBody = { test_name: string; value: string; unit: string; reference_range?: string; test_date: string; notes: string };

/** The body of POST /health/labs for one confirmed row (the same fields the "Add a lab result" form sends). */
export function rowBody(row: ParsedRow, date: string, lab: string): SaveBody {
  const range = findRange(row.printedRange);
  const body: SaveBody = {
    test_name: row.name.trim().slice(0, 200),
    value: row.value.trim(),
    unit: row.unit.trim(),
    test_date: date,
    notes: `Read from a lab report${lab.trim() ? ` (${lab.trim().replace(/[^\p{L}\p{N} &'.,()\-/]/gu, "").slice(0, 60)})` : ""}`,
  };
  // the range goes in the form the Labs path stores ("13.0-17.0", "<5.7"); a range it cannot split is kept as printed (the server keeps it as a note)
  if (range) body.reference_range = range.save;
  else if (row.printedRange.trim()) body.reference_range = row.printedRange.trim().slice(0, 50);
  return body;
}

export type SavedLab = { test_name?: unknown; value?: unknown; date?: unknown };

/** True when the same test with the same number is already saved for that day (reading the same report twice must not double it). */
export function alreadySaved(row: ParsedRow, date: string, saved: readonly SavedLab[], catalog: Catalog): boolean {
  const idx = indexCatalog(catalog);
  const mine = readNumber(row.value);
  if (!mine || mine.qualifier) return false;
  const test = row.testId ? idx.byId.get(row.testId) : null;
  const sameTest = (name: unknown) => {
    const k = nameKey(String(name ?? ""));
    return test ? idx.byKey.get(k)?.id === test.id : k === nameKey(row.name);
  };
  return saved.some((s) => String(s.date ?? "").slice(0, 10) === date && sameTest(s.test_name) && Number(s.value) === Number(mine.value));
}
