"use client";

// /challenges: a small, private week with two to five friends. Off until the person says yes (challenges). Only "done" or "not yet" is
// shared; nothing here shows a value, a log or a ranking. A Night Scan screen with its own way back to Me.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ScanButton, ScanChip } from "../../components/scan/Controls";
import { ScanHeader, ScanPage } from "../../components/scan/Layout";
import { ScanRoot } from "../../components/scan/Root";
import { Panel } from "../../components/scan/Surfaces";
import { useApi, useAuth } from "../../components/Providers";
import { consentBody, GOAL_CAPTION, localDay, readOverview, type ChallengeOverview } from "../lib/challenges";
import { ChallengeCard } from "./ChallengeCard";
import "./challenges.css";

export function ChallengesClient() {
  const router = useRouter();
  const { loading, session } = useAuth();
  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  return (
    <ScanRoot>
      <ScanPage>
        <Link href="/profile" className="ch-back" style={{ marginTop: "1rem" }}>
          <span aria-hidden="true">&larr;</span> Me
        </Link>
        <ScanHeader eyebrow="Me" title="Challenges with friends" neon lede="A small week with two to five people. Each of you shares only done or not yet, never your numbers." />
        {loading || !session ? <p role="status" className="ch-gapline">{loading ? "Opening Bubbles" : "Taking you to sign in"}</p> : <Challenges />}
      </ScanPage>
    </ScanRoot>
  );
}

function Challenges() {
  const { fetchBubbles } = useApi();
  const [overview, setOverview] = useState<ChallengeOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const [today] = useState(() => localDay());

  const load = useCallback(async () => {
    try {
      const res = await fetchBubbles("/challenges");
      const next = res.ok ? readOverview(await res.json()) : null;
      if (!next) throw new Error("overview");
      setOverview(next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [fetchBubbles]);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) return <p role="alert" className="ch-error">Challenges did not load. Nothing changed. Try again in a moment.</p>;
  if (!overview) return <p role="status" className="ch-gapline">Loading your challenges</p>;
  if (!overview.consent.granted) return <Consent hash={overview.consent.textHash} onDone={load} />;

  return (
    <div className="ch">
      <Panel label="Your challenges">
        <p className="ch-sub">{GOAL_CAPTION} A week runs for {overview.days} days, and you can leave at any time.</p>
        {overview.challenges.length === 0 && <p className="ch-gapline">No challenge yet. Start one, or join with a code from a friend.</p>}
        {overview.challenges.map((c) => (
          <ChallengeCard key={c.id} challenge={c} today={today} onChanged={load} />
        ))}
      </Panel>
      <Start goals={overview.goals} onDone={load} />
      <Join onDone={load} />
    </div>
  );
}

function Consent({ hash, onDone }: { hash: string; onDone: () => Promise<void> }) {
  const { fetchBubbles } = useApi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function say(granted: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetchBubbles("/consents/challenges", { method: "PUT", body: consentBody(hash, granted) });
      if (!res.ok) throw new Error("consent");
      await onDone();
    } catch {
      setProblem("That did not save. Nothing changed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel label="Off for now">
      <h2 className="ch-h">Share a small daily challenge with friends?</h2>
      <p className="ch-sub">
        Start or join a challenge with two to five friends, such as drinking enough water or a walk. Each person shares only whether they did it that day,
        done or not yet. Your numbers, logs and notes stay yours, and nobody sees a ranking. Leaving removes your marks.
      </p>
      <div className="ch-actions">
        <ScanButton onClick={() => void say(true)} disabled={busy}>{busy ? "Saving" : "Yes, I want this"}</ScanButton>
        <ScanButton variant="secondary" onClick={() => void say(false)} disabled={busy}>Not now</ScanButton>
      </div>
      {problem && <p role="alert" className="ch-error">{problem}</p>}
    </Panel>
  );
}

function Start({ goals, onDone }: { goals: ChallengeOverview["goals"]; onDone: () => Promise<void> }) {
  const { fetchBubbles } = useApi();
  const [name, setName] = useState("");
  const [you, setYou] = useState("");
  const [goal, setGoal] = useState(goals[0]?.id ?? "water");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetchBubbles("/challenges", { method: "POST", body: JSON.stringify({ name, goal, start: localDay(), your_name: you }) });
      if (!res.ok) throw new Error("create");
      setName("");
      await onDone();
    } catch {
      setProblem("That did not start. Check the names and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel label="Start a challenge">
      <form className="ch-form" onSubmit={submit}>
        <h2 className="ch-h">Start a challenge</h2>
        <label className="ch-field"><span>Challenge name</span><input className="ch-input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} required /></label>
        <label className="ch-field"><span>Your name in it</span><input className="ch-input" value={you} maxLength={40} onChange={(e) => setYou(e.target.value)} required /></label>
        <fieldset className="ch-field">
          <legend><span>Goal for the week</span></legend>
          <div className="ch-chips">
            {goals.map((g) => <ScanChip key={g.id} pressed={goal === g.id} dot onClick={() => setGoal(g.id)}>{g.label}</ScanChip>)}
          </div>
        </fieldset>
        <ScanButton type="submit" disabled={busy}>{busy ? "Starting" : "Start the week"}</ScanButton>
        {problem && <p role="alert" className="ch-error">{problem}</p>}
      </form>
    </Panel>
  );
}

function Join({ onDone }: { onDone: () => Promise<void> }) {
  const { fetchBubbles } = useApi();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetchBubbles("/challenges/join", { method: "POST", body: JSON.stringify({ code, name }) });
      if (!res.ok) throw new Error("join");
      setCode("");
      await onDone();
    } catch {
      setProblem("That code is not valid or has expired. Ask your friend for a new one.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel label="Join with a code">
      <form className="ch-form" onSubmit={submit}>
        <h2 className="ch-h">Join with a code</h2>
        <label className="ch-field"><span>Code from a friend</span><input className="ch-input ch-code" value={code} maxLength={12} autoCapitalize="characters" onChange={(e) => setCode(e.target.value)} required /></label>
        <label className="ch-field"><span>Name you want to use</span><input className="ch-input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} required /></label>
        <ScanButton type="submit" disabled={busy}>{busy ? "Joining" : "Join"}</ScanButton>
        {problem && <p role="alert" className="ch-error">{problem}</p>}
      </form>
    </Panel>
  );
}
