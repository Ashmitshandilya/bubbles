"use client";

// Today's one next thing: the top of one queue (the daily look's cards first, a care card ahead of all of them, then nextRows),
// with the rest behind "more". Never a list to work through.

import { useState } from "react";
import { Row, Rows } from "../../../components/pearl";
import { ForYouCard } from "./ForYou";
import { merged, type InboxItem } from "./inbox";
import type { NextRow } from "./next";

export function NextThing({ cards, rows }: { cards: InboxItem[]; rows: NextRow[] }) {
  const [changes, setChanges] = useState<Record<string, InboxItem>>({});
  const [all, setAll] = useState(false);
  // A care card carries an urgent-care line, so it is never left behind "more".
  const shown = merged(cards, changes).sort((a, b) => Number(b.kind === "care") - Number(a.kind === "care"));
  const queue = [
    ...shown.map((item) => <ForYouCard key={item.id} item={item} onChange={(next) => setChanges((c) => ({ ...c, [next.id]: next }))} />),
    ...rows.map((row) => <Rows key={row.id}><Row label={row.label} value={row.value} href={row.href} /></Rows>),
  ];
  if (!queue.length) return null;
  const more = queue.length - 1;
  return (
    <section className="app-card next-thing" aria-labelledby="next-thing-title">
      <h2 id="next-thing-title" className="pearl-eyebrow">Next for you</h2>
      {all ? queue : queue[0]}
      {more > 0 && (
        <button type="button" className="next-more" aria-expanded={all} onClick={() => setAll((was) => !was)}>
          {all ? "Show one" : `${more} more`}
        </button>
      )}
    </section>
  );
}
