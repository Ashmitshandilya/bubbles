import { describe, expect, it } from "vitest";
import { alreadyAdded, describeFast, suggestionAsItem, typeLabel, weekdayIndex, type FastItem, type Suggestion } from "./fasting";

const karva: Suggestion = {
  id: "karva-chauth-2027", name: "Karva Chauth", kind: "day", start: "2027-10-18", end: "2027-10-18",
  type: "no_water_till_moonrise", expected: false, sources: ["https://a.example", "https://b.example"],
};

describe("fasting labels", () => {
  it("names each fast type in plain words", () => {
    expect(typeLabel("no_food")).toBe("No food");
    expect(typeLabel("fruit_only")).toBe("Fruit only");
    expect(typeLabel("no_water_till_moonrise")).toBe("No water until moonrise");
    expect(typeLabel(null)).toBe("");
  });

  it("counts weekdays from Monday as 0, the same as the server", () => {
    expect(weekdayIndex("2027-10-18")).toBe(0); // Monday
    expect(weekdayIndex("2027-10-24")).toBe(6); // Sunday
  });

  it("describes a one-day, range and weekly fast", () => {
    const day: FastItem = { kind: "day", type: "no_food", start: "2027-10-18" };
    const range: FastItem = { kind: "range", type: "fruit_only", start: "2027-04-07", end: "2027-04-15" };
    const weekly: FastItem = { kind: "weekly", type: "no_food", weekday: 1 };
    expect(describeFast(day)).toBe("2027-10-18");
    expect(describeFast(range)).toBe("2027-04-07 to 2027-04-15");
    expect(describeFast(weekly)).toBe("Every Tuesday");
  });
});

describe("suggestions", () => {
  it("turns a suggestion into the fast the person saves", () => {
    expect(suggestionAsItem(karva)).toEqual({ kind: "day", type: "no_water_till_moonrise", start: "2027-10-18" });
  });

  it("does not offer a suggestion twice", () => {
    expect(alreadyAdded(karva, [])).toBe(false);
    expect(alreadyAdded(karva, [{ kind: "day", type: "no_water_till_moonrise", start: "2027-10-18" }])).toBe(true);
    expect(alreadyAdded(karva, [{ kind: "day", type: "no_food", start: "2027-10-18" }])).toBe(false);
  });
});
