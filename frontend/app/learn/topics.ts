import { isNativeApp } from "../../lib/native";
import { indexingOpen } from "../../lib/seo";
import pages from "./pages.json";

// The evidence pages (Phase N). Each page's words are in pages.json, written only from the source pages it cites, and are listed in the
// clinical review packet. A page stays out of search results (`noindex`, not in the sitemap) until the owner marks it reviewed in the admin
// console, which the server allows only once every source is in the evidence store.

type Section = { h: string; items: string[] };
type Source = { name: string; url: string };
export type Topic = { slug: string; title: string; lead: string; updated: string; sections: Section[]; see: string[]; sources: Source[] };

export const TOPICS: Topic[] = pages as Topic[];

export function findTopic(slug: string): Topic | undefined {
  return TOPICS.find((t) => t.slug === slug);
}

/** Said under every page, in these words. */
export const LEARN_NOTE = "This page is general information from the sources below. It is not a diagnosis and not advice for you. Bubbles does not diagnose and does not replace a doctor.";

/** The pages the owner has reviewed, asked of the server at most every five minutes. Unknown (server asleep, offline, the app build) means none, so a page is never opened by mistake. */
export async function reviewedSlugs(): Promise<string[]> {
  if (isNativeApp) return [];
  const api = (process.env.NEXT_PUBLIC_API_URL || "https://bubbles-dk3v.onrender.com").replace(/\/+$/, "");
  try {
    const res = await fetch(`${api}/learn/reviewed`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { reviewed?: unknown };
    return Array.isArray(data.reviewed) ? data.reviewed.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

/** Search engines may read a page only when the whole site is open and this page is reviewed. */
export function learnRobots(reviewed: boolean) {
  return indexingOpen() && reviewed ? { index: true, follow: true } : { index: false, follow: false };
}
