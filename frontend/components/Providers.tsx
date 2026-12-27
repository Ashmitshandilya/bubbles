"use client";

import { LIVE_REFRESH_MS, announceChange, describeWrite, listenForChanges, readLastUpdate, shouldRefreshOnResume, type LastUpdate } from "../app/lib/data-sync";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isSupabaseConfigured, supabase, uiPreview } from "../lib/supabase";
import { needsSecondStep } from "../lib/mfa";
import {
  classifyFailure, createReconnectLoop, databaseStatusOf, failureFromError, mayReplayAfterTimeout, parseHealth, probeRetryDelay,
  shareInFlight, type DatabaseStatus, type HealthPayload,
} from "../app/lib/connection";
import { createApiCache } from "../app/lib/api-cache";
import { redeemPending } from "../app/lib/invite";
import { gateDecision, needsProviders, readExperience, readSetupState, type Experience, type SetupState } from "../app/lib/experience";
import { ackStore, flushAcknowledgement } from "../app/lib/acknowledgement";
import { CLIENT_KEY_HEADER, clearQueue, hasRoom, indexedQueueStore, isQueueable, liveItems, newClientKey, type QueuedWrite } from "../app/lib/offline-queue";
import { flushQueue, type FlushResult, type ReplayOutcome } from "../app/lib/offline-sync";
import { registerOfflineShell } from "../app/lib/offline-shell";
import { releaseTappedLink } from "../app/lib/tap-release";
import { BubblesMascot } from "./BubblesMascot";
import { AppLockProvider } from "./AppLock";


type User = {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string;
};

type Session = {
  access_token: string;
  user: {
    id: string;
    email: string | undefined;
    user_metadata: {
      display_name?: string;
    };
    created_at: string;
    /** Changes with each password or link sign-in, not with a token refresh (the app lock reads it). */
    last_sign_in_at?: string;
  } | null;
};

type AuthContextType = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Mounted once in the root layout (AppProviders) so a move between pages keeps the sign-in, the API probe and the setup check
 * instead of redoing them. The per-page <AuthProvider>/<ApiProvider> wrappers stay and become pass-throughs when one is already above.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  if (useContext(AuthContext)) return <>{children}</>;
  return <AuthProviderOwn>{children}</AuthProviderOwn>;
}

function AuthProviderOwn({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  async function refreshSession() {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      setSession({
        access_token: session.access_token,
        user: session.user ? {
          id: session.user.id,
          email: session.user.email ?? "",
          user_metadata: session.user.user_metadata,
          created_at: session.user.created_at,
          last_sign_in_at: session.user.last_sign_in_at,
        } : null,
      });
      if (session.user) {
        setUser({
          id: session.user.id,
          email: session.user.email ?? "",
          display_name: session.user.user_metadata?.display_name ?? null,
          created_at: session.user.created_at,
        });
      } else {
        setUser(null);
      }
    } else {
      setSession(null);
      setUser(null);
    }
    setLoading(false);
  }

  useEffect(() => {
    let mounted = true;
    let subscription: { unsubscribe: () => void } | null = null;

    async function initializeAuth() {
      if (uiPreview) {   // dev-only: a fixed demo person, no Supabase (see lib/supabase.ts)
        const created_at = "2026-08-01T09:00:00.000Z";
        setSession({ access_token: "preview", user: { id: "preview-user", email: "sushu@example.test", user_metadata: { display_name: "Sushu" }, created_at } });
        setUser({ id: "preview-user", email: "sushu@example.test", display_name: "Sushu", created_at });
        if (mounted) setLoading(false);
        return;
      }
      if (!isSupabaseConfigured) {
        if (mounted) setLoading(false);
        return;
      }

      await refreshSession();

      // A password-only session on an account that turned on two-step sign-in cannot use the API: send the person to the code step
      // instead of letting every call fail with "session expired".
      try {
        const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (mounted && needsSecondStep(level)) {
          router.replace("/login?mfa=1");
          return;
        }
      } catch {
        /* no readable level: carry on, the API will say if a code is needed */
      }

      const { data } = await supabase.auth.onAuthStateChange(async (_event, s) => {
        if (!mounted) return;

        if (s) {
          setSession({
            access_token: s.access_token,
            user: s.user ? {
              id: s.user.id,
              email: s.user.email ?? "",
              user_metadata: s.user.user_metadata,
              created_at: s.user.created_at,
              last_sign_in_at: s.user.last_sign_in_at,
            } : null,
          });
          if (s.user) {
            setUser({
              id: s.user.id,
              email: s.user.email ?? "",
              display_name: s.user.user_metadata?.display_name ?? null,
              created_at: s.user.created_at,
            });
          } else {
            setUser(null);
            router.push("/login");
          }
        } else {
          setSession(null);
          setUser(null);
          router.push("/login");
        }
        setLoading(false);
      });

      subscription = data.subscription;
    }

    initializeAuth();

    return () => {
      mounted = false;
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, [router]);

  async function signOut() {
    apiCache.clear();
    if (queueStore) await clearQueue(queueStore).catch(() => undefined);
    resetExperience();
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

const PROXY_PATH = "/bubbles-api";

/**
 * The website's own route to the API answered 502/503/504: the API behind it is not up yet, which is not "the server is
 * up". A 504 may mean the request already ran, so only reads are tried again on the direct address.
 */
function isGatewayMiss(baseUrl: string, status: number, method?: string): boolean {
  if (!baseUrl.endsWith(PROXY_PATH)) return false;
  return status === 502 || status === 503 || (status === 504 && mayReplayAfterTimeout(method));
}

// API base URLs to try, in order: the website's own route, the configured URL, its localhost twin, and
// (in the browser on a LAN address) the same host on port 8000.
function getApiUrls(): string[] {
  const configured = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
  const urls = new Set<string>();
  // The website reaches the API through its own address first (see rewrites in next.config.ts); plain-http local
  // development calls the configured address directly.
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    urls.add(`${window.location.origin}${PROXY_PATH}`);
  }
  urls.add(configured);
  if (configured === "http://127.0.0.1:8000" || configured === "http://localhost:8000") {
    urls.add("http://localhost:8000");
    urls.add("http://127.0.0.1:8000");
  }
  if (typeof window !== "undefined") {
    const { hostname } = window.location;
    if (hostname !== "localhost" && hostname !== "127.0.0.1") urls.add(`http://${hostname}:8000`);
  }
  return Array.from(urls);
}

/** The API addresses worth trying from this page (an https page cannot call plain-http addresses). */
function candidateUrls(): string[] {
  return getApiUrls().filter((url) => {
    if (typeof window === "undefined") return true;
    return !(window.location.protocol === "https:" && url.startsWith("http://"));
  });
}

/**
 * True when some API address answers a no-cors request: the server is up and only the browser's CORS check failed.
 * (An opaque response resolves; a stopped server rejects.)
 */
async function answersDespiteCors(): Promise<boolean> {
  // Only direct addresses count: the website's own route always "answers", even when the API behind it is down.
  for (const url of candidateUrls().filter((candidate) => !candidate.endsWith(PROXY_PATH))) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    try {
      await fetch(`${url}/health`, { mode: "no-cors", cache: "no-store", signal: controller.signal });
      return true;
    } catch {
      // try the next address
    } finally {
      window.clearTimeout(timer);
    }
  }
  return false;
}

/**
 * Per-call limits. The defaults (15 seconds, one retry) apply to every caller that passes none.
 * `read: true` says a POST only carries a question (a window, a concern) and changes nothing: it is cached like a GET (keyed by its
 * body), does not empty the read cache and never announces a change. Only the caller can say so; it is never guessed from the path.
 */
type FetchBubblesOptions = { timeoutMs?: number; retries?: number; read?: boolean };

/** /health is a cheap probe: one attempt, a short timeout. It must not hold the offline banner up for 30 seconds. */
const HEALTH_LIMITS: FetchBubblesOptions = { timeoutMs: 8000, retries: 0 };
/** The very first /health after load may hit a sleeping free-plan host (up to about a minute to start). */
const FIRST_HEALTH_LIMITS: FetchBubblesOptions = { timeoutMs: 65000, retries: 0 };
/** Show "waking up" instead of nothing once the first probe has been quiet this long. */
const WAKING_AFTER_MS = 5000;
/** A /health answer this recent is not asked for again when the session arrives right after the page opens. */
const RECENT_PROBE_MS = 30_000;

type ApiContextType = {
  apiStatus: "checking" | "online" | "offline";
  connectionError: string | null;
  fetchBubbles: (path: string, options?: RequestInit, limits?: FetchBubblesOptions) => Promise<Response>;
  checkApiHealth: () => Promise<void>;
  /** The parsed GET /health payload, or null before the first answer / when the answer was not a Bubbles payload. */
  health: HealthPayload | null;
  /** "permission_denied" means compatibility mode: the app works, the database needs a one-time grant. */
  databaseStatus: DatabaseStatus;
  /** Epoch ms of the next automatic reconnect attempt while offline; null otherwise (or while the tab is hidden). */
  nextRetryAt: number | null;
  /** The first /health is slow (the host is starting up); not an error. */
  waking: boolean;
  /** A reconnect probe is in flight. */
  retrying: boolean;
  /** Counts offline-to-online transitions; data hooks reload failed queries when it changes. */
  reconnects: number;
  /** Bumps whenever the person's record changes (a save here, or in another tab). Data hooks refetch when it changes. */
  dataVersion: number;
  /** The newest change this browser knows of, or null. */
  lastUpdate: LastUpdate | null;
  /** Logs made without signal that wait on this device to be sent. */
  waitingToSync: number;
  /** Waiting logs the server refused for good; they were removed, and the person is told. */
  refusedToSync: number;
};

/** Short cache for repeated reads (rules in app/lib/api-cache.ts). One per tab; emptied on sign-out and user change. */
const apiCache = createApiCache();
/** Logs made without signal (app/lib/offline-queue.ts). Null on the server and where the browser has no IndexedDB. */
const queueStore = indexedQueueStore();

/** The answer given to a tracker log that was saved on this device instead of being sent. Its key is the one it will be sent with. */
function queuedResponse(key: string): Response {
  return new Response(JSON.stringify({ status: "queued", key }), { status: 202, headers: { "Content-Type": "application/json" } });
}

/** A failure with no answer from the server (offline, a timeout, or a dropped connection): the log is queued, not lost. */
function isNetworkFailure(error: unknown): boolean {
  const e = error as { networkError?: boolean; timedOut?: boolean } | null;
  return Boolean(e && (e.networkError || e.timedOut));
}

/** Keeps a waiting log for a later try when the server is busy or the sign-in is stale; any other refusal will never succeed. */
function replayOutcomeFor(status: number): ReplayOutcome {
  return status === 401 || status === 403 || status === 408 || status === 429 || status >= 500 ? "later" : "rejected";
}

const ApiContext = createContext<ApiContextType | undefined>(undefined);

export function ApiProvider({ children }: { children: ReactNode }) {
  if (useContext(ApiContext)) return <>{children}</>;
  return <ApiProviderOwn>{children}</ApiProviderOwn>;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  useEffect(() => {
    document.addEventListener("click", releaseTappedLink, true);
    return () => document.removeEventListener("click", releaseTappedLink, true);
  }, []);
  if (!needsProviders(pathname)) return <>{children}</>;
  return <AuthProvider><ApiProvider>{children}</ApiProvider></AuthProvider>;
}

function ApiProviderOwn({ children }: { children: ReactNode }) {
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [nextRetryAt, setNextRetryAt] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [reconnects, setReconnects] = useState(0);
  const [dataVersion, setDataVersion] = useState(0);
  const [lastUpdate, setLastUpdate] = useState<LastUpdate | null>(null);
  const [waitingToSync, setWaitingToSync] = useState(0);
  const [refusedToSync, setRefusedToSync] = useState(0);
  const [waking, setWaking] = useState(false);
  const syncing = useRef<Promise<FlushResult> | null>(null);
  const firstProbeDone = useRef(false);
  const lastProbeOkAt = useRef(0);
  const wasWaking = useRef(false);
  // The latest probe (set below) and the one in flight, so many failed calls at once share one /health check.
  const probeRef = useRef<() => Promise<boolean>>(async () => false);
  const probing = useRef<Promise<boolean> | null>(null);
  // Read inside the probe: the long "waking up" retry is for a host that was up and fell asleep, not for every reconnect attempt while offline.
  const statusRef = useRef(apiStatus);
  useEffect(() => {
    statusRef.current = apiStatus;
  }, [apiStatus]);
  const { session, signOut, loading: authLoading } = useAuth();
  // A page can ask before the saved sign-in has been read (a child's effect runs before its provider's). Such a call waits, instead of
  // going out unsigned and coming back as "Missing Authorization header". /health needs no sign-in and never waits.
  const [signIn] = useState(() => {
    let known = () => {};
    const ready = new Promise<void>((resolve) => { known = resolve; });
    return { ready, known };
  });
  const tokenRef = useRef(session?.access_token);
  useEffect(() => {
    tokenRef.current = session?.access_token;
    if (!authLoading) signIn.known();
  }, [authLoading, session, signIn]);

  const rawFetch = useCallback(async (path: string, options: RequestInit = {}, limits: FetchBubblesOptions = {}) => {
    const { timeoutMs = 15000, retries = 1 } = limits;
    // A caller that asked for a custom timeout expects a slow answer, so running out of time says nothing about
    // whether the backend is reachable; it must not flip the whole app offline.
    const slowCall = limits.timeoutMs !== undefined;
    let lastError: unknown = null;
    const candidates = candidateUrls();

    if (candidates.length === 0) {
      setApiStatus("offline");
      const error = Object.assign(
        new Error("Bubbles' address uses plain http while this page is on https, so the browser blocked it. Set NEXT_PUBLIC_API_URL to an https address."),
        { timedOut: false, networkError: true },
      );
      setConnectionError(error.message);
      throw error;
    }

    if (path !== "/health") await signIn.ready;
    const token = session?.access_token ?? tokenRef.current;

    candidateLoop: for (const baseUrl of candidates) {
      for (let attempt = 0; attempt <= retries; attempt += 1) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await fetch(`${baseUrl}${path}`, {
            ...options,
            signal: controller.signal,
            cache: "no-store",
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              "Content-Type": "application/json",
              // the user's clock, so "today" is their day and not UTC (the backend ignores a missing/invalid value)
              "X-Tz-Offset-Minutes": String(-new Date().getTimezoneOffset()),
              ...options.headers,
            },
          });
          // The website's own route answered but the API behind it did not (a cold host): try the direct address next.
          if (isGatewayMiss(baseUrl, response.status, options.method) && baseUrl !== candidates[candidates.length - 1]) {
            lastError = new TypeError(`The API did not answer (${response.status}).`);
            break;
          }
          setApiStatus("online");
          setConnectionError(null);
          return response;
        } catch (error) {
          lastError = error;
          // retries: 0 means "at most once", and a save is never sent twice: after a timeout the server may still be
          // working on the request, so neither another attempt nor the twin host may replay it.
          if (error instanceof DOMException && error.name === "AbortError" && (retries === 0 || !mayReplayAfterTimeout(options.method))) {
            break candidateLoop;
          }
          if (attempt < retries) {
            await new Promise((resolve) => window.setTimeout(resolve, 500));
          }
        } finally {
          window.clearTimeout(timeout);
        }
      }
    }

    const timedOut = lastError instanceof DOMException && lastError.name === "AbortError";
    // Only a rejected fetch lands here (an HTTP status returns above), so this is "no answer", never "bad answer".
    // A browser reports CORS refusal and a stopped server alike, so ask the server whether it is actually up.
    const corsOrigin = !timedOut && (await answersDespiteCors()) ? window.location.origin : undefined;
    const message = classifyFailure({ timedOut, networkError: !timedOut, corsOrigin }).message;
    // Until the first /health has answered, a slow or failed call says nothing yet: the probe decides offline.
    // After that one failed call is no proof either (a slow endpoint on a slow host), so ask /health to decide.
    if (!(timedOut && slowCall) && firstProbeDone.current && path !== "/health") {
      void shareInFlight(probing, () => probeRef.current());
    }
    throw Object.assign(new Error(message), { timedOut, networkError: !timedOut, corsOrigin });
  }, [session, signIn]);

  /** rawFetch behind the short read cache: revisiting a screen is instant and identical reads in flight are shared. */
  const uid = session?.user?.id ?? null;
  /** Saves one waiting log on this device. False when the queue is full (the caller then reports the failure as before). */
  const queueWrite = useCallback(async (item: QueuedWrite): Promise<boolean> => {
    if (!queueStore) return false;
    const stored = await queueStore.list();
    const now = Date.now();
    if (!hasRoom(stored, now)) return false;
    await queueStore.put(item);
    setWaitingToSync(liveItems([...stored, item], now).filter((queued) => queued.uid === item.uid).length);
    return true;
  }, []);

  /** Sends this person's waiting logs in order. Only one run at a time; a run stops at the first log that cannot go yet. */
  const syncQueue = useCallback(async () => {
    if (!queueStore || !uid) return;
    const result = await shareInFlight(syncing, () =>
      flushQueue(queueStore, uid, Date.now(), async (item) => {
        try {
          const response = await rawFetch(item.path, { method: "POST", body: item.body, headers: { [CLIENT_KEY_HEADER]: item.key } }, { retries: 0, timeoutMs: 15000 });
          return response.ok ? "sent" : replayOutcomeFor(response.status);
        } catch {
          return "later";
        }
      }),
    ).catch(() => null);
    if (!result) return;
    setWaitingToSync(result.waiting);
    if (result.rejected > 0) setRefusedToSync((n) => n + result.rejected);
    if (result.sent > 0) {
      apiCache.clear();
      const update = { label: "Waiting logs saved", at: Date.now() };
      announceChange(uid, update);
      setLastUpdate(update);
      setDataVersion((n) => n + 1);
    }
  }, [uid, rawFetch]);

  const fetchBubbles = useCallback(
    async (path: string, options: RequestInit = {}, limits: FetchBubblesOptions = {}) => {
      // A read by POST is cached only when its body is plain text (the cache key); any other body is treated as a write.
      const read = limits.read && (options.body == null || typeof options.body === "string") ? { body: options.body ?? undefined } : undefined;
      // A tracker log gets a key chosen here, sent with every try: if its answer is lost and the log is replayed later, the server
      // answers with the first save and does not save it twice (backend/health_logs.py).
      const key = !read && uid && queueStore && isQueueable(options.method, path) && typeof options.body === "string" ? newClientKey() : null;
      const send = () => rawFetch(path, key ? { ...options, headers: { ...(options.headers as Record<string, string> | undefined), [CLIENT_KEY_HEADER]: key } } : options, limits);
      let response: Response;
      try {
        if (key && typeof navigator !== "undefined" && !navigator.onLine) throw Object.assign(new Error("offline"), { networkError: true });
        response = await apiCache.fetch(uid, path, options.method || "GET", send, read);
      } catch (error) {
        if (!key || !uid || !isNetworkFailure(error) || !(await queueWrite({ key, uid, path, body: options.body as string, queuedAt: Date.now() }))) throw error;
        void syncQueue();
        return queuedResponse(key);
      }
      // A saved change: every open screen of this person (and other tabs) refetches, and the Today card remembers it.
      const label = response.ok && !read ? describeWrite(path, options.method) : null;
      if (label) {
        const update = { label, at: Date.now() };
        announceChange(uid, update);
        setLastUpdate(update);
        setDataVersion((n) => n + 1);
      }
      return response;
    },
    [rawFetch, uid, queueWrite, syncQueue],
  );

  // Waiting logs: count the ones this person has on this device, and send them whenever Bubbles answers again.
  useEffect(() => {
    setRefusedToSync(0);
    if (!queueStore || !uid) {
      setWaitingToSync(0);
      return;
    }
    let current = true;
    queueStore.list().then((items) => {
      if (current) setWaitingToSync(liveItems(items, Date.now()).filter((queued) => queued.uid === uid).length);
    }).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [uid]);

  useEffect(() => {
    if (apiStatus === "online") void syncQueue();
  }, [apiStatus, reconnects, syncQueue]);

  useEffect(() => {
    registerOfflineShell(process.env.NODE_ENV === "production");
  }, []);

  // Start from what this browser remembered, and follow changes made in other tabs.
  useEffect(() => {
    setLastUpdate(readLastUpdate(uid));
    return listenForChanges(uid, (update) => {
      apiCache.clear();
      setLastUpdate(update);
      setDataVersion((n) => n + 1);
    });
  }, [uid]);

  // Live: while the app is open and visible it asks again every few minutes, and at once when it is seen again after a while or the
  // network returns, so a change made on another device (or in the other app) appears without a reload.
  useEffect(() => {
    if (!uid || typeof document === "undefined") return;
    let hiddenSince: number | null = document.hidden ? Date.now() : null;
    const refresh = () => {
      if (document.hidden || !navigator.onLine) return;
      apiCache.clear();
      setDataVersion((n) => n + 1);
    };
    const onVisibility = () => {
      if (document.hidden) {
        hiddenSince = Date.now();
        return;
      }
      if (shouldRefreshOnResume(hiddenSince)) refresh();
      hiddenSince = null;
    };
    const timer = window.setInterval(refresh, LIVE_REFRESH_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", refresh);
    };
  }, [uid]);

  /** Any HTTP answer means the server is up (even a 5xx); only a rejected request means offline. */
  const probe = useCallback(async (): Promise<boolean> => {
    const first = !firstProbeDone.current;
    const startedAt = Date.now();
    const wakeTimer = first
      ? window.setTimeout(() => {
          wasWaking.current = true;
          setWaking(true);
        }, WAKING_AFTER_MS)
      : undefined;
    const askHealth = async (): Promise<Response> => {
      try {
        return await fetchBubbles("/health", {}, first ? FIRST_HEALTH_LIMITS : HEALTH_LIMITS);
      } catch (error) {
        // No answer yet (a waking host's proxy refuses within milliseconds): keep saying "waking up" and retry
        // for the whole wake window before declaring the app offline.
        const delay = probeRetryDelay(failureFromError(error), {
          elapsedMs: Date.now() - startedAt,
          canRetry: navigator.onLine && candidateUrls().length > 0,
        });
        if (delay !== null) {
          wasWaking.current = true;
          setWaking(true);
          await new Promise((resolve) => window.setTimeout(resolve, delay));
          return askHealth();
        }
        // A later probe running out of time usually means the host fell asleep: show "waking up" and wait once, longer.
        if (first || !failureFromError(error).timedOut || statusRef.current === "offline") throw error;
        wasWaking.current = true;
        setWaking(true);
        setApiStatus("checking");
        return fetchBubbles("/health", {}, FIRST_HEALTH_LIMITS);
      }
    };
    try {
      const response = await askHealth();
      setHealth(parseHealth(await response.json().catch(() => null)));
      lastProbeOkAt.current = Date.now();
      // Calls that ran while the host slept failed quietly; tell the data hooks to load again.
      if (wasWaking.current) setReconnects((n) => n + 1);
      return true;
    } catch (error) {
      setApiStatus("offline");
      setConnectionError(classifyFailure(failureFromError(error)).message);
      return false;
    } finally {
      window.clearTimeout(wakeTimer);
      firstProbeDone.current = true;
      wasWaking.current = false;
      setWaking(false);
    }
  }, [fetchBubbles]);

  const checkApiHealth = useCallback(async () => {
    await probe();
  }, [probe]);

  useEffect(() => {
    probeRef.current = probe;
  }, [probe]);

  // Check on mount and whenever the session changes. The session arrives just after mount, which changes `probe` once: a probe that
  // answered a moment ago is not asked again (it was a second /health on every page load).
  useEffect(() => {
    if (firstProbeDone.current && statusRef.current === "online" && Date.now() - lastProbeOkAt.current < RECENT_PROBE_MS) return;
    void probe();
  }, [probe]);

  // While offline, poll /health (4s, backing off to 15s). Stops when online, pauses while the tab is hidden
  // (resuming at once when it returns), and cleans up on unmount.
  useEffect(() => {
    if (apiStatus !== "offline") return;
    const loop = createReconnectLoop({
      probe: () => shareInFlight(probing, () => probeRef.current()),
      isHidden: () => document.hidden,
      onNextAttempt: setNextRetryAt,
      onProbing: setRetrying,
    });
    const onVisibility = () => loop.visibilityChanged();
    document.addEventListener("visibilitychange", onVisibility);
    loop.start();
    return () => {
      loop.stop();
      document.removeEventListener("visibilitychange", onVisibility);
      setNextRetryAt(null);
      setRetrying(false);
    };
  }, [apiStatus]);

  const previousStatus = useRef(apiStatus);
  useEffect(() => {
    if (previousStatus.current === "offline" && apiStatus === "online") setReconnects((n) => n + 1);
    previousStatus.current = apiStatus;
  }, [apiStatus]);

  return (
    <ApiContext.Provider
      value={{
        apiStatus, connectionError, fetchBubbles, checkApiHealth, health, databaseStatus: databaseStatusOf(health),
        nextRetryAt, retrying, reconnects, waking, dataVersion, lastUpdate, waitingToSync, refusedToSync,
      }}
    >
      <ExperienceProvider>
        <AppLockProvider fetchBubbles={fetchBubbles} signedIn={uid !== null} epoch={session?.user?.last_sign_in_at ?? null} signOut={signOut}>
          {children}
        </AppLockProvider>
      </ExperienceProvider>
    </ApiContext.Provider>
  );
}

/* ── First-run setup: the gate and what the person's answers decided ──────────────────────────────────────────────── */

type SetupLoad = SetupState | "loading" | "error";
type ExperienceContextType = { experience: Experience | null; setup: SetupLoad; refresh: () => Promise<void> };

const ExperienceContext = createContext<ExperienceContextType | undefined>(undefined);
/** Kept across page navigations (each page mounts its own providers), per person, and re-read every few minutes. */
let experienceCache: { uid: string; setup: SetupState; experience: Experience | null; at: number } | null = null;
const EXPERIENCE_TTL_MS = 5 * 60_000;

// The last read is also kept in this tab's sessionStorage (gone when the tab closes, and on sign-out), so a reload or a new page passes the
// setup gate at once instead of showing "Opening Bubbles…" while two reads go to the server. A fresh read always follows behind it.
const EXPERIENCE_STORE_KEY = "bubbles.experience";

function storedExperience(uid: string): typeof experienceCache {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(EXPERIENCE_STORE_KEY) ?? "null") as { uid?: unknown; setup?: unknown; raw?: unknown } | null;
    const setup = readSetupState(saved?.setup);
    if (!saved || saved.uid !== uid || !setup) return null;
    return { uid, setup, experience: readExperience(saved.raw), at: 0 };   // at 0: shown at once, read again straight away
  } catch {
    return null;
  }
}

function storeExperience(uid: string, setup: unknown, raw: unknown) {
  try {
    window.sessionStorage.setItem(EXPERIENCE_STORE_KEY, JSON.stringify({ uid, setup, raw }));
  } catch {
    /* private mode or full: the in-memory copy still works */
  }
}

/** Forget what was read: the next read asks the server again (after finishing or changing the setup, and on sign-out). */
export function resetExperience() {
  experienceCache = null;
  try {
    window.sessionStorage.removeItem(EXPERIENCE_STORE_KEY);
  } catch {
    /* nothing kept */
  }
}

function ExperienceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { fetchBubbles, waking } = useApi();
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const uid = session?.user?.id ?? null;
  const cached = uid ? (experienceCache?.uid === uid ? experienceCache : typeof window !== "undefined" ? storedExperience(uid) : null) : null;
  const [setup, setSetup] = useState<SetupLoad>(cached ? cached.setup : "loading");
  const [experience, setExperience] = useState<Experience | null>(cached?.experience ?? null);

  const load = useCallback(async () => {
    if (!uid) return;
    try {
      // Both reads at once: the profile is only used when setup is complete, but waiting for one before asking for the other doubled the wait.
      const [stateResponse, experienceResponse] = await Promise.all([fetchBubbles("/onboarding/state"), fetchBubbles("/experience").catch(() => null)]);
      if (!stateResponse.ok) throw new Error("state");
      const rawState = await stateResponse.json();
      const state = readSetupState(rawState);
      if (!state) throw new Error("state");
      let profile: Experience | null = null;
      let raw: unknown = null;
      if (state.complete && experienceResponse?.ok) {
        raw = ((await experienceResponse.json()) as { experience?: unknown })?.experience;
        profile = readExperience(raw);
      }
      experienceCache = { uid, setup: state, experience: profile, at: Date.now() };
      storeExperience(uid, rawState, raw);
      setSetup(state);
      setExperience(profile);
    } catch {
      setSetup((current) => (current === "loading" ? "error" : current));   // a failed check never locks anyone out
    }
  }, [uid, fetchBubbles]);

  useEffect(() => {
    if (!uid) return;
    // Signed in after the first render (the usual case on a reload): show this tab's last read while the fresh one is on its way.
    if (experienceCache?.uid !== uid) {
      const stored = storedExperience(uid);
      if (stored) {
        experienceCache = stored;
        setSetup((current) => (current === "loading" ? stored.setup : current));
        setExperience((current) => current ?? stored.experience);
      }
    }
    const fresh = experienceCache && experienceCache.uid === uid && Date.now() - experienceCache.at < EXPERIENCE_TTL_MS;
    if (!fresh) void load();
  }, [uid, load]);

  // A sign-up acknowledgement made before this account could call the server is recorded now (once; kept for the next try if it fails).
  useEffect(() => {
    if (!uid) return;
    void flushAcknowledgement(ackStore(), async (version) => (await fetchBubbles("/consents/acknowledgements", { method: "POST", body: JSON.stringify({ version }) })).ok);
  }, [uid, fetchBubbles]);

  // A friend's link opened before this account existed is counted now, once (nothing about the new person is sent: only the link's code).
  useEffect(() => {
    if (!uid) return;
    void redeemPending(window.localStorage, (code) => fetchBubbles("/me/invite/redeem", { method: "POST", body: JSON.stringify({ code }) }));
  }, [uid, fetchBubbles]);

  const decision = uid ? gateDecision(pathname, setup) : "pass";
  useEffect(() => {
    if (decision === "setup") router.replace("/onboarding");
  }, [decision, router]);

  const value = useMemo<ExperienceContextType>(
    () => ({ experience, setup, refresh: async () => { experienceCache = null; await load(); } }),
    [experience, setup, load],
  );

  if (decision !== "pass") {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-blush">
        <div role="status" className="text-center">
          <BubblesMascot size={88} mood="thinking" className="mx-auto" />
          <p className="mt-4 text-body font-bold text-muted">{waking ? "Bubbles is waking up…" : decision === "setup" ? "Setting up Bubbles for you…" : "Opening Bubbles…"}</p>
        </div>
      </main>
    );
  }
  return (
    <ExperienceContext.Provider value={value}>
      {children}
    </ExperienceContext.Provider>
  );
}

/** The person's setup: `experience` is null until it is known (or when they have not finished setup); `setup` says which. */
export function useExperience(): ExperienceContextType {
  return useContext(ExperienceContext) ?? { experience: null, setup: "error", refresh: async () => {} };
}

export function useApi() {
  const context = useContext(ApiContext);
  if (!context) throw new Error("useApi must be used within ApiProvider");
  return context;
}