import { siteUrl } from "./auth-links";

// One place for what search engines and link previews are told about Bubbles. Plain data and two small functions, no DOM.

export const SITE = siteUrl();
const SITE_NAME = "Bubbles";
export const TAGLINE = "Your personal health companion";
export const DESCRIPTION =
  "Bubbles is a health companion that listens, remembers and connects the dots over time: your sleep, mood, cycle, food and symptoms, in one calm place. It never diagnoses.";

/** Search engines may index the public pages only after the owner launches (NEXT_PUBLIC_ALLOW_INDEXING=true on the host). */
export const indexingOpen = () => process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

/** For a public page. Every other page stays out of search results whatever the switch says (see app/layout.tsx). */
export const publicRobots = () => (indexingOpen() ? { index: true, follow: true } : { index: false, follow: false });

/** JSON-LD for a <script type="application/ld+json">: "<" is escaped so nothing in the data can close the tag. */
export function jsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * The structured data for the front page. It says what Bubbles is and where it runs and nothing more: no medical claim, no
 * rating, no price and no review, because none of those are published anywhere a person can check.
 */
export function homeJsonLd(androidUrl: string | null) {
  const org = { "@type": "Organization", "@id": `${SITE}/#org`, name: SITE_NAME, url: SITE, logo: `${SITE}/icon.svg`, email: "hello@heybubbles.in" };
  const app = {
    "@type": "SoftwareApplication",
    "@id": `${SITE}/#app`,
    name: SITE_NAME,
    url: SITE,
    description: DESCRIPTION,
    applicationCategory: "HealthApplication",
    operatingSystem: "Web, Android",
    publisher: { "@id": org["@id"] },
  };
  const graph: ({ "@type": string } & Record<string, unknown>)[] = [
    org,
    { "@type": "WebSite", "@id": `${SITE}/#site`, url: SITE, name: SITE_NAME, description: DESCRIPTION, inLanguage: "en-IN", publisher: { "@id": org["@id"] } },
    app,
  ];
  if (androidUrl) {
    graph.push({
      "@type": "MobileApplication",
      "@id": `${SITE}/#android`,
      name: `${SITE_NAME} for Android`,
      url: `${SITE}/android`,
      downloadUrl: androidUrl,
      description: DESCRIPTION,
      applicationCategory: "HealthApplication",
      operatingSystem: "Android",
      publisher: { "@id": org["@id"] },
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

/** The dates the sitemap reports: when each public page last changed in a way a visitor can see. Update the line with the page. */
export const PAGE_UPDATED = {
  home: "2026-12-08",
  features: "2026-12-08",
  safety: "2026-12-08",
  android: "2026-12-09",
  learn: "2026-12-09",
  login: "2026-10-24",
  privacy: "2026-10-24",
  terms: "2026-10-23",
} as const;
