import { beforeEach, describe, expect, it } from "vitest";
import { forgetLocalLogs, noteRemoved, noteSaved, withLocal } from "./local-logs";

const server = [{ id: "old", date: "2026-12-27T08:00:00Z", mood: 6 }];

describe("withLocal", () => {
  beforeEach(() => forgetLocalLogs());
  it("shows a tap at once, before the server's next answer has it", () => {
    noteSaved("/health/mood", { id: "new", date: "2026-12-27T10:00:00Z", mood: 10 }, 1000);
    expect(withLocal("mood", server, 1500).map((e) => e.id)).toEqual(["new", "old"]);
  });
  it("does not count a tap twice once the server has it", () => {
    noteSaved("/health/mood", { id: "new", date: "2026-12-27T10:00:00Z", mood: 10 }, 1000);
    expect(withLocal("mood", [{ id: "new", date: "2026-12-27T10:00:00Z", mood: 10 }, ...server], 1500)).toHaveLength(2);
  });
  it("takes an undone entry out at once, even if a stale answer still has it", () => {
    noteSaved("/health/mood", { id: "new", date: "2026-12-27T10:00:00Z", mood: 10 }, 1000);
    noteRemoved("/health/mood/new", "new", 1200);
    expect(withLocal("mood", [{ id: "new", date: "2026-12-27T10:00:00Z", mood: 10 }, ...server], 1500).map((e) => e.id)).toEqual(["old"]);
  });
  it("touches only its own tracker and forgets after two minutes", () => {
    noteSaved("/health/hydration", { id: "w", date: "2026-12-27T10:00:00Z", volume: 250 }, 1000);
    expect(withLocal("mood", server, 1500)).toBe(server);
    expect(withLocal("hydration", [], 1000 + 121_000)).toEqual([]);
  });
});
