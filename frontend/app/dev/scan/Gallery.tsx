"use client";

import { useState } from "react";
import { applyPaused } from "../../landing/pause";
import { ScanCursor } from "../../../components/scan/Cursor";
import { Constellation, BodyScan, ScanChart } from "../../../components/scan/Data";
import { ScanButton, ScanChip, ScanLink, SoundToggle } from "../../../components/scan/Controls";
import { DOCK_ICONS, Dock } from "../../../components/scan/Dock";
import { ChapterIndex, ScanHeader, ScanPage } from "../../../components/scan/Layout";
import { Milestone } from "../../../components/scan/Milestone";
import { ScanRoot, useScan, type ScanTheme } from "../../../components/scan/Root";
import { Panel, Readout, ScanSheet } from "../../../components/scan/Surfaces";
import type { ChartPoint } from "../../lib/scan-chart";

// Synthetic sample data only. Everything is labelled sample.
const SLEEP: ChartPoint[] = [7.1, 6.8, 7.4, null, 6.2, 5.9, 6.1].map((value, i) => ({ label: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i], value }));
const NODES = [
  { id: "sleep", label: "Sleep", x: 18, y: 32, signal: "sleep" as const },
  { id: "mood", label: "Mood", x: 52, y: 20, signal: "mood" as const },
  { id: "water", label: "Water", x: 84, y: 40, signal: "water" as const, gap: true },
  { id: "move", label: "Move", x: 62, y: 66, signal: "move" as const },
];
const LINKS = [
  { from: "sleep", to: "mood", earned: true },
  { from: "mood", to: "move", earned: false, held: 3, guesses: 4 },
  { from: "move", to: "water", earned: false },
  { from: "sleep", to: "move", earned: false },
];
const ORGANS = [
  { id: "brain", label: "Brain", x: 100, y: 30, state: "data" as const },
  { id: "heart", label: "Heart", x: 112, y: 96, state: "watch" as const },
  { id: "gut", label: "Gut", x: 100, y: 140, state: "gap" as const },
];
const DOCK = [
  { id: "home", label: "Home", href: "#", icon: DOCK_ICONS.home, active: true },
  { id: "talk", label: "Talk", href: "#", icon: DOCK_ICONS.talk },
  { id: "log", label: "Log", href: "#", icon: DOCK_ICONS.log, primary: true },
  { id: "me", label: "Me", href: "#", icon: DOCK_ICONS.me },
];

function Showcase({ theme }: { theme: ScanTheme }) {
  const [sheet, setSheet] = useState(false);
  const [tag, setTag] = useState(true);
  const [sweep, setSweep] = useState(0);
  const [week, setWeek] = useState(false);
  const { play } = useScan();
  return (
    <ScanPage>
      <ScanHeader eyebrow={`${theme === "dark" ? "Dark" : "Light"} · sample data`} title="Night scan" neon dot lede="A calm instrument at night. One bright thing per screen." actions={<SoundToggle />} />
      <div className="pt-4">
        <Panel label="Buttons and chips">
          <ChapterIndex index={1} total={8} label="Buttons and chips" />
          <div className="flex flex-wrap items-center gap-3 pt-4">
            <ScanButton onClick={() => setSheet(true)}>Open sheet</ScanButton>
            <ScanButton variant="secondary" onClick={() => { play("sweep"); setSweep((n) => n + 1); }}>Replay sweep</ScanButton>
            <ScanButton variant="quiet">Quiet</ScanButton>
            <ScanLink href="#">A link</ScanLink>
            <ScanChip pressed={tag} dot onClick={() => { play("tick"); setTag((v) => !v); }}>Sleep</ScanChip>
            <ScanChip pressed={!tag}>Mood</ScanChip>
          </div>
        </Panel>

        <Panel label="Readouts" sweep={sweep} sweepOnMount>
          <ChapterIndex index={2} total={8} label="Readouts" />
          <div className="grid gap-6 pt-4 sm:grid-cols-2">
            <Readout label="Sleep, last night" value={6.2} unit="h" digits={1} note="A bit lower than your usual." />
            <Readout label="Water" value={null} />
          </div>
        </Panel>

        <Panel label="Chart">
          <ChapterIndex index={3} total={8} label="Chart" />
          <div className="pt-4"><ScanChart title="Did my sleep dip this week?" points={SLEEP} unit="h" usual={{ low: 6.6, high: 7.6 }} signal="sleep" /></div>
        </Panel>

        <Panel label="Constellation">
          <ChapterIndex index={4} total={8} label="Constellation" />
          <div className="pt-2"><Constellation nodes={NODES} links={LINKS} /></div>
        </Panel>

        <Panel label="Body scan">
          <ChapterIndex index={5} total={8} label="Body scan, general model" />
          <div className="pt-2"><BodyScan organs={ORGANS} /></div>
        </Panel>

        <Panel label="Milestone">
          <ChapterIndex index={6} total={8} label="Milestone" />
          <Milestone kind="first-week-logged" celebrate={week}>
            <div className="flex items-center justify-between gap-3 pt-4">
              <p>First week logged. Nicely done.</p>
              <ScanButton variant="secondary" onClick={() => setWeek(true)}>Show the milestone</ScanButton>
            </div>
          </Milestone>
        </Panel>

        <Panel label="Empty state">
          <ChapterIndex index={7} total={8} label="Empty state" />
          <div className="sc-empty">
            <svg width="72" height="40" viewBox="0 0 72 40" fill="none" aria-hidden="true">
              <circle cx="16" cy="24" r="10" stroke="var(--scan-gap)" strokeDasharray="3 3" />
              <circle cx="40" cy="16" r="8" stroke="var(--scan-gap)" strokeDasharray="3 3" />
              <circle cx="58" cy="26" r="6" stroke="var(--scan-gap)" strokeDasharray="3 3" />
            </svg>
            <p>Nothing here yet. Log your first night of sleep.</p>
          </div>
        </Panel>

        <Panel label="Dock">
          <ChapterIndex index={8} total={8} label="Dock" />
          <div className="pt-4"><Dock items={DOCK} floating={false} /></div>
        </Panel>
      </div>

      <ScanSheet open={sheet} onClose={() => setSheet(false)} title="Sleep">
        <p style={{ color: "var(--scan-muted)" }}>Details rise from the bottom on a phone and from the side on a computer. Drag it away, press Escape or tap outside.</p>
        <div className="pt-4"><ScanButton onClick={() => setSheet(false)}>Done</ScanButton></div>
      </ScanSheet>
    </ScanPage>
  );
}

export default function ScanGallery() {
  return (
    <div className="grid lg:grid-cols-2">
      <ScanRoot theme="dark"><Showcase theme="dark" /></ScanRoot>
      <ScanRoot theme="light"><Showcase theme="light" /></ScanRoot>
      <ScanRoot theme="auto" aurora={false}>
        <PauseSwitch />
        <ScanCursor />
      </ScanRoot>
    </div>
  );
}

/** The page-wide Pause motion switch (the same one the landing uses), so the gallery can show everything settling. */
function PauseSwitch() {
  const [paused, setPaused] = useState(false);
  return (
    <div style={{ position: "fixed", right: 12, top: 12, zIndex: 70 }}>
      <ScanButton variant="secondary" className="sc-solid" aria-pressed={paused} onClick={() => setPaused(applyPaused(document.documentElement, !paused, false))}>
        Pause motion
      </ScanButton>
    </div>
  );
}
