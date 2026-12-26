"use client";

// /quit: a private plan to cut down or stop tobacco, alcohol or porn. Off until the person says yes (quit_support). A slip is one small mark, never a reset.
// A Night Scan screen inside the current app; the plan, the numbers and every sentence about safety come from the server.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { ScanHeader, ScanPage } from "../../components/scan/Layout";
import { AppShell } from "../../components/hub/HubKit";
import { ScanRoot } from "../../components/scan/Root";
import { Panel } from "../../components/scan/Surfaces";
import { useApi, useAuth } from "../../components/Providers";
import { changeBody } from "../lib/consents";
import { launch, type HabitId, type QuitState } from "../lib/quit";
import { PlanPanel } from "./PlanPanel";
import { PlanSheet } from "./PlanSheet";
import { useQuitCall } from "./useQuitCall";
import "./quit.css";

export function QuitClient() {
  const router = useRouter();
  const { loading, session } = useAuth();
  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  return (
    <AppShell title="Quit">
      <ScanRoot>
        <ScanPage id="main">
          <Link href="/profile" className="qt-back" style={{ marginTop: "1rem" }}>
            <span aria-hidden="true">&larr;</span> Me
          </Link>
          {loading || !session ? <Waiting label={loading ? "Opening Bubbles" : "Taking you to sign in"} /> : <Quit />}
        </ScanPage>
      </ScanRoot>
    </AppShell>
  );
}

function Waiting({ label }: { label: string }) {
  return <p role="status" className="qt-gapline">{label}</p>;
}

function Quit() {
  const { fetchBubbles } = useApi();
  const call = useQuitCall();
  const [state, setState] = useState<QuitState | null>(null);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState<HabitId | null>(null);
  const [adding, setAdding] = useState<HabitId | null>(null);
  const [opening, setOpening] = useState<{ urge: HabitId | null; slip: HabitId | null }>({ urge: null, slip: null });

  const load = useCallback(async () => {
    const res = await call("/quit");
    if (res.kind === "state") {
      setState(res.state);
      setFailed(false);
    } else setFailed(true);
  }, [call]);

  useEffect(() => {
    void load();
    setOpening(launch(window.location.search));   // Talk links here with ?urge=tobacco or ?slip=tobacco
  }, [load]);

  const name = state?.menu.name ?? "Quit";
  const head = <ScanHeader eyebrow="Private" title={name} neon lede="A plan to cut down or stop, at your pace. A slip is one small mark and never takes your progress away." />;

  if (failed && !state) {
    return (
      <>
        {head}
        <Panel label="Could not load">
          <p className="qt-sub">Bubbles could not load this page. Check your connection and try again.</p>
          <div className="qt-actions"><ScanButton onClick={() => void load()}>Try again</ScanButton></div>
        </Panel>
      </>
    );
  }
  if (!state) return <>{head}<Waiting label="Opening your plan" /></>;

  const purpose = state.consent;
  if (!purpose?.granted) {
    return (
      <>
        {head}
        <Panel label="Off for now">
          <h2 className="qt-h">Off for now</h2>
          <p className="qt-sub">{purpose?.description ?? "Lets Bubbles keep a private plan for you."}</p>
          <p className="qt-sub">{state.banner}</p>
          <div className="qt-actions">
            <ScanButton
              disabled={!purpose?.available}
              onClick={async () => {
                if (!purpose) return;
                const res = await fetchBubbles(`/consents/${purpose.id}`, { method: "PUT", body: changeBody(purpose, true, "settings") });
                if (res.ok) void load();
                else setFailed(true);
              }}
            >
              Turn on
            </ScanButton>
            <Link href="/profile" className="sc-btn sc-btn--quiet">Not now</Link>
          </div>
          {failed && <p role="alert" className="qt-error" style={{ marginTop: 12 }}>That did not save. Nothing changed. Please try again.</p>}
        </Panel>
      </>
    );
  }

  const current = state.plans.find((p) => p.habit === pick) ?? state.plans.find((p) => p.habit === opening.urge || p.habit === opening.slip) ?? state.plans[0] ?? null;
  const free = state.options.habits.filter((h) => !state.plans.some((p) => p.habit === h.id));
  const adder = state.options.habits.find((h) => h.id === adding) ?? null;

  return (
    <>
      {head}
      <p className="qt-banner" role="note">{state.banner}</p>
      {state.hardWeek && <p className="qt-kind" role="status">{state.hardWeek}</p>}
      <div className="qt-people" role="group" aria-label="Your plans">
        {state.plans.map((p) => (
          <ScanChip key={p.habit} pressed={p.habit === current?.habit} dot onClick={() => setPick(p.habit)}>{state.options.habits.find((h) => h.id === p.habit)?.label ?? p.habit}</ScanChip>
        ))}
        {free.map((h) => (
          <ScanButton key={h.id} variant="secondary" className="qt-mini" onClick={() => setAdding(h.id)}>
            {state.plans.length === 0 ? `Start with ${h.label.toLowerCase()}` : `Add ${h.label.toLowerCase()}`}
          </ScanButton>
        ))}
      </div>
      {failed && <p role="alert" className="qt-error">Something did not load. Try again in a moment.</p>}
      {state.plans.length === 0 && (
        <Panel label="Nothing yet">
          <p className="qt-gapline">No plan yet.</p>
          <p className="qt-sub">Choose one habit to start. {state.suggest.includes("tobacco") ? "You told Bubbles you use tobacco, so that is first in the list. " : ""}Nothing starts until you save a plan.</p>
        </Panel>
      )}
      {current && <PlanPanel key={current.habit} plan={current} state={state} call={call} onState={setState} openUrge={opening.urge === current.habit} openSlip={opening.slip === current.habit} onEdit={() => setAdding(current.habit)} />}
      <PlanSheet open={adder !== null} habit={adder} plan={state.plans.find((p) => p.habit === adding)} suggested={adder ? state.suggest.includes(adder.id) : false} questions={state.options.audit} call={call} onClose={() => setAdding(null)} onState={(s) => { setState(s); setPick(adding); }} />
      <Settings state={state} call={call} onState={setState} />
    </>
  );
}

function Settings({ state, call, onState }: { state: QuitState; call: ReturnType<typeof useQuitCall>; onState: (s: QuitState) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function run(path: string, method: "PUT" | "DELETE", body?: unknown) {
    setBusy(true);
    setProblem(null);
    const res = await call(path, method, body);
    setBusy(false);
    if (res.kind === "state") {
      onState(res.state);
      setSure(false);
    } else if (res.kind === "problem") setProblem(res.message);
    else setProblem("That did not save. Nothing changed.");
  }
  const [sure, setSure] = useState(false);
  const other = state.menu.name === "Quit" ? "Habits" : "Quit";
  return (
    <Panel label="Help and privacy">
      <h2 className="qt-h">Help and privacy</h2>
      <p className="qt-sub">This stays private to you. It is never shown to a partner and never appears in a notification. Turn it off or delete everything in <Link href="/privacy-choices" style={{ color: "var(--scan-accent)", textDecoration: "underline" }}>Privacy choices</Link>.</p>
      <ul className="qt-list" aria-label="Who can help">
        {state.helplines.map((h) => (
          <li key={h.name} className="qt-row">
            <div className="qt-row-main"><b>{h.name}</b><p className="qt-sub">{h.note}</p></div>
            {h.number && <a className="sc-btn sc-btn--secondary qt-mini" href={`tel:${h.number.replace(/[^0-9+]/g, "")}`}>{h.number}</a>}
          </li>
        ))}
      </ul>
      <div className="qt-actions">
        <ScanButton variant="secondary" disabled={busy} onClick={() => void run("/quit/settings", "PUT", { name: other, shown: true })}>Call it {other} in Spaces</ScanButton>
        {sure ? (
          <ScanButton variant="secondary" disabled={busy} onClick={() => void run("/quit", "DELETE")}>Yes, delete everything here</ScanButton>
        ) : (
          <ScanButton variant="quiet" disabled={busy} onClick={() => setSure(true)}>Delete everything here</ScanButton>
        )}
        <ScanButton variant="quiet" disabled={busy} onClick={() => void run("/quit/settings", "PUT", { shown: !state.menu.shown })}>{state.menu.shown ? "Keep it quiet in Spaces" : "Give it a room in Spaces"}</ScanButton>
      </div>
      {problem && <p role="alert" className="qt-error" style={{ marginTop: 12 }}>{problem}</p>}
    </Panel>
  );
}
