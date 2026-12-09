// Reads the text of a lab report into rows a person can confirm. Pure: no DOM, no network, so every rule is testable.
//
// The text comes from a PDF's text layer or from a photo read on the phone (see pdfText.ts and ocr.ts); it never leaves the device.
// The names, units and conversions come from the server's single list (backend/lab_catalog.py, GET /labs/catalog).
//
// Rules that hold everywhere in this file:
//  - nothing here judges a result. No "normal", "high", "low": the range shown is the one printed on the person's own report.
//  - a doubtful row is asked about (status "check"), never marked ready. Ready means: a known test, a unit that belongs to it, a value
//    that fits what a real result can be, nothing odd on the line.
//  - a value that cannot be real (an HbA1c of 56) is a hard stop: it cannot be saved until the person corrects it.

export type CatalogTest = {
  id: string;
  name: string;
  group: string;
  unit: string;
  aliases: string[];
  bounds: [number, number];
  convert: Record<string, [number, number]>;
};
export type Catalog = { version: string; tests: CatalogTest[]; unit_aliases: Record<string, string> };

export type RowReason =
  | "unknown_test" //     the name is not on Bubbles' list
  | "unit_missing" //     no unit was found on the line
  | "unit_unknown" //     a unit was printed that Bubbles does not know
  | "unit_mismatch" //    a known unit that does not belong to this test
  | "out_of_bounds" //    the number cannot be a real result in this unit (hard stop)
  | "qualifier" //        printed as "<0.5": saved as text, not as a number
  | "repeated"; //        the same test appears twice with different values

const HARD_REASONS: readonly RowReason[] = ["out_of_bounds"];

export type ParsedRow = {
  id: string;
  /** Catalog id, or null for a test Bubbles does not know. */
  testId: string | null;
  /** The name Bubbles saves (the catalog name, or what was printed). */
  name: string;
  printedName: string;
  /** The number as printed ("13.2"), or with its sign ("<0.5"). */
  value: string;
  /** The unit in Bubbles' spelling when known, else as printed, else "". */
  unit: string;
  /** The range exactly as printed ("13.0 - 17.0", "< 5.7"), "" when none was found. */
  printedRange: string;
  reasons: RowReason[];
  /** For out_of_bounds: a nearby number that does fit (a missed decimal point), offered as a button, never applied. */
  suggestion: string | null;
};

export type ParsedReport = { date: string | null; lab: string | null; rows: ParsedRow[] };

// ---------------------------------------------------------------------------------------------------------------------------
// normalising
// ---------------------------------------------------------------------------------------------------------------------------

/** The key a printed unit is looked up by. Must equal backend/lab_catalog.py norm_unit (the fixture carries cases that hold them together). */
export function normUnit(text: string): string {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[μµ]/g, "u")
    .replace(/³/g, "3")
    .replace(/²/g, "2")
    .replace(/¹/g, "1")
    .replace(/×/g, "x")
    .replace(/[\^*]/g, "")
    .replace(/\s+/g, "");
}

const FILLER = new Set(["serum", "plasma", "blood", "level", "levels", "test", "estimation", "of", "the", "and"]);

/** A name as a key: lower case, letters and digits only, filler words dropped, words sorted ("glucose, fasting" = "fasting glucose"). */
export function nameKey(text: string): string {
  const words = String(text ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !FILLER.has(w));
  return words.sort().join(" ");
}

/** Every key a run of printed words can stand for: all of it, without the bracketed part, and (only when nothing but brackets is left) the bracketed part. */
function keysFor(text: string): string[] {
  const keys: string[] = [];
  const add = (candidate: string) => {
    const k = nameKey(candidate);
    if (k && !keys.includes(k)) keys.push(k);
  };
  const outside = text.replace(/[([{][^)\]}]*[)\]}]/g, " ");
  add(text);
  add(outside);
  if (nameKey(outside) === "") for (const m of text.matchAll(/[([{]([^)\]}]*)[)\]}]/g)) add(m[1]);
  return keys;
}

export type Index = { byKey: Map<string, CatalogTest>; byId: Map<string, CatalogTest>; units: Map<string, string>; catalog: Catalog };

/** Builds the look-up tables once per catalog. Two tests with the same key would be a mistake in the list: the first wins and `collisions` says which. */
export function indexCatalog(catalog: Catalog): Index & { collisions: string[] } {
  const byKey = new Map<string, CatalogTest>();
  const byId = new Map<string, CatalogTest>();
  const collisions: string[] = [];
  for (const test of catalog.tests) {
    byId.set(test.id, test);
    for (const alias of [test.name, ...test.aliases]) {
      const key = nameKey(alias);
      if (!key) continue;
      const known = byKey.get(key);
      if (known && known.id !== test.id) collisions.push(`${key}: ${known.id} / ${test.id}`);
      else byKey.set(key, test);
    }
  }
  return { byKey, byId, units: new Map(Object.entries(catalog.unit_aliases)), catalog, collisions };
}

// ---------------------------------------------------------------------------------------------------------------------------
// numbers, units and ranges
// ---------------------------------------------------------------------------------------------------------------------------

const NUMBER = /^([<>≤≥]=?)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+,\d{1,2}|\d+(?:\.\d+)?|\.\d+)([HL*↑↓]{0,2})$/;

/** Letters a reading mistake often swaps for digits, applied only to a token that is otherwise made of digits and marks. */
function fixDigits(token: string): string {
  if (!/\d/.test(token) || !/^[<>≤≥=]*[0-9OoIl|.,]+[HL*↑↓]{0,2}$/.test(token)) return token;
  return token.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1");
}

export type ReadNumber = { qualifier: string; value: string };

/** A value token as a number text ("1,200" is 1200, "13,2" with one or two digits after the comma is a decimal comma), or null. */
export function readNumber(raw: string): ReadNumber | null {
  const token = fixDigits(raw.trim());
  const m = NUMBER.exec(token);
  if (!m) return null;
  let digits = m[2];
  if (/^\d+,\d{1,2}$/.test(digits)) digits = digits.replace(",", ".");
  else digits = digits.replace(/,/g, "");
  if (digits.startsWith(".")) digits = `0${digits}`;
  return { qualifier: (m[1] ?? "").replace("=", "").replace("≤", "<").replace("≥", ">"), value: digits };
}

const RANGE_BETWEEN = /(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)/i;
const RANGE_ONE_SIDED = /(?:(<|>|≤|≥)=?|\b(?:up\s*to|upto|less\s+than|below|under|greater\s+than|more\s+than|above|over)\b)\s*(\d+(?:\.\d+)?)/i;

export type PrintedRange = { printed: string; save: string; low: number | null; high: number | null; start: number; end: number };

/** The range printed on a line: both ends, or one end. `printed` is as printed, `save` is the form the Labs path stores ("13.0-17.0", "<5.7"). */
export function findRange(text: string): PrintedRange | null {
  const between = RANGE_BETWEEN.exec(text);
  if (between) {
    const [low, high] = [Number(between[1]), Number(between[2])];
    if (low < high) return { printed: between[0].replace(/\s+/g, " ").trim(), save: `${between[1]}-${between[2]}`, low, high, start: between.index, end: between.index + between[0].length };
  }
  const one = RANGE_ONE_SIDED.exec(text);
  if (one) {
    const below = one[1] ? one[1] === "<" || one[1] === "≤" : /up|less|below|under/i.test(one[0]);
    const n = Number(one[2]);
    return { printed: one[0].replace(/\s+/g, " ").trim(), save: `${below ? "<" : ">"}${one[2]}`, low: below ? null : n, high: below ? n : null, start: one.index, end: one.index + one[0].length };
  }
  return null;
}

/** The spellings a reading mistake can turn a printed unit into: a trailing mark, "I" or "|" for "l", "mi" for "ml". */
function unitVariants(spelled: string): string[] {
  const base = spelled.replace(/^[^\p{L}\p{N}%/µμ]+|[^\p{L}\p{N}%²³]+$/gu, "");
  const fixed = base.replace(/[I|]/g, "l").replace(/mi(?=$|\/)/g, "ml").replace(/dI/g, "dl");
  return [...new Set([spelled, base, fixed])];
}

/** How a printed unit reads, longest run of words first, from the first words left on the line: "10^3/µL", "mL/min/1.73 m2", "g/dL". */
function readUnit(words: string[], units: Map<string, string>): { unit: string; used: number } | null {
  for (let from = 0; from < Math.min(3, words.length); from++) {
    for (let take = Math.min(4, words.length - from); take >= 1; take--) {
      const spelled = words.slice(from, from + take).join("");
      for (const variant of unitVariants(spelled)) {
        const known = units.get(normUnit(variant));
        if (known) return { unit: known, used: take };
      }
    }
  }
  return null;
}

const LOOKS_LIKE_UNIT = /[/%]|^(?:[a-zµμ]{1,5})$/i;

// ---------------------------------------------------------------------------------------------------------------------------
// dates and the lab's name
// ---------------------------------------------------------------------------------------------------------------------------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number, today: Date): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  if (y < 2000 || probe.getTime() > today.getTime() + 86_400_000) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Every date on a text line as YYYY-MM-DD. Day first, as Indian labs print them ("05/06/2026" is 5 June). */
export function datesIn(line: string, today: Date): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g)) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = validDate(y, Number(m[2]), Number(m[1]), today);
    if (d) out.push(d);
  }
  for (const m of line.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    const d = validDate(Number(m[1]), Number(m[2]), Number(m[3]), today);
    if (d) out.push(d);
  }
  for (const m of line.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s/.-]+([A-Za-z]{3,9})[\s,/.-]+(\d{4}|\d{2})\b/g)) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = mi >= 0 ? validDate(y, mi + 1, Number(m[1]), today) : null;
    if (d) out.push(d);
  }
  for (const m of line.matchAll(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g)) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    const d = mi >= 0 ? validDate(Number(m[3]), mi + 1, Number(m[2]), today) : null;
    if (d) out.push(d);
  }
  return out;
}

/** The date the sample was taken when the report says so, else the report date, else the first date. null when none is printed. */
export function reportDate(lines: string[], today: Date): string | null {
  const first = (re: RegExp): string | null => {
    for (const line of lines.slice(0, 80)) {
      if (!re.test(line)) continue;
      const found = datesIn(line, today);
      if (found.length) return found[0];
    }
    return null;
  };
  return first(/collect|sample|specimen|drawn|test date|tested on/i) ?? first(/report|reported|registered|received|generated|printed|date/i) ?? (lines.slice(0, 40).flatMap((l) => datesIn(l, today))[0] ?? null);
}

const LAB_WORDS = /\b(?:lab(?:s|oratory|oratories)?|path\s?labs?|diagnostics?|pathology|healthcare|health\s?care|hospital|clinic|thyrocare|srl|metropolis|redcliffe|healthians|agilus|neuberg|1mg)\b/i;

/** The lab's name when the first lines carry one, trimmed to a short plain line. */
export function labName(lines: string[]): string | null {
  for (const line of lines.slice(0, 14)) {
    const clean = line.replace(/\s+/g, " ").trim();
    if (clean.length < 4 || clean.length > 70) continue;
    if (/\d{5,}|@|www\.|http|report|patient|name\s*:|age\s*:|ref(?:erred)?\s*by|sample|collected/i.test(clean)) continue;
    if (LAB_WORDS.test(clean)) return clean.replace(/[^\p{L}\p{N} &'.,()\-/]/gu, "").trim().slice(0, 60) || null;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// the rows
// ---------------------------------------------------------------------------------------------------------------------------

const MAX_NAME_WORDS = 7;
const MAX_SKIP = 4;

function tokens(line: string): string[] {
  return line.replace(/[|¦]/g, " ").split(/\s+/).filter(Boolean);
}

/** The longest run of words starting at `from` that is a known test name. */
function nameAt(words: string[], from: number, idx: Index): { test: CatalogTest; end: number } | null {
  for (let take = Math.min(MAX_NAME_WORDS, words.length - from); take >= 1; take--) {
    const run = words.slice(from, from + take).join(" ");
    for (const key of keysFor(run)) {
      const test = idx.byKey.get(key);
      if (test) return { test, end: from + take };
    }
  }
  return null;
}

/** Converts a value to the test's usual unit, or null when the unit has no exact conversion. */
export function toUsual(test: CatalogTest, unit: string, value: number): number | null {
  if (unit === test.unit || (!unit && !test.unit)) return value;
  const pair = test.convert[unit];
  return pair ? value * pair[0] + pair[1] : null;
}

function suggest(test: CatalogTest, unit: string, value: number): string | null {
  for (const divisor of [10, 100]) {
    const v = value / divisor;
    const usual = toUsual(test, unit, v);
    if (usual !== null && usual >= test.bounds[0] && usual <= test.bounds[1]) return String(Number(v.toPrecision(6)));
  }
  return null;
}

/** Re-checks one row after the person edits it. The same rules the reader applies. */
export function checkRow(row: ParsedRow, idx: Index): ParsedRow {
  const reasons: RowReason[] = row.reasons.filter((r) => r === "repeated");
  let suggestion: string | null = null;
  const test = row.testId ? (idx.byId.get(row.testId) ?? null) : null;
  const num = readNumber(row.value);
  if (!test) reasons.push("unknown_test");
  if (!num) reasons.push("out_of_bounds");
  if (num?.qualifier) reasons.push("qualifier");
  if (test) {
    const known = row.unit ? idx.units.get(normUnit(row.unit)) : "";
    if (!row.unit && test.unit) reasons.push("unit_missing");
    else if (row.unit && !known) reasons.push("unit_unknown");
    else if (num) {
      const usual = toUsual(test, known ?? "", Number(num.value));
      if (usual === null) reasons.push("unit_mismatch");
      else if (usual < test.bounds[0] || usual > test.bounds[1]) {
        reasons.push("out_of_bounds");
        suggestion = suggest(test, known ?? "", Number(num.value));
      }
    }
  }
  const spelled = row.unit ? (idx.units.get(normUnit(row.unit)) ?? row.unit) : "";
  return { ...row, unit: spelled, reasons: [...new Set(reasons)], suggestion };
}

/** True when nothing is odd about the row: it may be ticked at once. */
export const isReady = (row: ParsedRow) => row.reasons.length === 0;
/** True when the row cannot be saved as it is. */
export const isBlocked = (row: ParsedRow) => row.reasons.some((r) => HARD_REASONS.includes(r));

type Hit = { name: string; test: CatalogTest | null; value: ReadNumber; unit: string; printedRange: string; saveRange: string; unitTokens: number };

/** One chunk of a line: a test name, then the value, flags, unit and range that follow it. */
function readChunk(words: string[], start: number, nameEnd: number, stop: number, idx: Index): Hit | null {
  // the value is the first number after the name; a few method words may sit between them ("CHOD-PAP")
  let i = nameEnd;
  let value: ReadNumber | null = null;
  let skipped = 0;
  while (i < stop && skipped <= MAX_SKIP) {
    value = readNumber(words[i]);
    if (value) break;
    skipped++;
    i++;
  }
  if (!value) return null;
  const rest = words.slice(i + 1, stop);
  // a flag glued to the number is dropped here; a flag word after it ("H", "High") is dropped with the leftovers below
  const range = findRange(rest.join(" "));
  const withoutRange = range ? rest.join(" ").slice(0, range.start) + " " + rest.join(" ").slice(range.end) : rest.join(" ");
  const left = withoutRange.split(/\s+/).filter(Boolean).filter((w) => !/^(?:H|L|HH|LL|High|Low|\*|↑|↓|\(H\)|\(L\))$/i.test(w));
  // "Haemoglobin (g/dL)  13.2": a unit in brackets after the name
  const nameWords = words.slice(start, nameEnd);
  const tail = nameWords.length > 1 ? nameWords[nameWords.length - 1] : "";
  const bracketed = /^[([{].*[)\]}]$/.test(tail) ? idx.units.get(normUnit(tail.slice(1, -1))) : undefined;
  const found = readUnit(left, idx.units) ?? (bracketed ? { unit: bracketed, used: 0 } : null);
  let unit = found?.unit ?? "";
  let unitTokens = found?.used ?? 0;
  if (!found) {
    const odd = left.find((w) => LOOKS_LIKE_UNIT.test(w) && !/^[A-Za-z]{4,}$/.test(w));
    if (odd) unit = odd.replace(/^[([{]|[)\]}]$/g, "");
    unitTokens = odd ? 1 : 0;
  }
  return { name: words.slice(start, nameEnd).join(" "), test: null, value, unit, printedRange: range?.printed ?? "", saveRange: range?.save ?? "", unitTokens };
}

/** Lines of report text to rows. */
export function parseReport(lines: string[], idx: Index, today: Date = new Date()): ParsedReport {
  const joined = joinNameOnlyLines(lines, idx);
  const rows: ParsedRow[] = [];
  const seen = new Map<string, string>();
  for (const line of joined) {
    const words = tokens(line);
    // find every place on the line where a known name starts, so two columns of results on one line both read
    const starts: { at: number; end: number; test: CatalogTest }[] = [];
    for (let i = 0; i < words.length; ) {
      const hit = nameAt(words, i, idx);
      if (hit && (i === 0 || nameKey(words.slice(i, hit.end).join(" ")).length >= 3) && nextIsReadable(words, hit.end)) {
        starts.push({ at: i, end: hit.end, test: hit.test });
        i = hit.end;
      } else i++;
    }
    starts.forEach((s, n) => {
      const stop = n + 1 < starts.length ? starts[n + 1].at : words.length;
      const chunk = readChunk(words, s.at, s.end, stop, idx);
      if (!chunk) return;
      let row: ParsedRow = {
        id: `r${rows.length + 1}`,
        testId: s.test.id,
        name: s.test.name,
        printedName: chunk.name,
        value: `${chunk.value.qualifier}${chunk.value.value}`,
        unit: chunk.unit,
        printedRange: chunk.printedRange,
        reasons: [],
        suggestion: null,
      };
      // a unit that is missing but the test has none either (pH, ratios) is fine; the catalog says
      row = checkRow(row, idx);
      const key = s.test.id;
      const before = seen.get(key);
      if (before !== undefined) {
        if (before === row.value) return;
        row = { ...row, reasons: [...new Set([...row.reasons, "repeated" as RowReason])] };
      } else seen.set(key, row.value);
      rows.push(row);
    });
    if (starts.length === 0) {
      const odd = readUnknownLine(words, idx);
      if (odd) rows.push({ ...odd, id: `r${rows.length + 1}` });
    }
  }
  return { date: reportDate(lines, today), lab: labName(lines), rows };
}

/** A name only counts when a number follows within a few words (this keeps "Haemoglobin" in a heading from reading as a result). */
function nextIsReadable(words: string[], from: number): boolean {
  for (let i = from; i < Math.min(words.length, from + MAX_SKIP + 1); i++) if (readNumber(words[i])) return true;
  return false;
}

/**
 * A line that looks like a result for a test Bubbles does not know: some words, a number, a unit it recognises and a printed range.
 * It is shown only to be ticked by hand. (Age, phone numbers and page numbers have no unit and no range, so they never get here.)
 */
function readUnknownLine(words: string[], idx: Index): ParsedRow | null {
  let at = -1;
  for (let i = 1; i < words.length; i++) {
    if (readNumber(words[i])) {
      at = i;
      break;
    }
  }
  if (at < 1) return null;
  const name = words.slice(0, at).join(" ").replace(/[:;]+$/, "").trim();
  if (!/^[A-Za-z][A-Za-z0-9 ,.()/%+\-']{2,60}$/.test(name) || /\d{4}/.test(name)) return null;
  const chunk = readChunk(words, 0, at, words.length, idx);
  if (!chunk || !chunk.printedRange || !idx.units.get(normUnit(chunk.unit))) return null;
  const row: ParsedRow = { id: "", testId: null, name, printedName: name, value: `${chunk.value.qualifier}${chunk.value.value}`, unit: idx.units.get(normUnit(chunk.unit)) ?? chunk.unit, printedRange: chunk.printedRange, reasons: ["unknown_test"], suggestion: null };
  return row;
}

/** A name alone on a line, with its result on the next line, becomes one line. */
function joinNameOnlyLines(lines: string[], idx: Index): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const words = tokens(lines[i]);
    const hit = words.length > 0 ? nameAt(words, 0, idx) : null;
    const nameOnly = hit && hit.end === words.length;
    const next = lines[i + 1] ? tokens(lines[i + 1]) : [];
    if (nameOnly && next.length > 0 && readNumber(next[0])) {
      out.push(`${lines[i]} ${lines[i + 1]}`);
      i++;
    } else out.push(lines[i]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------
// from word boxes to lines
// ---------------------------------------------------------------------------------------------------------------------------

export type Piece = { text: string; x: number; y: number; w: number; h: number };

/**
 * Pieces of text with their place on the page (a PDF's text items or an OCR's words) to lines: pieces on the same row, left to right,
 * with two spaces where there is a wide gap (a new column). Rows are told apart by height, so a photo that is slightly tilted still reads.
 */
export function layoutLines(pieces: Piece[]): string[] {
  const clean = pieces.filter((p) => p.text.trim() !== "");
  if (clean.length === 0) return [];
  const heights = clean.map((p) => p.h).filter((h) => h > 0).sort((a, b) => a - b);
  const typical = heights.length ? heights[Math.floor(heights.length / 2)] : 10;
  const sorted = [...clean].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const rows: Piece[][] = [];
  for (const p of sorted) {
    const mid = p.y + p.h / 2;
    const row = rows[rows.length - 1];
    if (row) {
      const rowMid = row.reduce((s, q) => s + q.y + q.h / 2, 0) / row.length;
      if (Math.abs(mid - rowMid) <= typical * 0.6) {
        row.push(p);
        continue;
      }
    }
    rows.push([p]);
  }
  return rows.map((row) => {
    const ordered = row.sort((a, b) => a.x - b.x);
    let line = "";
    let right = Number.NEGATIVE_INFINITY;
    for (const p of ordered) {
      const gap = p.x - right;
      line += line === "" ? "" : gap > typical * 1.6 ? "  " : gap > -typical * 0.2 ? " " : "";
      line += p.text.trim();
      right = Math.max(right, p.x + p.w);
    }
    return line;
  });
}
