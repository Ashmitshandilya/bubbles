// A plain call to the API for the few public pages that have no sign-in and so no ApiProvider (the invite page, the Android waitlist).
// It sends no credentials and no cookies. On the website it goes through the site's own /bubbles-api route first (no cross-site request),
// then the configured address; the Android app uses the configured address. One try each, a short timeout, never a retry of a POST that may have run.

const PROXY_PATH = "/bubbles-api";
const TIMEOUT_MS = 15_000;

/** The addresses to try, in order, for a page on `origin` (pure, so it can be tested). */
export function publicApiBases(configured: string | undefined, origin: string, native: boolean): string[] {
  const direct = (configured || "http://127.0.0.1:8000").replace(/\/+$/, "");
  const secure = origin.startsWith("https:");
  const bases = secure && !native ? [`${origin}${PROXY_PATH}`, direct] : [direct];
  return bases.filter((base) => !(secure && base.startsWith("http://")));
}

export async function publicFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const bases = publicApiBases(process.env.NEXT_PUBLIC_API_URL, window.location.origin, process.env.NEXT_PUBLIC_BUBBLES_NATIVE === "1");
  let last: unknown = new Error("no address to try");
  for (const base of bases) {
    try {
      const res = await fetch(`${base}${path}`, {
        ...init,
        credentials: "omit",
        headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!(res.status === 502 || res.status === 503) || base === bases[bases.length - 1]) return res;
    } catch (error) {
      last = error;
    }
  }
  throw last;
}
