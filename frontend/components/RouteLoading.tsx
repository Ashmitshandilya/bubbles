import { Skeleton } from "./hub/HubKit";

/** What a place shows while its code arrives. It is set per place (`app/<place>/loading.tsx`), never at the root: a root one also
 *  wraps the landing page, which then shows only these grey blocks to anyone without scripts. */
export default function RouteLoading() {
  return (
    <main role="status" className="mx-auto w-full max-w-content space-y-3 px-4 py-6 sm:px-8">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-24 rounded-3xl" />
      <Skeleton className="h-24 rounded-3xl" />
      <Skeleton className="h-24 rounded-3xl" />
    </main>
  );
}
