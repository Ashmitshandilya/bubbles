import { describe, expect, it } from "vitest";
import { statusRows } from "./status";

describe("statusRows", () => {
  it("shows everything up for a healthy answer with a recent daily look", () => {
    const rows = statusRows({ status: "healthy", services: { chat: "healthy", nightly_look: "ok" } });
    expect(rows.map((r) => r.state)).toEqual(["up", "up", "up"]);
  });

  it("shows the app and chat down when the API did not answer, and the look as a gap, not an outage", () => {
    const rows = statusRows(null);
    expect(rows.map((r) => r.state)).toEqual(["down", "down", "unconfirmed"]);
    expect(rows[2].note).toContain("gap, not an outage");
  });

  it("shows chat down when the server is degraded", () => {
    const rows = statusRows({ status: "degraded", services: { chat: "degraded", nightly_look: "ok" } });
    expect(rows.map((r) => r.state)).toEqual(["down", "down", "up"]);
  });
});
