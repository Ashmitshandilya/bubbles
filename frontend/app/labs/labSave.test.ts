import { describe, expect, it } from "vitest";
import fixture from "./catalog.fixture.json";
import { indexCatalog, parseReport, type Catalog } from "./labParse";
import { alreadySaved, rowBody } from "./labSave";

const catalog = fixture as unknown as Catalog;
const idx = indexCatalog(catalog);
const rows = (text: string) => parseReport(text.split("\n"), idx, new Date("2026-12-08")).rows;

describe("what is saved", () => {
  it("sends only the confirmed fields, with the range in the form the Labs path stores", () => {
    const [row] = rows("Haemoglobin 13.2 gm/dl 13.0 - 17.0");
    expect(rowBody(row, "2026-11-12", "Sunrise Diagnostics")).toEqual({
      test_name: "Haemoglobin",
      value: "13.2",
      unit: "g/dL",
      reference_range: "13.0-17.0",
      test_date: "2026-11-12",
      notes: "Read from a lab report (Sunrise Diagnostics)",
    });
  });
  it("keeps a one-sided range and leaves the range out when none was printed", () => {
    expect(rowBody(rows("HbA1c 5.4 % < 5.7")[0], "2026-11-12", "").reference_range).toBe("<5.7");
    expect(rowBody(rows("Haemoglobin 13.2 g/dL")[0], "2026-11-12", "")).not.toHaveProperty("reference_range");
    expect(rowBody(rows("Haemoglobin 13.2 g/dL")[0], "2026-11-12", "").notes).toBe("Read from a lab report");
  });
  it("sends nothing else: no text of the report, no picture, no page position", () => {
    const body = rowBody(rows("Haemoglobin 13.2 g/dL 13 - 17")[0], "2026-11-12", "A Lab");
    expect(Object.keys(body).sort()).toEqual(["notes", "reference_range", "test_date", "test_name", "unit", "value"]);
  });
});

describe("reading the same report twice", () => {
  const [row] = rows("Haemoglobin 13.2 g/dL 13 - 17");
  it("tells a result that is already saved, under any printed name", () => {
    expect(alreadySaved(row, "2026-11-12", [{ test_name: "Hb", value: 13.2, date: "2026-11-12" }], catalog)).toBe(true);
  });
  it("does not mistake another day, another number or another test", () => {
    expect(alreadySaved(row, "2026-11-12", [{ test_name: "Hb", value: 13.2, date: "2026-10-01" }], catalog)).toBe(false);
    expect(alreadySaved(row, "2026-11-12", [{ test_name: "Hb", value: 12.9, date: "2026-11-12" }], catalog)).toBe(false);
    expect(alreadySaved(row, "2026-11-12", [{ test_name: "Ferritin", value: 13.2, date: "2026-11-12" }], catalog)).toBe(false);
  });
});
