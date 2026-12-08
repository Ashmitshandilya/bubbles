import { describe, expect, it } from "vitest";
import { buildEditBody, editableFields } from "./entry-edit";
import { editBodyToStored, toShownUnit, toStoredUnit } from "./unit-switch";

describe("unit switch", () => {
  it("leaves pounds unchanged", () => {
    expect(toShownUnit(143.3, "lbs")).toBe(143.3);
    expect(toStoredUnit(143.3, "lbs")).toBe(143.3);
  });

  it("shows stored pounds in kilograms to one decimal", () => {
    expect(toShownUnit(143.3, "kg")).toBe(65);
    expect(toShownUnit(150, "kg")).toBe(68);
  });

  it("turns typed kilograms back into pounds for the API", () => {
    expect(toStoredUnit(65, "kg")).toBe(143.3);
    expect(toStoredUnit(toShownUnit(176.4, "kg"), "kg")).toBeCloseTo(176.4, 0);
  });
});

describe("editing a weight", () => {
  const stored = { id: "w1", date: "2026-10-05T10:00:00Z", weight: 154.3, notes: "after run" };
  // What the History row hands to the edit form: the stored pounds, shown in the chosen unit.
  const edit = (unit: "lbs" | "kg", typed: string) => {
    const shown = { ...stored, weight: toShownUnit(stored.weight, unit) };
    const body = buildEditBody(editableFields(shown), { weight: typed }, stored.date);
    return editBodyToStored(body!, ["weight"], unit);
  };

  it("saves what was typed in kg as pounds (62.1 kg is 136.9 lbs, not 28.2 kg)", () => {
    const saved = edit("kg", "62.1");
    expect(saved.weight).toBe(136.9);
    expect(toShownUnit(saved.weight as number, "kg")).toBe(62.1);
  });

  it("saves what was typed in lbs unchanged", () => {
    expect(edit("lbs", "150").weight).toBe(150);
  });

  it("leaves the date and the other fields alone", () => {
    expect(edit("kg", "62.1")).toMatchObject({ date: stored.date, notes: "after run" });
  });

  it("converts only the switched fields", () => {
    expect(editBodyToStored({ weight: 62.1, height: 170 }, ["weight"], "kg")).toEqual({ weight: 136.9, height: 170 });
  });
});
