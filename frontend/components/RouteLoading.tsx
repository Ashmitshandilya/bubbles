import { Skeleton } from "./hub/HubKit";

/** What a place shows while its code arrives: the shape of a page (eyebrow, title, a line, two cards) in the page's own look, so the
 *  screen does not jump when it lands. Set per place (`app/<place>/loading.tsx`), never at the root: a root one also wraps the landing
 *  page, which then shows only these blocks to anyone without scripts. */
export default function RouteLoading() {
  return (
    <main role="status" className="mx-auto w-full max-w-content space-y-4 px-4 py-6 sm:px-8">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-3 w-28 rounded-full" />
      <Skeleton className="h-9 w-2/3 rounded-xl" />
      <Skeleton className="h-4 w-5/6 rounded-full" />
      <Skeleton className="bubbles-skeleton-card h-40" />
      <Skeleton className="bubbles-skeleton-card h-28" />
    </main>
  );
}
