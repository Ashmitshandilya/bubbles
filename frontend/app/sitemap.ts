import type { MetadataRoute } from "next";
import { PAGE_UPDATED, SITE } from "../lib/seo";
import { TOPICS, reviewedSlugs } from "./learn/topics";

// Only the public pages, each with the date it last changed (lib/seo.ts). Everything behind sign-in and the private share links stay out.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const page = (path: string, key: keyof typeof PAGE_UPDATED, changeFrequency: "monthly" | "yearly", priority: number) => ({
    url: `${SITE}${path}`,
    lastModified: new Date(PAGE_UPDATED[key]),
    changeFrequency,
    priority,
  });
  // An evidence page is listed only after the owner marked it reviewed (see learn/topics.ts); until then it is noindex and absent here.
  const reviewed = new Set(await reviewedSlugs());
  const learn = TOPICS.filter((t) => reviewed.has(t.slug)).map((t) => ({ url: `${SITE}/learn/${t.slug}`, lastModified: new Date(t.updated), changeFrequency: "yearly" as const, priority: 0.5 }));
  return [
    page("/", "home", "monthly", 1),
    page("/features", "features", "monthly", 0.8),
    page("/safety", "safety", "monthly", 0.7),
    page("/android", "android", "monthly", 0.6),
    ...(learn.length ? [page("/learn", "learn", "monthly", 0.6)] : []),
    ...learn,
    page("/login", "login", "yearly", 0.5),
    page("/privacy", "privacy", "yearly", 0.3),
    page("/terms", "terms", "yearly", 0.3),
  ];
}

// Generated at build time (required by the Android app's static export) and, on the website, again every hour so a page the owner just marked reviewed is listed.
export const revalidate = 3600;
