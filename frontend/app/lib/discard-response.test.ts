import { describe, expect, it } from "vitest";
import { discardResponse } from "./discard-response";

function openResponse() {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("{\"a\":"));
      // never closes: like a slow server still sending
    },
    cancel() {
      cancelled = true;
    },
  });
  return { response: new Response(body, { status: 200 }), cancelled: () => cancelled };
}

describe("discardResponse", () => {
  it("cancels the body of a response nobody will read, so the request closes", async () => {
    const open = openResponse();
    discardResponse(open.response);
    await Promise.resolve();
    expect(open.cancelled()).toBe(true);
  });

  it("is harmless on a response with no body, a read body or a locked stream", async () => {
    expect(() => discardResponse(new Response(null, { status: 204 }))).not.toThrow();
    const read = new Response("{}");
    await read.json();
    expect(() => discardResponse(read)).not.toThrow();
    const locked = openResponse();
    locked.response.body!.getReader();
    expect(() => discardResponse(locked.response)).not.toThrow();
    expect(locked.cancelled()).toBe(false);
  });

  it("closes the older of two overlapping queries (the useBubblesQuery pattern)", async () => {
    let latest = 0;
    const older = openResponse();
    const newer = new Response("{\"ok\":true}");
    const settle = async (id: number, response: Response) => {
      if (id !== latest) {
        discardResponse(response);
        return null;
      }
      return response.json();
    };
    const first = ++latest;
    const second = ++latest;
    expect(await settle(second, newer)).toEqual({ ok: true });
    expect(await settle(first, older.response)).toBeNull();
    expect(older.cancelled()).toBe(true);
  });
});
