import type { Metadata, Viewport } from "next";
import { Anybody, Bricolage_Grotesque, Figtree, Fraunces, Fredoka, JetBrains_Mono, Nunito } from "next/font/google";
import "./globals.css";
import { PrivacyVeilProvider } from "../components/PrivacyVeil";
import { AuthLinkRedirect } from "../components/AuthLinkRedirect";
import { PrivacyNotice } from "../components/PrivacyNotice";
import { AppProviders } from "../components/Providers";
import { NativeBridge } from "../components/NativeBridge";
import { WakeApi } from "../components/WakeApi";
import { isNativeApp } from "../lib/native";
import { APPEARANCE_SCRIPT } from "./lib/appearance";

// Self-hosted by next/font (no runtime request to Google) with size-adjusted
// fallback metrics, so text does not jump when the web fonts arrive.
const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-nunito",
  display: "swap",
});

const fredoka = Fredoka({
  subsets: ["latin"],
  variable: "--font-fredoka",
  display: "swap",
});

// Pearl Lab type (DESIGN.md in bubbles-stitch-kit): Fraunces for headlines and big numbers, Figtree for UI and body,
// JetBrains Mono only for tiny data labels.
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  axes: ["SOFT", "opsz"],
});

// Landing-page button face, kept inside the app for filled buttons only.
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-btn", axes: ["opsz", "wdth"], display: "swap" });

// Night Scan display type (renovation plan 3.3): variable width, self-hosted at build time. Only the scan kit uses it for now.
const anybody = Anybody({ subsets: ["latin"], variable: "--font-anybody", axes: ["wdth"], display: "swap" });

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
  weight: ["500"],
});

export const metadata: Metadata = {
  title: "Bubbles | Your personal health companion",
  description:
    "Bubbles remembers your health so you don't have to. Talk to Bubbles, connect your cycle, sleep, mood and symptoms, and understand what matters today.",
  // The public address of the site (set NEXT_PUBLIC_SITE_URL in the host; falls back to the production domain).
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://heybubbles.in"),
  applicationName: "Bubbles",
  openGraph: {
    title: "Bubbles | Your personal health companion",
    description: "A health companion that listens, remembers and connects the dots over time. It does not diagnose.",
    type: "website",
    siteName: "Bubbles",
    locale: "en_IN",
  },
  // The share picture itself comes from app/opengraph-image.tsx and app/twitter-image.tsx.
  twitter: {
    card: "summary_large_image",
    title: "Bubbles | Your personal health companion",
    description: "A health companion that listens, remembers and connects the dots over time. It does not diagnose.",
  },
  // Stays out of search engines until you deliberately launch: set NEXT_PUBLIC_ALLOW_INDEXING=true on the host.
  // Only the public pages (front page, features, safety, android, sign-in, privacy, terms) opt in with publicRobots(); every other page, the signed-in app included, is never indexed.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#FFF6FA",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // data-native switches on the Android app's own styles (the end of globals.css); the website never renders it.
    <html lang="en" className={`${nunito.variable} ${fredoka.variable} ${fraunces.variable} ${figtree.variable} ${bricolage.variable} ${anybody.variable} ${jetbrainsMono.variable}`} data-native={isNativeApp ? "" : undefined} suppressHydrationWarning>
      {/* Resolves Settings > Appearance onto <html data-appearance> before first paint, so the new look never flashes the wrong theme. */}
      <head><script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} /></head>
      <body className="bubbles-shell min-h-dvh flex flex-col">
        <AuthLinkRedirect />
        <WakeApi />
        <PrivacyVeilProvider><AppProviders>{children}</AppProviders></PrivacyVeilProvider>
        <PrivacyNotice />
        {isNativeApp && <NativeBridge />}
      </body>
    </html>
  );
}
