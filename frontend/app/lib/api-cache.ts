/**
 * A short in-memory cache for repeated API reads, so revisiting a screen is instant and identical reads in flight share
 * one request. Deliberately conservative, because the data is health data:
 * - one owner at a time: a different signed-in user (or signing out) empties it, so accounts never see each other's data;
 * - never caches the service probe GET /health (online/offline must come from a real answer), chat, consent, or the admin portal (always live).
 *   Only that exact endpoint is exempt: tracker reads such as GET /health/sleep?days=30 get the short TTL, and any write empties them;
 * - only successful (2xx) answers are kept;
 * - any write (POST/PUT/PATCH/DELETE) empties it before and after, whatever the write's outcome;
 * - a POST that only carries a question (the caller says so with `read: true`, never guessed from the path) is a read: it is cached
 *   by method, path and body like a GET, and it does not empty the cache.
 */
// ponytail: whole-cache invalidation on every write; move to per-resource keys (e.g. SWR) if screens need finer control.

export const API_CACHE_TTL_MS = 20_000;
const NEVER_CACHED = ["/chat", "/me/consent", "/consents", "/admin"];

function neverCached(path: string): boolean {
  if (path === "/health" || path.startsWith("/health?")) return true; // the exact service probe, not /health/<tracker>
  return NEVER_CACHED.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`));
}

/** A fully read answer. Cached reads are read to the end once, so the network request always closes even when every caller drops its copy. */
type Settled = { body: ArrayBuffer | null; init: ResponseInit };
const NULL_BODY = new Set([101, 204, 205, 304]);

async function settle(response: Response): Promise<Settled> {
  const body = NULL_BODY.has(response.status) ? null : await response.arrayBuffer();
  return { body, init: { status: response.status, statusText: response.statusText, headers: response.headers } };
}

function replay(settled: Settled): Response {
  return new Response(settled.body ? settled.body.slice(0) : null, settled.init);
}

export function createApiCache(ttlMs = API_CACHE_TTL_MS, now: () => number = () => Date.now()) {
  const entries = new Map<string, { at: number; settled: Settled }>();
  const inflight = new Map<string, Promise<Settled>>();
  let owner: string | null = null;
  let generation = 0; // bumped on every clear, so a read started before it cannot refill the cache afterwards

  function clear() {
    entries.clear();
    inflight.clear();
    generation += 1;
  }

  return {
    clear,
    /** Size, for tests. */
    get size() {
      return entries.size;
    },
    async fetch(
      user: string | null,
      path: string,
      method: string,
      run: () => Promise<Response>,
      read?: { body?: string },
    ): Promise<Response> {
      if (user !== owner) {
        clear();
        owner = user;
      }
      const verb = method.toUpperCase();
      if (verb !== "GET" && !read) {
        clear();
        try {
          return await run();
        } finally {
          clear();
        }
      }
      if (neverCached(path)) return run();

      // A GET keeps its plain path as the key; a read by POST is keyed by method, path and body, so two windows never share an answer.
      const key = verb === "GET" ? path : `${verb} ${path}\n${read?.body ?? ""}`;
      const hit = entries.get(key);
      if (hit && now() - hit.at < ttlMs) return replay(hit.settled);
      let pending = inflight.get(key);
      if (!pending) {
        const startedIn = generation;
        pending = run().then(settle).then((settled) => {
          if ((settled.init.status ?? 0) >= 200 && (settled.init.status ?? 0) < 300 && startedIn === generation) {
            entries.set(key, { at: now(), settled });
          }
          return settled;
        });
        inflight.set(key, pending);
        void pending.catch(() => undefined).finally(() => {
          if (inflight.get(key) === pending) inflight.delete(key);
        });
      }
      return replay(await pending);
    },
  };
}
