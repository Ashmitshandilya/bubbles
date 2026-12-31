"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header, MobileNav, ApiAlert } from "../../../components/Navigation";
import { useAuth, useApi, useExperience } from "../../../components/Providers";
import { LoadingBubbles } from "../../../components/hub/HubKit";
import { isSupabaseConfigured } from "../../../lib/supabase";
import { SafetyBanner, type SafetyLevel } from "./SafetyBanner";
import { InlineNote, Lede } from "../../../components/pearl";
import { NextThing } from "./NextThing";
import { comingUpRows, nextRows } from "./next";
import { Ribbon } from "./Ribbon";
import { RIBBON_KINDS, ribbonDays } from "./ribbon";
import { withoutLede, type Inbox } from "./inbox";
import { LastUpdatedCard } from "./LastUpdatedCard";
import { WhyToday } from "./WhyToday";
import { CheckIn, type LinkLane } from "./CheckIn";
import { DayRing } from "./DayRing";
import { QuickAdd } from "./QuickAdd";
import { buildRing } from "./dayring";
import type { LogKind } from "../../lib/check-in";
import "./today.css";
import { useWrappedOpen } from "../../wrapped/useWrappedOpen";
import { pickLastUpdate } from "../../lib/data-sync";
import { forgetLocalLogs, trackerWithLocal, useLocalLogs } from "../../lib/local-logs";
import { TODAY_PATH, readBundle } from "./bundle";
import { Spoken } from "../../../components/Spoken";
import { greetingWords } from "../../lib/voice";
import { buildTodayItems, greeting, summarizeCycle, summarizeSignal, todayValueMeals, upcomingVisits, type SignalSummary } from "./today";
import type { IntelligenceBrief, Loadable, ProfileData, SignalSlug, TrackerEntry, TrackerResponse } from "./types";

// Only brand-new accounts see the tour, so its code loads on demand instead of with the Today screen.
// Medicines, year goals, habits, the day's line and the week's plan read their own data and load after the rest of Today, so they never slow its first screen.
const MedsToday = dynamic(() => import("./MedsToday").then((m) => m.MedsToday), { ssr: false });
const HabitsToday = dynamic(() => import("./HabitsToday").then((m) => m.HabitsToday), { ssr: false });
const DayLine = dynamic(() => import("./DayLine").then((m) => m.DayLine), { ssr: false });
const WeekPlan = dynamic(() => import("../../year/WeekPlan").then((m) => m.WeekPlan), { ssr: false });
const YearGoals = dynamic(() => import("./YearGoals").then((m) => m.YearGoals), { ssr: false });
const FirstRunTour = dynamic(() => import("../../onboarding/FirstRunTour").then((m) => m.FirstRunTour), { ssr: false });


const DAILY = ["sleep", "mood", "activity", "hydration", "nutrition"] as const;
const TILE_ORDER: SignalSlug[] = ["cycle", "sleep", "mood", "activity", "hydration", "nutrition"];
// Today is one call (GET /today) that reads everything side by side on the server, and some of it scans a few weeks of events. A slow answer is not an
// unreachable server: allow it time instead of letting the default 15 s abort flip the whole app to "offline".
// retries: 0 so a hung read fails once ("Try again") rather than replaying for minutes.
const TODAY_LIMITS = { timeoutMs: 30_000, retries: 0 } as const;
const LOADING = { status: "loading" } as const;
const allLoading = () => Object.fromEntries(TILE_ORDER.map((slug) => [slug, LOADING])) as Record<SignalSlug, Loadable<TrackerResponse>>;

type Bundle = ReturnType<typeof readBundle>;

// The last good answer, kept in memory only (never written to disk) so coming back to Today shows it at once while a fresh one loads behind it.
// It belongs to one person and is dropped the moment nobody is signed in.
let snapshot: { uid: string; bundle: Bundle } | null = null;

function Shell({ children }: { children: ReactNode }) {
  return <main className="flex min-h-dvh items-center justify-center bg-blush p-6 text-center">{children}</main>;
}

export function DashboardClient() {
  const router = useRouter();
  const { loading: authLoading, session, user } = useAuth();
  const { apiStatus, connectionError, fetchBubbles, checkApiHealth, reconnects, dataVersion, lastUpdate } = useApi();
  const { experience } = useExperience();
  // the person's body decides what Today shows: no cycle lane for a male body
  const showCycle = experience?.cycleVisible !== false;
  const wrapped = useWrappedOpen();
  const [reloadKey, setReloadKey] = useState(0);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loaded, setTrackers] = useState(allLoading);
  useLocalLogs();   // a tap or an Undo here, on Track or in Talk redraws Today at once
  const [visits, setVisits] = useState<Loadable<TrackerEntry[]>>(LOADING);
  const [brief, setBrief] = useState<Loadable<IntelligenceBrief>>(LOADING);
  const [lede, setLede] = useState<string | null>(null);
  const [checked, setChecked] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [orbitQuestion, setOrbitQuestion] = useState<{ text?: string; answered?: boolean } | null>(null);
  const [windDown, setWindDown] = useState<Bundle["calm"] | null>(null);
  const [serverLastUpdate, setServerLastUpdate] = useState<string | null>(null);
  const seenVersion = useRef(dataVersion);
  const restored = useRef(false);
  const userId = (user as { id?: string } | null)?.id;
  // fetchBubbles changes identity on every auth event (token refresh, tab refocus). Loading is keyed on the token, so
  // those events do not blank the page with skeletons and refire a dozen requests.
  const fetchRef = useRef(fetchBubbles);
  fetchRef.current = fetchBubbles;
  const token = session?.access_token;

  // Signed-out users go to /login (AuthProvider also redirects on auth changes).
  useEffect(() => {
    if (isSupabaseConfigured && !authLoading && !session) router.replace("/login");
  }, [authLoading, session, router]);

  useEffect(() => {
    if (!isSupabaseConfigured || !token) return;
    let alive = true;
    // A change made elsewhere (another screen, tab or Companion) refreshes quietly: what is on screen stays until the newer answer replaces it.
    const earlier = userId && snapshot?.uid === userId && !restored.current ? snapshot.bundle : null;
    const quiet = seenVersion.current !== dataVersion || earlier !== null;
    seenVersion.current = dataVersion;
    if (earlier) {
      restored.current = true;
      setTrackers((current) => Object.fromEntries(TILE_ORDER.map((slug) => [slug, earlier.trackers[slug] ? { status: "ready", data: earlier.trackers[slug] } : current[slug]])) as typeof current);
      if (earlier.visits) setVisits({ status: "ready", data: earlier.visits });
      if (earlier.brief) setBrief({ status: "ready", data: earlier.brief });
      setProfile(earlier.profile ?? null); setLede(earlier.lede?.text ?? null); setChecked(earlier.checked || null); setNotice(earlier.notice ?? null); setOrbitQuestion(earlier.orbit?.question ?? null); setInbox(earlier.inbox ?? null); setWindDown(earlier.calm ?? null);
    }
    const get = async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const response = await fetchRef.current(path, init, TODAY_LIMITS);
      if (!response.ok) throw new Error(`${path} failed with ${response.status}`);
      return (await response.json()) as T;
    };
    function settle<T>(request: Promise<T>, set: (value: Loadable<T>) => void) {
      if (!quiet) set(LOADING);
      request.then(
        (data) => { if (alive) set({ status: "ready", data }); },
        () => { if (alive && !quiet) set({ status: "error" }); },
      );
    }
    // One call carries everything Today shows. A part the server could not read is missing from it and shows as a gap or "Try again".
    const bundle = get<unknown>(TODAY_PATH).then(readBundle).then((b) => { if (userId) snapshot = { uid: userId, bundle: b }; return b; });
    const part = <T,>(read: (b: ReturnType<typeof readBundle>) => T | undefined) => bundle.then((b) => {
      const value = read(b);
      if (value === undefined) throw new Error("part missing");
      return value;
    });
    for (const slug of TILE_ORDER) settle(part((b) => b.trackers[slug]), (value) => setTrackers((current) => ({ ...current, [slug]: value })));
    settle(part((b) => b.visits), setVisits);
    settle(part((b) => b.brief), setBrief);
    bundle.then(
      (b) => { if (alive) { setProfile(b.profile ?? null); setLede(b.lede?.text ?? null); setChecked(b.checked || null); setNotice(b.notice ?? null); setOrbitQuestion(b.orbit?.question ?? null); setInbox(b.inbox ?? null); setWindDown(b.calm ?? null); } },
      () => { /* every part above shows its own error; the greeting and lede fall back to neutral */ },
    );
    get<{ last_update?: string | null; summary?: { last_update?: string } }>("/health/summary?last_only=true").then(
      (r) => { if (alive) setServerLastUpdate(r.last_update ?? r.summary?.last_update ?? null); },
      () => { /* the card falls back to what this browser saw */ },
    );
    return () => { alive = false; };
  }, [token, reloadKey, dataVersion, userId]);

  useEffect(() => {
    if (!userId && !authLoading) { snapshot = null; forgetLocalLogs(); }
  }, [userId, authLoading]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  // The ring's "Log your mood" opens that tile's choices and brings the tiles into view.
  const [lane, setLane] = useState<LogKind | null>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  const openLane = useCallback((kind: LogKind) => {
    setLane(kind);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.hasAttribute("data-paused");
    requestAnimationFrame(() => tilesRef.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }));
  }, []);

  // Bubbles came back after being unreachable: refetch everything instead of leaving error cards on screen.
  const seenReconnects = useRef(reconnects);
  useEffect(() => {
    if (seenReconnects.current === reconnects) return;
    seenReconnects.current = reconnects;
    reload();
  }, [reconnects, reload]);

  if (!isSupabaseConfigured) {
    return (
      <Shell>
        <div role="alert" className="max-w-md rounded-[24px] border border-line bg-surface p-6">
          <h1 className="m-0 font-display text-2xl font-semibold">Bubbles isn&apos;t configured yet</h1>
          <p className="m-0 mt-2 text-[0.9375rem] text-ink-soft">
            Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to frontend/.env.local, then restart the app.
          </p>
        </div>
      </Shell>
    );
  }

  if (authLoading || !session) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-3">
          <LoadingBubbles label={authLoading ? "Getting your day ready…" : "Taking you to sign in…"} />
          {!authLoading && <Link href="/login" className="font-semibold text-bubbles-pink-ink">Go to sign in</Link>}
        </div>
      </Shell>
    );
  }

  // ── Derived view state (all from real responses, plus what was just logged or undone on this device) ──
  const now = new Date();
  const trackers = Object.fromEntries(TILE_ORDER.map((slug) => {
    const t = loaded[slug];
    return [slug, t.status === "ready" ? { status: "ready", data: trackerWithLocal(slug, t.data, now.getTime()) } : t];
  })) as typeof loaded;
  const signals = DAILY.flatMap((slug): SignalSummary[] => {
    const t = trackers[slug];
    return t.status === "ready" ? [summarizeSignal(slug, t.data.entries ?? [], now)] : [];
  });
  const cycle = showCycle && trackers.cycle.status === "ready" ? summarizeCycle(trackers.cycle.data, now) : null;
  const briefData = brief.status === "ready" ? brief.data : null;

  const items = buildTodayItems(signals, cycle, briefData?.actions ?? [], briefData?.state?.deviations);
  const comingVisits = visits.status === "ready" ? upcomingVisits(visits.data, now) : null;
  const rows = nextRows({
    items,
    coming: comingUpRows(cycle, comingVisits),
    windDown,
    orbitWaiting: orbitQuestion?.answered === false,
    wrappedYear: wrapped && !wrapped.seen ? wrapped.year : null,
  });
  const cards = inbox?.enabled ? withoutLede(inbox.items, lede) : [];

  const meals = trackers.nutrition;
  const lanes: LinkLane[] = [
    { kind: "nutrition", label: "Meals", href: "/nutrition?log=1", action: "Log", state: meals.status, value: meals.status === "ready" ? todayValueMeals(meals.data.entries, now) : null },
    ...(showCycle ? [{ kind: "cycle" as const, label: "Cycle", href: "/cycle", action: "Log period", state: trackers.cycle.status, value: cycle?.day ? `Day ${cycle.day}` : cycle?.value ?? null }] : []),
  ];
  const ring = buildRing({ sleep: trackers.sleep, hydration: trackers.hydration, mood: trackers.mood, activity: trackers.activity, nutrition: trackers.nutrition }, now);
  const ribbonState = RIBBON_KINDS.map((k) => trackers[k]);
  const days = ribbonDays(Object.fromEntries(RIBBON_KINDS.flatMap((k) => { const t = trackers[k]; return t.status === "ready" ? [[k, t.data.entries]] : []; })), now);

  // ponytail: no endpoint the dashboard reads exposes the user's current triage level (only /chat replies do),
  // and companion.safety_note is generic guidance, so the page stays GREEN. Feed `level` once the brief part of /today returns it.
  const safety: { level: SafetyLevel; reasons: string[] } = { level: "GREEN", reasons: [] };

  const name = (profile?.display_name ?? user?.display_name ?? "").trim().split(/\s+/)[0]?.slice(0, 40);
  const date = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="flex min-h-dvh flex-col bg-blush text-ink">
        <Header apiStatus={apiStatus} />
        <ApiAlert connectionError={connectionError} onRetry={checkApiHealth} />

        <main id="main" className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-4 px-4 pb-10 pt-4 sm:gap-6 sm:px-8 sm:pt-7">
          {safety.level !== "GREEN" && <SafetyBanner level={safety.level} reasons={safety.reasons} />}

          <header className="bubbles-rise">
            <p className="pearl-eyebrow">{date}{cycle?.day ? ` · Cycle day ${cycle.day}` : ""}</p>
            <h1 className="pearl-title today-title"><Spoken words={greetingWords(greeting(now), name)} /></h1>
            {/* Two lines are held for the lede while it loads, so the cards below don't jump when it arrives. */}
            {lede || brief.status === "loading" ? <div className="min-h-[109px]">{lede && <Lede>{lede}</Lede>}</div> : brief.status === "error" && trackers.sleep.status === "error" ? (
              <Lede>Bubbles couldn&apos;t load today. Your data is safe. <button type="button" onClick={reload} className="pearl-link">Try again</button></Lede>
            ) : null}
            {notice ? <InlineNote>{notice}</InlineNote> : null}
            {checked ? <InlineNote>{checked}</InlineNote> : null}
          </header>

          {/* The Life OS order. A phone reads: the ring, one sentence for the whole day, the tiles, the next thing, why today, the week.
              A wide screen puts the ring and the sentence beside the next thing, the tiles across the page, then why today beside the week. */}
          <div className="today-grid">
            <div className="today-main bubbles-rise">
              <DayRing ring={ring} onLog={openLane} />
              <QuickAdd />
              <HabitsToday />
              <DayLine />
            </div>
            <div ref={tilesRef} className="today-tiles bubbles-rise">
              <CheckIn trackers={trackers} links={lanes} title="Today" compact today open={lane} onOpen={setLane} />
            </div>
            <div className="today-side bubbles-stagger">
              <NextThing key={cards.map((i) => i.id).join("|")} cards={cards} rows={rows} />
              <MedsToday />
              <YearGoals />
            </div>
            <div className="today-why bubbles-stagger">
              <WhyToday />
            </div>
            <div className="today-week bubbles-stagger">
              <p className="-my-2 m-0 flex flex-wrap gap-x-5 px-1 text-body-sm font-semibold">
                <Link href="/symptoms?log=1" className="inline-flex min-h-[44px] items-center text-bubbles-pink-ink">Log a symptom</Link>
                <Link href="/companion" className="inline-flex min-h-[44px] items-center text-bubbles-pink-ink">Open Talk</Link>
              </p>
              <WeekPlan onToday />
              <Ribbon days={days} loading={ribbonState.some((t) => t.status === "loading")} partial={ribbonState.some((t) => t.status === "error")} />
            </div>
          </div>

          <LastUpdatedCard update={pickLastUpdate(lastUpdate, serverLastUpdate)} />

          <footer className="text-chip font-semibold leading-relaxed text-ink-soft">
            <p className="m-0">Patterns and guidance, not diagnoses. Missing data is a gap, never an all-clear.</p>
            {briefData?.companion?.safety_note && <p className="m-0 mt-1">{briefData.companion.safety_note}</p>}
          </footer>
        </main>

        <MobileNav />
      <FirstRunTour />
    </div>
  );
}
