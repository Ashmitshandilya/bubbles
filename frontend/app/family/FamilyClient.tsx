"use client";

// /family: a carer's small, separate record for a parent or another older relative. Off until the carer says yes (family_care), up to two
// people, never mixed into the carer's own insights or chat. A Night Scan screen inside the current app: it has its own way back to Me.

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
import { readOverview, readView, type Overview, type PersonView } from "../lib/family";
import { PersonPanel } from "./PersonPanel";
import { PersonSheet } from "./Sheets";
import "./family.css";

export function FamilyClient() {
  const router = useRouter();
  const { loading, session } = useAuth();
  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  return (
    <AppShell title="Family">
      <ScanRoot>
        <ScanPage id="main">
          <Link href="/profile" className="fam-back" style={{ marginTop: "1rem" }}>
            <span aria-hidden="true">&larr;</span> Me
          </Link>
          <ScanHeader eyebrow="Me" title="Caring for a parent" neon lede="A small record for someone you look after, kept apart from your own, and a clear summary to bring to their doctor." />
          {loading || !session ? <Waiting label={loading ? "Opening Bubbles" : "Taking you to sign in"} /> : <Family />}
        </ScanPage>
      </ScanRoot>
    </AppShell>
  );
}

function Waiting({ label }: { label: string }) {
  return <p role="status" className="fam-gapline">{label}</p>;
}

function Family() {
  const { fetchBubbles } = useApi();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [view, setView] = useState<PersonView | null>(null);
  const [adding, setAdding] = useState(false);

  const loadView = useCallback(
    async (id: string) => {
      try {
        const res = await fetchBubbles(`/family/people/${id}`);
        const next = res.ok ? readView(await res.json()) : null;
        if (!next) throw new Error("view");
        setView(next);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    },
    [fetchBubbles],
  );

  const load = useCallback(
    async (keep?: string | null) => {
      try {
        const res = await fetchBubbles("/family");
        const next = res.ok ? readOverview(await res.json()) : null;
        if (!next) throw new Error("overview");
        setOverview(next);
        setFailed(false);
        const id = next.people.find((p) => p.id === keep)?.id ?? next.people[0]?.id ?? null;
        setPick(id);
        if (id) await loadView(id);
        else setView(null);
      } catch {
        setFailed(true);
      }
    },
    [fetchBubbles, loadView],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (failed && !overview) {
    return (
      <Panel label="Could not load">
        <p className="fam-sub">Bubbles could not load this page. Check your connection and try again.</p>
        <div className="fam-actions"><ScanButton onClick={() => void load()}>Try again</ScanButton></div>
      </Panel>
    );
  }
  if (!overview) return <Waiting label="Opening your notes" />;
  if (!overview.consent?.granted) return <Consent overview={overview} onDone={() => void load()} />;

  const onView = (v: PersonView) => {
    setView(v);
    setOverview((o) => (o ? { ...o, people: o.people.map((p) => (p.id === v.person.id ? v.person : p)) } : o));
  };

  return (
    <>
      <div className="fam-people" role="group" aria-label="People you keep notes for">
        {overview.people.map((p) => (
          <ScanChip key={p.id} pressed={p.id === pick} dot onClick={() => { setPick(p.id); void loadView(p.id); }}>{p.name}</ScanChip>
        ))}
        {overview.people.length < overview.options.maxPeople && <ScanButton variant="secondary" className="fam-mini" onClick={() => setAdding(true)}>{overview.people.length === 0 ? "Add the first person" : "Add another person"}</ScanButton>}
      </div>
      {failed && <p role="alert" className="fam-error">Something did not load. Try again in a moment.</p>}
      {overview.people.length === 0 && (
        <Panel label="Nobody yet">
          <p className="fam-gapline">No one added yet.</p>
          <p className="fam-sub">You can keep notes for up to {overview.options.maxPeople} adults you look after. Each person has to know and agree.</p>
        </Panel>
      )}
      {view && pick === view.person.id && <PersonPanel key={view.person.id} view={view} options={overview.options} onView={onView} onRemoved={() => void load()} />}
      <PersonSheet open={adding} onClose={() => setAdding(false)} options={overview.options} onSaved={(v) => { void load(v?.person.id ?? null); }} />
      <p className="fam-sub" style={{ marginTop: "2rem" }}>Turn this off or delete everything in <Link href="/privacy-choices" style={{ color: "var(--scan-accent)" }}>Privacy choices</Link>.</p>
    </>
  );
}

/** The yes. It quotes the exact wording it was shown (the text hash), and it asks for the same promise the plan wrote: the person knows and agrees. */
function Consent({ overview, onDone }: { overview: Overview; onDone: () => void }) {
  const { fetchBubbles } = useApi();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const purpose = overview.consent;

  async function say(granted: boolean) {
    if (!purpose) return;
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetchBubbles(`/consents/${purpose.id}`, { method: "PUT", body: changeBody(purpose, granted, "settings") });
      if (!res.ok) throw new Error("consent");
      onDone();
    } catch {
      setProblem("That did not save. Nothing changed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel label="Off for now">
      <h2 className="fam-h">Off for now</h2>
      <p className="fam-sub">{purpose?.description ?? "Lets you keep a small, separate record for someone you care for."}</p>
      {overview.keptPeople > 0 && <p className="fam-sub">Notes for {overview.keptPeople === 1 ? "one person are" : `${overview.keptPeople} people are`} kept but hidden. Say yes again to open them, or delete them in Privacy choices.</p>}
      <label className="fam-check" style={{ marginTop: "1rem" }}>
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        <span>My parent knows I keep these notes and is fine with it.</span>
      </label>
      {problem && <p role="alert" className="fam-error" style={{ marginTop: 12 }}>{problem}</p>}
      <div className="fam-actions">
        <ScanButton disabled={!sure || busy || !purpose?.available} onClick={() => void say(true)}>{busy ? "Saving" : "Turn on"}</ScanButton>
        <Link href="/profile" className="sc-btn sc-btn--quiet">Not now</Link>
      </div>
    </Panel>
  );
}
