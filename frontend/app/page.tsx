import type { Metadata } from "next";
import { BubblesMascot } from "../components/BubblesMascot";
import { isNativeApp } from "../lib/native";
import { DESCRIPTION, SITE, TAGLINE, homeJsonLd, jsonLd, publicRobots } from "../lib/seo";
// Written by scripts/build-android.mjs next to the signed APK; the structured data only names a download that exists.
import release from "../public/android/latest.json";
import { Landing } from "./landing/Landing";
import { NativeEntry } from "./NativeEntry";
import { NativeWelcome } from "./NativeWelcome";

export const metadata: Metadata = {
  title: `Bubbles | ${TAGLINE}`,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  robots: publicRobots(),
};

export default function HomePage() {
  // The Android app has no marketing page: its "/" forwards signed-in people to the first real screen and shows
  // signed-out people a welcome screen. Both are rendered here, on the server, so NativeEntry's client code (which the
  // website's "/" also ships) stays tiny.
  if (isNativeApp) {
    return (
      <NativeEntry welcome={<NativeWelcome />}>
        <BubblesMascot size={88} />
      </NativeEntry>
    );
  }
  const android = release.published ? `${SITE}${release.file}` : null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(homeJsonLd(android)) }} />
      <Landing />
    </>
  );
}
