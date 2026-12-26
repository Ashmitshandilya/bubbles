import type { Metadata } from "next";
import { DESCRIPTION, SITE, TAGLINE, homeJsonLd, jsonLd, publicRobots } from "../lib/seo";
// Written by native/publish.mjs next to the signed APK; the structured data only names a download that exists.
import release from "../public/android/latest.json";
import { Landing } from "./landing/classic/Landing";

export const metadata: Metadata = {
  title: `Bubbles | ${TAGLINE}`,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  robots: publicRobots(),
};

export default function HomePage() {
  const android = release.published ? `${SITE}${release.file}` : null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(homeJsonLd(android)) }} />
      <Landing />
    </>
  );
}
