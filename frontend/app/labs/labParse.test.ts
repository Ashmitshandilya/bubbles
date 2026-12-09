import { describe, expect, it } from "vitest";
import fixture from "./catalog.fixture.json";
import { checkRow, datesIn, findRange, indexCatalog, isBlocked, isReady, labName, layoutLines, normUnit, parseReport, readNumber, reportDate, type Catalog } from "./labParse";

const catalog = fixture as unknown as Catalog;
const idx = indexCatalog(catalog);
const today = new Date("2026-12-08T00:00:00Z");
const read = (text: string) => parseReport(text.split("\n"), idx, today);
const one = (text: string) => read(text).rows[0];

describe("the catalog the reader is built on", () => {
  it("has no two tests that share a name", () => {
    expect(idx.collisions).toEqual([]);
  });
  it("spells units the same way the server does", () => {
    for (const [raw, key] of (fixture as unknown as { unit_cases: [string, string][] }).unit_cases) expect(normUnit(raw)).toBe(key);
  });
});

describe("numbers and ranges", () => {
  it("reads thousands, decimal commas and look-alike letters", () => {
    expect(readNumber("7,800")?.value).toBe("7800");
    expect(readNumber("13,2")?.value).toBe("13.2");
    expect(readNumber("l3.2")?.value).toBe("13.2");
    expect(readNumber("O.9")?.value).toBe("0.9");
    expect(readNumber("13.2H")?.value).toBe("13.2");
    expect(readNumber("<0.5")).toEqual({ qualifier: "<", value: "0.5" });
    expect(readNumber("Hb")).toBeNull();
    expect(readNumber("g/dL")).toBeNull();
  });
  it("keeps a printed range as printed and says how it is saved", () => {
    expect(findRange("13.0 - 17.0")).toMatchObject({ printed: "13.0 - 17.0", save: "13.0-17.0", low: 13, high: 17 });
    expect(findRange("0.4 to 4.0")).toMatchObject({ save: "0.4-4.0" });
    expect(findRange("< 5.7")).toMatchObject({ printed: "< 5.7", save: "<5.7", high: 5.7, low: null });
    expect(findRange("Up to 200")).toMatchObject({ save: "<200" });
    expect(findRange("> 40")).toMatchObject({ save: ">40" });
    expect(findRange("17 - 13")).toBeNull();
    expect(findRange("g/dL")).toBeNull();
  });
});

describe("dates and the lab name", () => {
  it("reads day-first dates", () => {
    expect(datesIn("Collected on 05/06/2026 08:15", today)).toEqual(["2026-06-05"]);
    expect(datesIn("Reported: 14-Nov-2026", today)).toEqual(["2026-11-14"]);
    expect(datesIn("12 November 2026", today)).toEqual(["2026-11-12"]);
    expect(datesIn("Nov 3, 2026", today)).toEqual(["2026-11-03"]);
    expect(datesIn("31/02/2026", today)).toEqual([]);
    expect(datesIn("12/12/2027", today)).toEqual([]);
  });
  it("prefers the day the sample was taken", () => {
    expect(reportDate(["Reported on 14/11/2026", "Sample collected 12/11/2026"], today)).toBe("2026-11-12");
    expect(reportDate(["nothing here"], today)).toBeNull();
  });
  it("finds a lab name in the first lines only", () => {
    expect(labName(["Sunrise Diagnostics Pvt Ltd", "Patient Name: A B"])).toBe("Sunrise Diagnostics Pvt Ltd");
    expect(labName(["Patient name: Mehta Labs", "Age: 30"])).toBeNull();
  });
});

describe("reading rows", () => {
  it("reads a table row and marks it ready", () => {
    const row = one("Haemoglobin (Hb)   13.2   g/dL   13.0 - 17.0");
    expect(row).toMatchObject({ testId: "hb", name: "Haemoglobin", value: "13.2", unit: "g/dL", printedRange: "13.0 - 17.0", reasons: [] });
    expect(isReady(row)).toBe(true);
  });
  it("reads names in any word order, with serum and brackets", () => {
    expect(one("Glucose - Fasting (Plasma)  92  mg/dL  70 - 99")).toMatchObject({ testId: "fbs", value: "92", unit: "mg/dL" });
    expect(one("Cholesterol, Total  186  mg/dL  < 200")).toMatchObject({ testId: "chol", printedRange: "< 200" });
    expect(one("Serum Creatinine 0.9 mg/dL 0.7 - 1.3")).toMatchObject({ testId: "creat" });
    expect(one("TSH - Ultrasensitive  2.45  µIU/mL  0.35 - 5.5")).toMatchObject({ testId: "tsh", unit: "µIU/mL" });
    expect(one("Vitamin B12  452  pg/mL  211 - 911")).toMatchObject({ testId: "b12", value: "452" });
  });
  it("understands the unit spellings Indian labs print", () => {
    expect(one("Haemoglobin 13.2 gm/dl 13 - 17").unit).toBe("g/dL");
    expect(one("Haemoglobin 13.2 gm% 13 - 17").unit).toBe("g/dL");
    expect(one("Total Leucocyte Count 7,800 /cumm 4000 - 11000")).toMatchObject({ unit: "/µL", value: "7800", reasons: [] });
    expect(one("Platelet Count 2.5 lakhs/cumm 1.5 - 4.5")).toMatchObject({ unit: "lakhs/cumm", reasons: [] });
    expect(one("TLC 7.8 thou/mm3 4.0 - 11.0")).toMatchObject({ unit: "thou/µL", reasons: [] });
  });
  it("reads the unit when it comes after the range, or in brackets", () => {
    expect(one("Haemoglobin 13.2 13.0 - 17.0 g/dL")).toMatchObject({ unit: "g/dL", printedRange: "13.0 - 17.0" });
    expect(one("Haemoglobin 13.2 (g/dL) 13.0 - 17.0")).toMatchObject({ unit: "g/dL" });
  });
  it("ignores a flag word the lab printed; it never reaches the person", () => {
    const row = one("Haemoglobin 11.2 L g/dL 13.0 - 17.0");
    expect(row).toMatchObject({ value: "11.2", unit: "g/dL", reasons: [] });
    expect(JSON.stringify(row)).not.toMatch(/\bhigh\b|\blow\b|abnormal/i);
  });
  it("joins a name on one line with its result on the next", () => {
    expect(read("Haemoglobin\n13.2 g/dL 13.0 - 17.0").rows).toHaveLength(1);
  });
  it("reads two results on one line (a two-column page)", () => {
    const rows = read("Haemoglobin 13.2 g/dL 13.0 - 17.0   MCV 88 fL 80 - 100").rows;
    expect(rows.map((r) => r.testId)).toEqual(["hb", "mcv"]);
  });
  it("skips words that are not results", () => {
    const rows = read("Patient Name: Test Person\nAge: 34 Years   Sex: Male\nPage 1 of 3\nPhone 9876543210\nHaemoglobin 13.2 g/dL 13 - 17").rows;
    expect(rows.map((r) => r.testId)).toEqual(["hb"]);
  });
  it("offers a test it does not know only as a row to tick by hand", () => {
    const row = one("Procalcitonin  0.05  ng/mL  0 - 0.5");
    expect(row).toMatchObject({ testId: null, name: "Procalcitonin" });
    expect(row.reasons).toContain("unknown_test");
    expect(isReady(row)).toBe(false);
  });
  it("keeps one row for a test printed twice with the same value and flags two different values", () => {
    expect(read("Haemoglobin 13.2 g/dL 13 - 17\nHaemoglobin 13.2 g/dL 13 - 17").rows).toHaveLength(1);
    const rows = read("Haemoglobin 13.2 g/dL 13 - 17\nHaemoglobin 12.9 g/dL 13 - 17").rows;
    expect(rows).toHaveLength(2);
    expect(rows[1].reasons).toContain("repeated");
  });
});

describe("a doubtful row is asked about, never marked ready", () => {
  it("stops an HbA1c of 56 and offers 5.6 as a button", () => {
    const row = one("HbA1c  56  %  4.0 - 5.6");
    expect(row.reasons).toContain("out_of_bounds");
    expect(isBlocked(row)).toBe(true);
    expect(row.suggestion).toBe("5.6");
  });
  it("converts before it checks the bounds (glucose in mmol/L is fine, a mg/dL number labelled mmol/L is not)", () => {
    expect(one("Glucose Fasting 5.2 mmol/L 3.9 - 5.6").reasons).toEqual([]);
    expect(one("Glucose Fasting 92 mmol/L 70 - 99").reasons).toContain("out_of_bounds");
  });
  it("asks when the unit does not belong to the test or is missing or unknown", () => {
    expect(one("HbA1c 5.6 mg/dL 4.0 - 5.6").reasons).toContain("unit_mismatch");
    expect(one("Haemoglobin 13.2").reasons).toContain("unit_missing");
    expect(one("Haemoglobin 13.2 zz/qq 13 - 17").reasons).toContain("unit_unknown");
  });
  it("saves a qualified result as text and asks", () => {
    const row = one("Ferritin <5 ng/mL 15 - 150");
    expect(row.value).toBe("<5");
    expect(row.reasons).toContain("qualifier");
  });
  it("needs no unit for tests that have none", () => {
    expect(one("Specific Gravity 1.020 1.005 - 1.030").reasons).toEqual([]);
  });
  it("re-checks after an edit", () => {
    const bad = one("HbA1c  56  %  4.0 - 5.6");
    expect(checkRow({ ...bad, value: "5.6" }, idx).reasons).toEqual([]);
    expect(checkRow({ ...bad, value: "abc" }, idx).reasons).toContain("out_of_bounds");
  });
});

describe("pieces of a page to lines", () => {
  it("puts pieces on one row together, in order, with a wide gap for a new column", () => {
    const lines = layoutLines([
      { text: "13.2", x: 200, y: 100, w: 30, h: 10 },
      { text: "Haemoglobin", x: 10, y: 101, w: 90, h: 10 },
      { text: "g/dL", x: 300, y: 99, w: 25, h: 10 },
      { text: "Platelets", x: 10, y: 130, w: 60, h: 10 },
      { text: "250", x: 200, y: 130, w: 25, h: 10 },
    ]);
    expect(lines).toEqual(["Haemoglobin  13.2  g/dL", "Platelets  250"]);
  });
  it("keeps a slightly tilted row together", () => {
    const lines = layoutLines([
      { text: "Hb", x: 10, y: 100, w: 14, h: 12 },
      { text: "13.2", x: 120, y: 104, w: 28, h: 12 },
      { text: "g/dL", x: 200, y: 108, w: 28, h: 12 },
    ]);
    expect(lines).toHaveLength(1);
  });
});
