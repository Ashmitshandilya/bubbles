import { describe, expect, it } from "vitest";
import { CHECKS, checkFor, mealType, todayValue } from "./check-in";

const now = new Date("2026-12-26T12:00:00");
const at = (day: string) => `2026-12-${day}T08:00:00`;

describe("todayValue", () => {
  it("is a gap when nothing is logged today, even if earlier days are", () => {
    expect(todayValue("sleep", [{ id: "a", date: "2026-12-25", duration: 7 }], now)).toBeNull();
    expect(todayValue("mood", [], now)).toBeNull();
  });
  it("totals water and movement and keeps the latest mood word", () => {
    expect(todayValue("hydration", [{ id: "a", date: at("26"), volume: 750 }, { id: "b", date: at("26"), volume: 500 }], now)).toBe("1.3 L");
    expect(todayValue("activity", [{ id: "a", date: at("26"), duration: 20 }], now)).toBe("20 min");
    expect(todayValue("mood", [{ id: "a", date: at("26"), mood: 4 }, { id: "b", date: "2026-12-26T11:00:00", mood: 8 }], now)).toBe("Good");
  });
});

describe("CHECKS", () => {
  it("sends the fields each tracker requires", () => {
    expect(CHECKS.sleep.choices[2].body("2026-12-26")).toEqual({ duration: 7, date: "2026-12-26" });
    expect(CHECKS.mood.choices[0].body("2026-12-26")).toEqual({ mood: 2 });
    expect(CHECKS.hydration.choices[1].body("2026-12-26")).toEqual({ volume: 250 });
    expect(CHECKS.activity.choices[0].body("2026-12-26")).toEqual({ type: "Walk", duration: 10 });
  });
});

describe("meals in a tap", () => {
  it("names the meal by the hour and sends what the Meals page needs", () => {
    expect(mealType(new Date(2026, 11, 26, 8))).toBe("breakfast");
    expect(mealType(new Date(2026, 11, 26, 13))).toBe("lunch");
    expect(mealType(new Date(2026, 11, 26, 17))).toBe("snack");
    expect(mealType(new Date(2026, 11, 26, 21))).toBe("dinner");
    expect(mealType(new Date(2026, 11, 26, 1))).toBe("dinner");
    const check = checkFor("nutrition", new Date(2026, 11, 26, 13));
    expect(check.choices.map((c) => c.label)).toEqual(["Light", "Usual", "Big"]);
    expect(check.choices[1].body("2026-12-26")).toEqual({ description: "Usual lunch", meal_type: "lunch" });
    expect(check.choices[2].said).toBe("a big lunch");
  });
});
