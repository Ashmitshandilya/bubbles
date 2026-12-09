import { describe, expect, it } from "vitest";
import { DESCRIPTION, PAGE_UPDATED, homeJsonLd, jsonLd } from "./seo";

describe("jsonLd", () => {
  it("escapes the less-than sign so the data can never close its own script tag", () => {
    const out = jsonLd({ name: "</script><img src=x onerror=alert(1)>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out).name).toBe("</script><img src=x onerror=alert(1)>");
  });
});

describe("homeJsonLd", () => {
  it("describes the organisation, the site and the app, and adds the Android app only when there is a download", () => {
    const types = (g: { "@graph": { "@type": string }[] }) => g["@graph"].map((n) => n["@type"]);
    expect(types(homeJsonLd(null))).toEqual(["Organization", "WebSite", "SoftwareApplication"]);
    expect(types(homeJsonLd("https://heybubbles.in/android/bubbles.apk"))).toContain("MobileApplication");
  });

  it("makes no medical, rating, price or review claim", () => {
    const text = JSON.stringify(homeJsonLd("https://heybubbles.in/android/bubbles.apk")).toLowerCase();
    for (const word of ["aggregaterating", "review", "offers", "price", "cure", "treat", "diagnos"]) {
      // "never diagnoses" is the one allowed mention: it denies the claim
      expect(text.replaceAll("it never diagnoses", "")).not.toContain(word);
    }
    expect(DESCRIPTION).toContain("never diagnoses");
  });
});

describe("PAGE_UPDATED", () => {
  it("holds real calendar dates", () => {
    for (const d of Object.values(PAGE_UPDATED)) expect(Number.isNaN(new Date(d).getTime())).toBe(false);
  });
});
