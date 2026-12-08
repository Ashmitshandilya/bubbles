/**
 * Close a response that nobody will read. Returning from a fetch without reading or cancelling its body leaves the request open in the
 * browser: a page whose older query was superseded by a newer one (effects run twice in development, or a refresh lands mid-load)
 * then never reaches network idle. Safe on a response with no body, an already-read body or a locked stream.
 */
export function discardResponse(response: Response): void {
  if (!response.body || response.bodyUsed) return;
  try {
    void response.body.cancel().catch(() => undefined);
  } catch {
    // a locked stream is being read by someone else; nothing to close here
  }
}
