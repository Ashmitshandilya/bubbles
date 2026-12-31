import { Skeleton } from "../../components/hub/HubKit";
import "./dashboard/today.css";

/** Today while its code arrives: the same date line, greeting, ring card, sentence bar and tiles as the real page, in their own sizes, so
 *  nothing moves when it lands. */
export default function TodayLoading() {
  return (
    <main role="status" className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-10 pt-4 sm:gap-6 sm:px-8 sm:pt-7">
      <span className="sr-only">Loading Today</span>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-9 w-64 rounded-xl" />
      </div>
      <div aria-hidden="true" className="today-grid">
        <div className="today-main">
          <div className="app-card day-ring">
            <Skeleton className="h-[132px] w-[132px] rounded-full" />
            <div className="flex flex-col gap-3">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-11 w-40 rounded-full" />
            </div>
          </div>
          <Skeleton className="h-[58px] rounded-full" />
        </div>
        <div className="today-tiles">
          <div className="app-card checkin" data-compact data-today>
            <Skeleton className="mb-3 h-3 w-16" />
            <ul className="lanes">
              {["a", "b", "c", "d", "e", "f"].map((k) => <li key={k}><Skeleton className="h-[112px] w-full rounded-[26px]" /></li>)}
            </ul>
          </div>
        </div>
      </div>
    </main>
  );
}
