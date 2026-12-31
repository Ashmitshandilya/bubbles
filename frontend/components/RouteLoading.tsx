import { Skeleton } from "./hub/HubKit";

/** The shape of a page while it loads: eyebrow, title, a line, then a card with its own rows, so the screen does not jump when the
 *  real page lands. Lines are text-sized, tiles and cards are their own size and corners; nothing is a pill or an oval. */
export function PageShape({ cards = 2 }: { cards?: number }) {
  return (
    <div className="space-y-4" aria-hidden="true">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="h-9 w-2/3 rounded-xl" />
      <Skeleton className="h-4 w-5/6" />
      {Array.from({ length: cards }, (_, i) => <Skeleton key={i} className={`bubbles-skeleton-card ${i === 0 ? "h-40" : "h-28"}`} />)}
    </div>
  );
}

/** What a place shows while its code arrives. Set per place (`app/<place>/loading.tsx`), never at the root: a root one also wraps the
 *  landing page, which then shows only these blocks to anyone without scripts. */
export default function RouteLoading() {
  return (
    <main role="status" className="mx-auto w-full max-w-content px-4 py-6 sm:px-8">
      <span className="sr-only">Loading</span>
      <PageShape />
    </main>
  );
}
