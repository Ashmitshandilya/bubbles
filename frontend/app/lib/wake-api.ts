/** Where to send the quiet "wake up" call: the website's own route to the API (same site, no CORS), or nothing when there is no such route
 * (plain-http local development talks to the API directly). */
export function wakeUrl(protocol: string, origin: string): string | null {
  if (protocol !== "https:") return null;
  return `${origin}/bubbles-api/health`;
}
