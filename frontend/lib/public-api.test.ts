import { describe, expect, it } from "vitest";
import { publicApiBases } from "./public-api";

describe("publicApiBases", () => {
  it("goes through the site's own route first on the website, then the configured address", () => {
    expect(publicApiBases("https://api.example.test/", "https://heybubbles.in", false)).toEqual(["https://heybubbles.in/bubbles-api", "https://api.example.test"]);
  });
  it("uses only the configured address in the Android app and in local development", () => {
    expect(publicApiBases("https://api.example.test", "https://localhost", true)).toEqual(["https://api.example.test"]);
    expect(publicApiBases(undefined, "http://localhost:3100", false)).toEqual(["http://127.0.0.1:8000"]);
  });
  it("never tries plain http from an https page", () => {
    expect(publicApiBases("http://api.example.test", "https://heybubbles.in", false)).toEqual(["https://heybubbles.in/bubbles-api"]);
  });
});
