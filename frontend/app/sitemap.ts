import type { MetadataRoute } from "next";
import { PAGE_UPDATED, SITE } from "../lib/seo";

// Only the public pages, each with the date it last changed (lib/seo.ts). Everything behind sign-in and the private share links stay out.
export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, key: keyof typeof PAGE_UPDATED, changeFrequency: "monthly" | "yearly", priority: number) => ({
    url: `${SITE}${path}`,
    lastModified: new Date(PAGE_UPDATED[key]),
    changeFrequency,
    priority,
  });
  return [
    page("/", "home", "monthly", 1),
    page("/features", "features", "monthly", 0.8),
    page("/safety", "safety", "monthly", 0.7),
    page("/android", "android", "monthly", 0.6),
    page("/login", "login", "yearly", 0.5),
    page("/privacy", "privacy", "yearly", 0.3),
    page("/terms", "terms", "yearly", 0.3),
  ];
}

// Generated once at build time (also required by the Android app's static export).
export const dynamic = "force-static";
