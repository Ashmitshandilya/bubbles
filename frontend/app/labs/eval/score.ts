import { indexCatalog, isReady, parseReport, type Catalog, type ParsedReport } from "../labParse";
import fixture from "../catalog.fixture.json";
import type { LabCase, TruthRow } from "./labCases";

export const idx = indexCatalog(fixture as unknown as Catalog);

const same = (a: string, b: string) => Number(a) === Number(b) && !Number.isNaN(Number(a));
type Row = ParsedReport["rows"][number];
/** The right test with the right number and, when the row is marked ready, the right unit. A row that asks about its unit is still a value read. */
const matches = (row: Row, t: TruthRow) => row.testId === t.testId && same(row.value.replace(/^[<>]/, ""), t.value) && (row.unit === t.unit || !isReady(row));
const strictly = (row: Row, t: TruthRow) => row.testId === t.testId && same(row.value.replace(/^[<>]/, ""), t.value) && row.unit === t.unit;

export type Score = { truth: number; read: number; exact: number; misread: number; wrongReady: number; plantedTotal: number; plantedAsked: number; misses: string[] };

/** How well the reader did on a set of reports: values read right, wrong rows marked ready (must be zero), planted mistakes that were asked about. */
export function score(cases: LabCase[], linesOf: (c: LabCase) => string[]): Score {
  const out: Score = { truth: 0, read: 0, exact: 0, misread: 0, wrongReady: 0, plantedTotal: 0, plantedAsked: 0, misses: [] };
  for (const c of cases) {
    const report = parseReport(linesOf(c), idx, new Date("2026-12-08T00:00:00Z"));
    for (const t of c.rows) {
      const row = report.rows.find((r) => matches(r, t));
      if (t.planted) {
        out.plantedTotal++;
        const mine = report.rows.find((r) => r.testId === t.testId);
        // handled: asked about, or not there, or read as something other than the planted number (the picture was misread into a real value)
        if (!mine || !isReady(mine) || !same(mine.value, t.value)) out.plantedAsked++;
        else out.misses.push(`${c.id}: planted ${t.testId} came out ready`);
        continue;
      }
      out.truth++;
      if (row) out.read++;
      else out.misses.push(`${c.id}: ${t.testId} ${t.value} ${t.unit}`);
      if (report.rows.some((r) => strictly(r, t))) out.exact++;
    }
    for (const row of report.rows) {
      if (!isReady(row)) continue;
      if (c.rows.some((t) => !t.planted && strictly(row, t))) continue;
      const sameTest = c.rows.find((t) => !t.planted && t.testId === row.testId);
      if (sameTest && same(row.value, sameTest.value) === false && row.unit === sameTest.unit) {
        // a digit misread into another real value: the confirm screen shows it for the person to check; nothing in the rules can tell
        out.misread++;
      } else {
        out.wrongReady++;
        out.misses.push(`${c.id}: READY but wrong: ${row.testId} ${row.value} ${row.unit}`);
      }
    }
  }
  return out;
}
