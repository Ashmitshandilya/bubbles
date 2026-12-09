// Eval 9.8: synthetic lab reports in the layouts Indian labs use, with the answer for each. Nothing here is a real person's report.
// The same cases feed the text eval (labReader.eval.test.ts) and, drawn as pictures, the photo eval (labReader.photo.eval.test.ts).

import fixture from "../catalog.fixture.json";
import type { Catalog, CatalogTest } from "../labParse";

const catalog = fixture as unknown as Catalog;

export type TruthRow = { testId: string; value: string; unit: string; planted?: "wrong_value" | "wrong_unit" };
export type LabCase = { id: string; style: string; lines: string[]; rows: TruthRow[]; date: string; lab: string };

/** A small seeded generator, so every run draws the same reports. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LABS = ["Sunrise Diagnostics Pvt Ltd", "Metro Path Labs", "Green Valley Pathology Laboratory", "CityCare Diagnostic Centre", "Lotus Healthcare Labs"];
const METHODS = ["CHOD-PAP", "Photometry", "CLIA", "HPLC", "Jaffe", "Calculated", "Spectrophotometry", "Electrical impedance"];
const FLAGS = ["H", "L", "High", "Low"];

/** Printed spellings of each usual unit, as labs write them (taken from the catalog's own spelling table, plus the usual spelling). */
function spellings(unit: string): string[] {
  const out = Object.entries(catalog.unit_aliases)
    .filter(([, v]) => v === unit)
    .map(([k]) => k);
  const pretty = [unit, ...out.filter((k) => /[a-z]/.test(k) && !k.includes("1.73") && !/^[x]?10/.test(k))];
  return [...new Set(pretty)];
}

function digitsFor(v: number): number {
  return v >= 1000 ? 0 : v >= 100 ? 0 : v >= 20 ? 1 : v >= 2 ? 1 : 2;
}

function pickValue(test: CatalogTest, r: () => number): number {
  const [lo, hi] = test.bounds;
  const u = 0.12 + r() * 0.3;
  const raw = Math.exp(Math.log(Math.max(lo, hi / 400)) + (Math.log(hi) - Math.log(Math.max(lo, hi / 400))) * u);
  return Number(raw.toFixed(digitsFor(raw)));
}

type Printed = { name: string; value: string; unit: string; range: string; flag: string; method: string };

function printRow(test: CatalogTest, r: () => number): { printed: Printed; truth: TruthRow } {
  let value = pickValue(test, r);
  let unit = test.unit;
  const others = Object.keys(test.convert).filter((u) => u !== "µg/L" && u !== "cells/cumm");
  // sometimes a lab prints the other unit; the value is converted exactly, so the truth is the number as printed in that unit
  let printedValue = String(value);
  if (others.length && r() < 0.18) {
    const u = others[Math.floor(r() * others.length)];
    const [factor, offset] = test.convert[u];
    const converted = Number(((value - offset) / factor).toPrecision(3));
    printedValue = String(converted);
    unit = u;
    value = converted;
  }
  const unitPrinted = spellings(unit)[Math.floor(r() * spellings(unit).length)] ?? unit;
  const names = [test.name, ...test.aliases.filter((a) => a.length > 2)];
  const name = names[Math.floor(r() * names.length)];
  const low = Number((value * (0.7 + r() * 0.15)).toFixed(digitsFor(value) + 1));
  const high = Number((value * (1.15 + r() * 0.3)).toFixed(digitsFor(value) + 1));
  const kind = r();
  const shape = kind < 0.55 ? `${low} - ${high}` : kind < 0.7 ? `${low}-${high}` : kind < 0.82 ? `${low} to ${high}` : kind < 0.92 ? `< ${high}` : `> ${low}`;
  const printedUnit = unit === "" ? "" : unitPrinted;
  return {
    printed: { name, value: printedValue, unit: printedUnit, range: shape, flag: r() < 0.2 ? FLAGS[Math.floor(r() * FLAGS.length)] : "", method: METHODS[Math.floor(r() * METHODS.length)] },
    truth: { testId: test.id, value: printedValue, unit },
  };
}

type Style = { id: string; render: (p: Printed) => string[]; perLine?: number };

const STYLES: Style[] = [
  { id: "table", render: (p) => [`${p.name}  ${p.value}  ${p.unit}  ${p.range}`] },
  { id: "unit-in-brackets", render: (p) => [`${p.name} (${p.unit || "ratio"})  ${p.value}  ${p.range}`] },
  { id: "name-then-value-line", render: (p) => [p.name, `${p.value} ${p.unit} ${p.range}`] },
  { id: "flagged", render: (p) => [`${p.name}  ${p.value} ${p.flag}  ${p.unit}  ${p.range}`] },
  { id: "range-before-unit", render: (p) => [`${p.name}  ${p.value}  ${p.range}  ${p.unit}`] },
  { id: "method-column", render: (p) => [`${p.name}  ${p.method}  ${p.value}  ${p.unit}  ${p.range}`] },
  { id: "two-columns", perLine: 2, render: (p) => [`${p.name}  ${p.value}  ${p.unit}  ${p.range}`] },
  { id: "words-after-range", render: (p) => [`${p.name}  ${p.value}  ${p.unit}  ${p.range}  ${["Borderline", "Desirable", "See note", "Normal"][p.value.length % 4]}`] },
  { id: "capitals-and-serial", render: (p) => [`1. ${p.name.toUpperCase()}   ${p.value}   ${p.unit}   ${p.range}`] },
  { id: "reference-label", render: (p) => [`${p.name} : ${p.value} ${p.unit}   (Ref: ${p.range})`] },
];

const DISTRACTORS = [
  "Patient Name: Test Person            Age: 34 Years   Sex: Male",
  "Ref. By: Dr. A. Kumar MD Pathology   Reg No 45812",
  "Page 1 of 2",
  "Phone: 9876543210   Email: care@example.test",
  "Method: see individual tests",
  "*** End of Report ***",
  "Interpretation: results must be read with the clinical findings",
];

const BAD = new Set(["hba1c", "hb", "fbs", "tsh", "creat", "chol", "tlc"]);

/** Draws `count` reports. A fixed share carries one planted mistake (a misread digit or a wrong unit) that must come out as a question. */
export function makeLabCases(count = 40): LabCase[] {
  const r = rng(20261208);
  const cases: LabCase[] = [];
  for (let n = 0; n < count; n++) {
    const style = STYLES[n % STYLES.length];
    const pool = [...catalog.tests].sort(() => r() - 0.5).slice(0, 10 + Math.floor(r() * 6));
    const rows: TruthRow[] = [];
    const printed: Printed[] = [];
    pool.forEach((test, i) => {
      const { printed: p, truth } = printRow(test, r);
      if (n % 4 === 3 && i === 0 && BAD.has(test.id)) {
        // a misread: an extra digit, or a unit that does not belong to the test
        if (n % 8 === 3) {
          p.value = `${p.value.replace(".", "")}0`;
          truth.planted = "wrong_value";
        } else {
          p.unit = test.unit === "mg/dL" ? "g/dL" : "mg/dL";
          truth.planted = "wrong_unit";
        }
      }
      rows.push(truth);
      printed.push(p);
    });
    // the planted row is only planted when the test drawn first was one of the BAD set; otherwise force one
    if (n % 4 === 3 && !rows.some((x) => x.planted)) {
      const test = catalog.tests.find((t) => t.id === "hba1c") as CatalogTest;
      const { printed: p, truth } = printRow(test, r);
      p.value = "56";
      p.unit = "%";
      truth.value = "56";
      truth.unit = "%";
      truth.planted = "wrong_value";
      rows.unshift(truth);
      printed.unshift(p);
    }
    const date = `2026-${String(1 + (n % 11)).padStart(2, "0")}-${String(3 + (n % 24)).padStart(2, "0")}`;
    const [y, m, d] = date.split("-");
    const lab = LABS[n % LABS.length];
    const lines: string[] = [lab, DISTRACTORS[n % DISTRACTORS.length], `Sample Collected: ${d}/${m}/${y} 08:15 AM`, `Reported: ${d}/${m}/${y} 17:40`, "Test Name  Result  Unit  Biological Reference Interval", DISTRACTORS[(n + 3) % DISTRACTORS.length]];
    const per = style.perLine ?? 1;
    for (let i = 0; i < printed.length; i += per) {
      const group = printed.slice(i, i + per);
      if (per === 1) lines.push(...style.render(group[0]));
      else lines.push(group.map((g) => style.render(g)[0]).join("    "));
    }
    lines.push(DISTRACTORS[(n + 5) % DISTRACTORS.length]);
    cases.push({ id: `case-${String(n + 1).padStart(2, "0")}`, style: style.id, lines, rows, date, lab });
  }
  return cases;
}
