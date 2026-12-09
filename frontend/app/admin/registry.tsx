// The admin tab registry: one line per tab. To add a tab add { id, label } to TABS in format.ts and one
// entry here pointing at a panel in its own file (e.g. ./panels-moderation). `ranges` says which time picker the tab gets.
import type { ReactNode } from "react";
import type { RangeId, TabId, ViewRange } from "./format";
import { AiPanel, ApiPanel, LogsPanel, OverviewPanel } from "./panels";
import { InsightsPanel } from "./panels-insights";
import { LabPanel } from "./panels-lab";
import { SettingsPanel } from "./panels-settings";
import { TodoPanel } from "./panels-todo";
import { WordingPanel } from "./panels-wording";
import { LivePanel } from "./panels-live";
import { ModerationPanel } from "./panels-moderation";
import { PlaybookPanel } from "./panels-playbook";
import { LaunchPanel } from "./panels-launch";
import { OverallPanel } from "./panels-overall";

export type TabSpec = { ranges: "standard" | "overall" | "insights" | "none"; render: (range: ViewRange) => ReactNode };

export const PANELS: Record<TabId, TabSpec> = {
  overview: { ranges: "standard", render: (r) => <OverviewPanel range={r as RangeId} /> },
  insights: { ranges: "insights", render: (r) => <InsightsPanel range={r as RangeId} /> },
  lab: { ranges: "none", render: () => <LabPanel /> },
  wording: { ranges: "none", render: () => <WordingPanel /> },
  overall: { ranges: "overall", render: (r) => <OverallPanel range={r} /> },
  ai: { ranges: "standard", render: (r) => <AiPanel range={r as RangeId} /> },
  live: { ranges: "none", render: () => <LivePanel /> },
  api: { ranges: "standard", render: (r) => <ApiPanel range={r as RangeId} /> },
  logs: { ranges: "standard", render: (r) => <LogsPanel range={r as RangeId} /> },
  moderation: { ranges: "none", render: () => <ModerationPanel /> },
  playbook: { ranges: "none", render: () => <PlaybookPanel /> },
  launch: { ranges: "none", render: () => <LaunchPanel /> },
  settings: { ranges: "none", render: () => <SettingsPanel /> },
  todo: { ranges: "none", render: () => <TodoPanel /> },
};
