// The Android app's report reader: the website's own reading code (frontend/app/labs) in a page with no screen of its own, inside an
// offline WebView. The app draws the list; this page reads the file, checks each row and builds what is saved. Built by
// native/scripts/reader-assets.mjs. Nothing here can reach the network.

import "./polyfills";
import { checkRow, indexCatalog, isBlocked, isReady, parseReport, readNumber, type Catalog, type Index, type ParsedRow } from "../../frontend/app/labs/labParse";
import { alreadySaved, rowBody, type SavedLab } from "../../frontend/app/labs/labSave";
import { NOTHING_FOUND, REASON_TEXT, UNREADABLE } from "../../frontend/app/labs/labWords";
import { readPictures } from "../../frontend/app/labs/ocr";
import { readPdf } from "../../frontend/app/labs/pdfText";

/** What the app listens with (ReportReader.kt). */
type App = { ready(): void; progress(text: string, fraction: number): void; done(state: string): void; problem(message: string): void };

let catalog: Catalog;
let idx: Index;
let saved: SavedLab[] = [];
let rows: ParsedRow[] = [];
let date = "";
let dateFound = true;
let lab = "";

const app = () => (window as unknown as { Reader: App }).Reader;
const today = () => new Date().toISOString().slice(0, 10);

/** Everything the app draws, with the words for each doubt already filled in. */
function state(): string {
  const already = new Set(rows.filter((r) => alreadySaved(r, date, saved, catalog)).map((r) => r.id));
  return JSON.stringify({
    date,
    dateFound,
    lab,
    rows: rows.map((row) => {
      const usual = row.testId ? (idx.byId.get(row.testId)?.unit ?? "") : "";
      return {
        id: row.id,
        known: row.testId !== null,
        name: row.name,
        value: row.value,
        unit: row.unit,
        printedRange: row.printedRange,
        ready: isReady(row),
        blocked: isBlocked(row),
        saved: already.has(row.id),
        usual,
        useUsual: row.reasons.includes("unit_missing") && usual !== "",
        suggestion: row.suggestion && readNumber(row.value) ? row.suggestion : null,
        questions: row.reasons.map((reason) => REASON_TEXT[reason](row, usual)),
      };
    }),
  });
}

const reader = {
  /** Reads the file the app put at /input/report. `labsCatalog` is GET /labs/catalog, `savedLabs` the entries of GET /health/labs. */
  async read(isPdf: boolean, labsCatalog: Catalog, savedLabs: SavedLab[]) {
    try {
      catalog = labsCatalog;
      idx = indexCatalog(catalog);
      saved = savedLabs;
      const response = await fetch("/input/report", { cache: "no-store" });
      if (!response.ok) throw new Error("no file");
      const file = await response.blob();
      let lines: string[];
      if (isPdf) {
        app().progress("Reading the PDF", 0.1);
        const pdf = await readPdf(file, (done, total) => app().progress(`Reading page ${done} of ${total}`, done / total));
        lines = pdf.kind === "text" ? pdf.lines : await readPictures(pdf.pages, (text, progress) => app().progress(text, progress));
      } else {
        lines = await readPictures([file], (text, progress) => app().progress(text, progress));
      }
      const report = parseReport(lines, idx);
      if (report.rows.length === 0) return app().problem(NOTHING_FOUND);
      rows = report.rows;
      date = report.date ?? today();
      dateFound = report.date !== null;
      lab = report.lab ?? "";
      app().done(state());
    } catch (error) {
      console.error(String(error));
      app().problem(UNREADABLE);
    }
  },
  /** The person changed a name, number or unit: the same checks run again. */
  edit(id: string, field: "name" | "value" | "unit", value: string): string {
    rows = rows.map((r) => (r.id === id ? checkRow({ ...r, [field]: value }, idx) : r));
    return state();
  },
  remove(id: string): string {
    rows = rows.filter((r) => r.id !== id);
    return state();
  },
  setDate(value: string): string {
    date = value;
    return state();
  },
  /** The bodies of POST /health/labs for the ticked rows that may be saved, in order. */
  bodies(ids: string[], labName: string) {
    const already = new Set(rows.filter((r) => alreadySaved(r, date, saved, catalog)).map((r) => r.id));
    return rows
      .filter((r) => ids.includes(r.id) && !isBlocked(r) && !already.has(r.id))
      .map((r) => ({ id: r.id, body: { date: new Date().toISOString(), ...rowBody(r, date, labName) } }));
  },
};

(window as unknown as { bubblesReader: typeof reader }).bubblesReader = reader;
app().ready();
