"use client";

// "What your logs say": plain counts of what was done and tapped, then the one link sentence if the association engine found one that holds.
// Counts first, never a claim: a gap is shown as a gap.

import { ScanButton } from "../../components/scan/Controls";
import { Panel } from "../../components/scan/Surfaces";
import type { Query } from "../../components/hub/HubKit";
import { linkLine, moodLine, usageLine, type Overview } from "../lib/calm-session";
import { Empty } from "./Pieces";

export function Evidence({ overview, links, retry }: { overview: Query<Overview>; links: Query<unknown>; retry: () => void }) {
  return (
    <Panel label="What your logs say">
      <p className="sc-label">What your logs say</p>
      {overview.status === "loading" && <p className="cm-note">Loading…</p>}
      {overview.status === "error" && (
        <div className="cm-row">
          <p className="cm-note" role="alert">{overview.message}</p>
          <ScanButton variant="secondary" onClick={retry}>Try again</ScanButton>
        </div>
      )}
      {overview.status === "ready" && (
        overview.data.summary.count === 0 ? (
          <Empty>Nothing here yet. Try a slow breath, and this fills in.</Empty>
        ) : (
          <div className="cm-block" data-private>
            <p className="cm-line">{usageLine(overview.data.summary)}</p>
            <p className="cm-line">{moodLine(overview.data.summary)}</p>
            {links.status === "ready" && <p className="cm-line">{linkLine(links.data).text}</p>}
          </div>
        )
      )}
    </Panel>
  );
}
