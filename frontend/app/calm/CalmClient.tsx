"use client";

// /calm: breathing, a wind-down and sleep sounds, in the Night Scan look. One tool at a time, plain words, and a page that does nothing until a tap.
// Sound is allowed here and nowhere else in the health screens (plan Phase Z), and only after Play.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { LoadingBubbles, type Query } from "../../components/hub/HubKit";
import { ScanChip } from "../../components/scan/Controls";
import { DOCK_ICONS, Dock } from "../../components/scan/Dock";
import { ScanHeader, ScanPage } from "../../components/scan/Layout";
import { ScanRoot } from "../../components/scan/Root";
import { Panel } from "../../components/scan/Surfaces";
import { useAuth } from "../../components/Providers";
import { useWellnessQuery } from "../../components/wellness/useWellness";
import { readOverview, type Overview } from "../lib/calm-session";
import { Breathe } from "./Breathe";
import { Evidence } from "./Evidence";
import { Sounds } from "./Sounds";
import { WindDown } from "./WindDown";
import "./calm.css";

const TOOLS = [{ id: "breathe", label: "Breathe" }, { id: "winddown", label: "Wind down" }, { id: "sounds", label: "Sleep sounds" }] as const;
type Tool = (typeof TOOLS)[number]["id"];

const DOCK = [
  { id: "home", label: "Today", href: "/dashboard", icon: DOCK_ICONS.home },
  { id: "talk", label: "Talk", href: "/companion", icon: DOCK_ICONS.talk },
  { id: "track", label: "Track", href: "/sleep", icon: DOCK_ICONS.log, primary: true },
  { id: "me", label: "Me", href: "/profile", icon: DOCK_ICONS.me },
];

export function CalmClient() {
  const router = useRouter();
  const { loading, session } = useAuth();
  const params = useSearchParams();
  const [tool, setTool] = useState<Tool>(params.get("routine") === "winddown" ? "winddown" : params.get("tool") === "sounds" ? "sounds" : "breathe");
  const [dim, setDim] = useState(false);
  const [overview, reload] = useWellnessQuery<unknown>("/calm/overview?days=30", { tz: false });
  const [links] = useWellnessQuery<unknown>("/wellness/associations?days=90", { tz: false });

  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  const choose = useCallback((next: Tool) => {
    setDim(false);
    setTool(next);
  }, []);

  if (loading || !session) {
    return (
      <ScanRoot>
        <main className="flex min-h-dvh items-center justify-center"><LoadingBubbles label={loading ? "Opening Bubbles…" : "Taking you to sign in…"} /></main>
      </ScanRoot>
    );
  }

  const read: Query<Overview> = overview.status === "ready" ? { status: "ready", data: readOverview(overview.data) } : overview;

  return (
    <ScanRoot>
      <a href="#calm-main" className="pearl-skip">Skip to content</a>
      <ScanPage>
        <ScanHeader
          eyebrow="Track"
          title="Calm"
          neon
          lede="A few minutes to slow down. Breathe, wind down for the night, or fall asleep to a soft sound."
          actions={<Link href="/sleep" className="sc-btn sc-btn--quiet">Back to sleep</Link>}
        />
        <main id="calm-main" className="pt-2">
          <Panel label="Calm tools">
            <div role="group" aria-label="Choose a tool" className="cm-row">
              {TOOLS.map((t) => (
                <ScanChip key={t.id} pressed={tool === t.id} dot onClick={() => choose(t.id)}>{t.label}</ScanChip>
              ))}
            </div>
            {tool === "breathe" && <Breathe key="breathe" onSaved={reload} />}
            {tool === "winddown" && <WindDown key="winddown" bedtime={read.status === "ready" ? read.data.bedtime : null} onSaved={reload} onDim={setDim} />}
            {tool === "sounds" && <Sounds key="sounds" onSaved={reload} />}
          </Panel>
          <Evidence overview={read} links={links} retry={reload} />
        </main>
      </ScanPage>
      <div className="cm-dim" data-on={dim ? "" : undefined} aria-hidden="true" />
      <Dock items={DOCK} />
    </ScanRoot>
  );
}
