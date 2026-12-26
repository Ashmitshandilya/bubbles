import { describe, expect, it } from "vitest";
import { PLACES, placeOf } from "./dock";

describe("the one navigation", () => {
  it("is five places with Tell in the middle", () => {
    expect(PLACES.map((p) => p.label)).toEqual(["Today", "Days", "Tell", "Spaces", "Me"]);
    expect(PLACES[2].href).toBe("/companion");
  });
  it("keeps a place lit on the pages that belong to it", () => {
    expect([placeOf("today"), placeOf("talk"), placeOf("patterns"), placeOf("track"), placeOf("care"), placeOf("calm"), placeOf("me")])
      .toEqual(["today", "talk", "days", "days", "spaces", "spaces", "me"]);
    expect(placeOf(undefined)).toBeUndefined();
  });
});
