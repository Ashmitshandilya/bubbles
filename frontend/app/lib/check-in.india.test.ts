// Today's tiles in India (UTC+5:30), where a calendar day saved by chat and a tap made the same morning fall on different UTC dates.
process.env.TZ = "Asia/Kolkata";
import { describe, expect, it } from "vitest";
import { todayValue } from "./check-in";

describe("todayValue in India", () => {
  it("shows the mood tapped this morning, not one chat saved for the same day without a time", () => {
    const morning = new Date("2026-12-28T09:00:00+05:30");
    // 02:30 on the 28th in India is 21:00 UTC on the 27th; the chat entry is the 28th as a calendar day (UTC midnight).
    const entries = [{ id: "chat", date: "2026-12-28T00:00:00+00:00", mood: 8 }, { id: "tap", date: "2026-12-27T21:00:00+00:00", mood: 10 }];
    expect(todayValue("mood", entries, morning)).toBe("Great");
  });
});
