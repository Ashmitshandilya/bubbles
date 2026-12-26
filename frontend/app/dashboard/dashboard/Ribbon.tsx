// Today's last 7 days, one mark per day (a soft bubble by day, a star by night, see app/looks.css). The whole card opens Days.

import Link from "next/link";
import { Icon } from "./Icon";
import type { RibbonDay } from "./ribbon";

export function Ribbon({ days, loading, partial }: { days: RibbonDay[]; loading: boolean; partial: boolean }) {
  return (
    <section className="app-card ribbon" aria-label="Last 7 days">
      <Link href="/insights" className="ribbon-link">
        <span className="ribbon-head">
          <span className="pearl-eyebrow">Last 7 days</span>
          <span className="ribbon-open">Open Days <Icon name="arrow" size={14} /></span>
        </span>
        <span className="ribbon-days" data-private>
          {days.map((day) => (
            <span key={day.key} className="ribbon-day" data-level={loading ? undefined : day.level} data-today={day.today || undefined}>
              <span className="ribbon-dot" aria-hidden="true" />
              <span aria-hidden="true">{day.short}</span>
              {!loading && <span className="sr-only">{day.label}. </span>}
            </span>
          ))}
        </span>
      </Link>
      {partial && <p className="pearl-note">Some of this couldn&apos;t load, so a day may look emptier than it was.</p>}
    </section>
  );
}
