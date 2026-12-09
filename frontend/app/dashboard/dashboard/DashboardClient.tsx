"use client";

import { isNativeApp } from "../../../lib/native";
import { AppHome } from "../../../components/AppHome";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiAlert } from "../../../components/Navigation";
import { MobileNav } from "../../../components/Navigation";
import { ScanRoot } from "../../../components/scan/Root";
import { ScanSheet } from "../../../components/scan/Surfaces";
import { chainsForWorld } from "../../../components/scan/world/chainState";
import { HomeWorld, type PanelDef } from "../world/HomeWorld";
import { AreaSheetBody, ChainSheetBody } from "../world/WorldSheets";
import { buildAreas, gapIds, readEvidence } from "../world/areas";
import { hrefFor, readOpen, type Open } from "../world/sheetState";
import { useWaterLog } from "../../lib/use-water-log";
import { useWrappedOpen } from "../../wrapped/useWrappedOpen";
import { useAuth, useApi, useExperience } from "../../../components/Providers";
import { LoadingBubbles } from "../../../components/hub/HubKit";
import { isSupabaseConfigured } from "../../../lib/supabase";
import { SafetyBanner, type SafetyLevel } from "./SafetyBanner";
import { ComingUp, WorthALook, comingUpRows } from "./TodaySections";
import { Row, Rows } from "../../../components/pearl";
import { type Nudge } from "../../lib/nutrients";
import { InsightSheetProvider } from "../../insights/InsightDetailSheet";
import { ForYou } from "./ForYou";
import { withoutLede, type Inbox } from "./inbox";
import { Shortcuts } from "./Shortcuts";
import type { Shortcut } from "./shortcuts";
import { LastUpdatedCard } from "./LastUpdatedCard";
import { WrappedLine } from "./WrappedLine";
import { pickLastUpdate } from "../../lib/data-sync";
import { buildWeekRecap } from "./recap";
import { TODAY_PATH, readBundle } from "./bundle";
import { buildPatterns, buildTodayItems, greeting, summarizeCycle, summarizeSignal, upcomingVisits, type SignalSummary } from "./today";
import type { IntelligenceBrief, LivingMapData, Loadable, ProfileData, SignalSlug, TrackerEntry, TrackerResponse, WeeklyInsights } from "./types";

// What sits behind a closed fold loads when the fold is opened, not with the Today screen.
const Patterns = dynamic(() => import("./TodayPatterns").then((m) => m.Patterns), { ssr: false });
const LivingSignalMap = dynamic(() => import("./LivingSignalMap").then((m) => m.LivingSignalMap), { ssr: false });
const WholeHealthCards = dynamic(() => import("./WholeHealthCards").then((m) => m.WholeHealthCards), { ssr: false });
const PartnerCard = dynamic(() => import("./WholeHealthCards").then((m) => m.PartnerCard), { ssr: false });
const NutrientNudges = dynamic(() => import("./NutrientNudges").then((m) => m.NutrientNudges), { ssr: false });
const BodyClockView = dynamic(() => import("../../../components/body-clock/BodyClock").then((m) => m.BodyClockView), { ssr: false });
const WeekRecapCard = dynamic(() => import("./WeekRecapCard").then((m) => m.WeekRecapCard), { ssr: false });

// Only brand-new accounts see the tour, so its code loads on demand instead of with the Today screen.
const FirstRunTour = dynamic(() => import("../../onboarding/FirstRunTour").then((m) => m.FirstRunTour), { ssr: false });


const PANEL_IDS = ["shortcuts", "foryou", "wrapped", "worth", "coming", "patterns", "week", "clock", "whole", "chat", "nudges", "last"] as const;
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
  const { connectionError, fetchBubbles, checkApiHealth, reconnects, dataVersion, lastUpdate } = useApi();
  const { experience } = useExperience();
  // the person's body decides what Today shows: no Cycle or Partner cards for a male body, no body-map card when the map is off
  const showCycle = experience?.cycleVisible !== false;
  const showBodyMap = experience?.bodyMap.visible !== false;
  const waterLog = useWaterLog();
  const wrapped = useWrappedOpen();
  const searchParams = useSearchParams();
  const open = useMemo(() => readOpen(searchParams, PANEL_IDS), [searchParams]);
  // Opening a place, a chain or a panel is a real step in the history, so Back closes it; arriving on the address directly closes by replacing it.
  const pushed = useRef(false);
  const go = useCallback((next: Open) => {
    pushed.current = true;
    router.push(hrefFor(next), { scroll: false });
  }, [router]);
  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      router.back();
    } else router.replace("/dashboard", { scroll: false });
  }, [router]);
  const [reloadKey, setReloadKey] = useState(0);
  const [evidence, setEvidence] = useState<ReturnType<typeof readEvidence>>([]);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [trackers, setTrackers] = useState(allLoading);
  const [visits, setVisits] = useState<Loadable<TrackerEntry[]>>(LOADING);
  const [brief, setBrief] = useState<Loadable<IntelligenceBrief>>(LOADING);
  const [weekly, setWeekly] = useState<Loadable<WeeklyInsights>>(LOADING);
  const [livingMap, setLivingMap] = useState<Loadable<LivingMapData>>(LOADING);
  const [nudges, setNudges] = useState<Nudge[]>([]);
  const [lede, setLede] = useState<string | null>(null);
  const [checked, setChecked] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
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
      if (earlier.weekly) setWeekly({ status: "ready", data: earlier.weekly });
      if (earlier.livingMap) setLivingMap({ status: "ready", data: earlier.livingMap });
      setNudges(earlier.nudges); setProfile(earlier.profile ?? null); setLede(earlier.lede?.text ?? null); setChecked(earlier.checked || null); setNotice(earlier.notice ?? null); setOrbitQuestion(earlier.orbit?.question ?? null); setInbox(earlier.inbox ?? null); setShortcuts(earlier.shortcuts); setWindDown(earlier.calm ?? null);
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
    settle(part((b) => b.weekly), setWeekly);
    settle(part((b) => b.livingMap), setLivingMap);
    bundle.then(
      (b) => { if (alive) { setNudges(b.nudges); setProfile(b.profile ?? null); setLede(b.lede?.text ?? null); setChecked(b.checked || null); setNotice(b.notice ?? null); setOrbitQuestion(b.orbit?.question ?? null); setInbox(b.inbox ?? null); setShortcuts(b.shortcuts); setWindDown(b.calm ?? null); } },
      () => { /* every part above shows its own error; the greeting and lede fall back to neutral */ },
    );
    get<{ last_update?: string | null; summary?: { last_update?: string } }>("/health/summary?last_only=true").then(
      (r) => { if (alive) setServerLastUpdate(r.last_update ?? r.summary?.last_update ?? null); },
      () => { /* the card falls back to what this browser saw */ },
    );
    // The links the world draws as chains: the learning loop's guesses and the associations that hold. A failure is no chains, never a made-up one.
    Promise.all([get<unknown>("/me/predictions").catch(() => null), get<unknown>("/wellness/associations?days=90").catch(() => null)]).then(
      ([predictions, associations]) => { if (alive) setEvidence(readEvidence(predictions, associations)); },
    );
    return () => { alive = false; };
  }, [token, reloadKey, dataVersion, userId]);

  useEffect(() => {
    if (!userId && !authLoading) snapshot = null;
  }, [userId, authLoading]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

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

  // ── Derived view state (all from real responses) ──
  const now = new Date();
  const signals = DAILY.flatMap((slug): SignalSummary[] => {
    const t = trackers[slug];
    return t.status === "ready" ? [summarizeSignal(slug, t.data.entries ?? [], now)] : [];
  });
  const cycle = showCycle && trackers.cycle.status === "ready" ? summarizeCycle(trackers.cycle.data, now) : null;
  const briefData = brief.status === "ready" ? brief.data : null;

  const items = buildTodayItems(signals, cycle, briefData?.actions ?? [], briefData?.state?.deviations);
  const comingVisits = visits.status === "ready" ? upcomingVisits(visits.data, now) : null;
  const nextUp = comingUpRows(cycle, comingVisits)[0];

  const patterns = buildPatterns(weekly.status === "ready" ? weekly.data.insights ?? [] : [], briefData?.state?.correlations?.items ?? []);
  const patternsState = weekly.status === "loading" || brief.status === "loading" ? "loading" : weekly.status === "error" && brief.status === "error" ? "error" : "ready";

  // ponytail: no endpoint the dashboard reads exposes the user's current triage level (only /chat replies do),
  // and companion.safety_note is generic guidance, so the page stays GREEN. Feed `level` once the brief part of /today returns it.
  const safety: { level: SafetyLevel; reasons: string[] } = { level: "GREEN", reasons: [] };

  const name = (profile?.display_name ?? user?.display_name ?? "").trim().split(/\s+/)[0]?.slice(0, 40);
  const date = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const areas = buildAreas({ signals, cycle, showCycle, visits: comingVisits, orbitWaiting: orbitQuestion?.answered === false, items });
  const chains = chainsForWorld(evidence, 10, gapIds(areas));
  const nameOf = (id: string) => areas.find((a) => a.id === id)?.label ?? id;
  const tripped = brief.status === "error" && trackers.sleep.status === "error";
  const feed = withoutLede(inbox?.enabled ? inbox.items : [], lede);
  const nowLine = pickLastUpdate(lastUpdate, serverLastUpdate);

  const hud = (
    <>
      <p className="sc-label">{date}{cycle?.day ? ` · Cycle day ${cycle.day}` : ""}</p>
      <h1>{name ? `${greeting(now)}, ${name}.` : `${greeting(now)}.`}</h1>
      {lede ? <p className="sc-hud-lede">{lede}</p> : tripped ? (
        <p className="sc-hud-lede">Bubbles couldn&apos;t load today. Your data is safe. <button type="button" onClick={reload} className="sc-link">Try again</button></p>
      ) : null}
      {notice ? <p>{notice}</p> : null}
      {checked ? <p>{checked}</p> : null}
    </>
  );

  // The quiet panels (plan section 4): everything Today used to stack on one page, one tap from the world. Their contents load when opened.
  const panelDefs: PanelDef[] = [
    ...(shortcuts.length > 0 ? [{ id: "shortcuts", label: "Saves you a tap", hint: String(shortcuts.length) }] : []),
    ...(feed.length > 0 ? [{ id: "foryou", label: "For you", hint: String(feed.length) }] : []),
    ...(wrapped && !wrapped.seen ? [{ id: "wrapped", label: `Wrapped ${wrapped.year}` }] : []),
    { id: "worth", label: "Worth a look", hint: items.length ? String(Math.min(3, items.length)) : undefined },
    { id: "coming", label: "Coming up" },
    { id: "patterns", label: "Patterns", hint: patternsState === "ready" && patterns.length ? String(patterns.length) : undefined },
    { id: "week", label: "Your week" },
    { id: "clock", label: "Body clock" },
    { id: "whole", label: "Whole health" },
    { id: "chat", label: "Picked up from chat" },
    ...(nudges.length > 0 ? [{ id: "nudges", label: "Blood test ideas", hint: String(nudges.length) }] : []),
    ...(nowLine ? [{ id: "last", label: "Last updated" }] : []),
  ];

  const sheetTitle = (o: Open): string =>
    o.kind === "area" ? nameOf(o.id) : o.kind === "link" ? `${nameOf(o.a)} and ${nameOf(o.b)}` : panelDefs.find((x) => x.id === o.id)?.label ?? "Today";

  const panelBody = (id: string): ReactNode => {
    switch (id) {
      case "shortcuts": return <Shortcuts items={shortcuts} />;
      case "foryou": return <ForYou key={feed.map((i) => i.id).join("|")} items={feed} />;
      case "wrapped": return <WrappedLine />;
      case "worth": return (
        <>
          <WorthALook items={items} onAddWater={waterLog.add} waterBusy={waterLog.busy} />
          <Rows>
            {windDown && <Row label={windDown.label} value={windDown.value} href={windDown.href} />}
            {nextUp && <Row label="Coming up" value={`${nextUp.label}, ${nextUp.value}`} href={nextUp.href} />}
            <Row label="Orbit" value={orbitQuestion?.answered === false ? "Today's question is waiting" : undefined} href="/orbit" />
          </Rows>
          {waterLog.status && <p role="status" className="pearl-note">{waterLog.status.text}</p>}
        </>
      );
      case "coming": return (
        <ComingUp
          cycle={cycle}
          visits={visits.status === "ready" ? upcomingVisits(visits.data, now) : visits.status === "error" ? null : []}
          loading={visits.status === "loading" || trackers.cycle.status === "loading"}
          failed={visits.status === "error" || trackers.cycle.status === "error"}
        />
      );
      case "patterns": return (
        <Patterns state={patternsState} items={patterns} note={weekly.status === "error" && brief.status !== "error" ? "Weekly insights couldn't load right now." : undefined} onRetry={reload} />
      );
      case "week": return <WeekRecapCard state={weekly.status} recap={weekly.status === "ready" ? buildWeekRecap(weekly.data) : null} onRetry={reload} />;
      case "clock": return <BodyClockView bare />;
      case "whole": return (
        <>
          <WholeHealthCards cycle={showCycle} />
          {showCycle && <PartnerCard />}
        </>
      );
      case "chat": return <LivingSignalMap state={livingMap.status} map={livingMap.status === "ready" ? livingMap.data : null} onRetry={reload} />;
      case "nudges": return <NutrientNudges items={nudges} />;
      case "last": return <LastUpdatedCard update={nowLine} />;
      default: return null;
    }
  };

  const openArea = open?.kind === "area" ? areas.find((a) => a.id === open.id) : undefined;
  const openChain = open?.kind === "link" ? chains.find((c) => (c.a === open.a && c.b === open.b) || (c.a === open.b && c.b === open.a)) : undefined;

  return (
    <ScanRoot>
      <ApiAlert connectionError={connectionError} onRetry={checkApiHealth} />
      <InsightSheetProvider>
        <HomeWorld
          areas={areas}
          chains={chains}
          withBody={showBodyMap}
          bodyMapLink={showBodyMap && !isNativeApp}
          hud={hud}
          panels={panelDefs}
          focus={open?.kind === "area" ? open.id : null}
          onOpenArea={(id) => go({ kind: "area", id })}
          onOpenChain={(a, b) => go({ kind: "link", a, b })}
          onOpenPanel={(id) => go({ kind: "panel", id })}
          loading={trackers.sleep.status === "loading" && brief.status === "loading"}
          above={
            <>
              {safety.level !== "GREEN" && <SafetyBanner level={safety.level} reasons={safety.reasons} />}
              {isNativeApp && <AppHome />}
            </>
          }
        />
        <ScanSheet open={open !== null} onClose={close} title={open ? sheetTitle(open) : ""}>
          {openArea && <AreaSheetBody area={openArea} chains={chains} nameOf={nameOf} onOpenChain={(a, b) => go({ kind: "link", a, b })} />}
          {open?.kind === "link" && openChain && <ChainSheetBody chain={openChain} nameOf={nameOf} />}
          {open?.kind === "link" && !openChain && <p className="sc-fine">This link is not drawn right now. See Patterns for everything Bubbles has found.</p>}
          {open?.kind === "panel" && (
            <div className="sc-paper"><div className="pearl-page wide" style={{ padding: 0, margin: 0, maxWidth: "none" }}>{panelBody(open.id)}</div></div>
          )}
        </ScanSheet>
      </InsightSheetProvider>

      <footer className="sc-foot">
        <p>Patterns and guidance, not diagnoses. Missing data is a gap, never an all-clear.</p>
        {briefData?.companion?.safety_note && <p>{briefData.companion.safety_note}</p>}
      </footer>

      <MobileNav />
      <FirstRunTour />
    </ScanRoot>
  );
}
