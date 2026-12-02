import { describe, expect, it } from "vitest";
import { parseSSEBlock, screenRelay } from "./screen.ts";

const stream = (chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });

/** Stands in for the screen's server. */
function upstream(routes: Record<string, () => Response>): typeof fetch {
  return (input) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    const route = routes[path];
    return route ? Promise.resolve(route()) : Promise.reject(new TypeError("fetch failed"));
  };
}

describe("parseSSEBlock", () => {
  it("reads the event and its data", () => {
    expect(parseSSEBlock("event: event\ndata: {\"a\":1}")).toEqual({ event: "event", data: '{"a":1}' });
    expect(parseSSEBlock("data: one\ndata: two")).toEqual({ event: "message", data: "one\ntwo" });
    expect(parseSSEBlock("event: ping\ndata:")).toEqual({ event: "ping", data: "" });
  });

  it("skips comments", () => {
    expect(parseSSEBlock(": keep-alive")).toBeNull();
  });
});

describe("screen relay", () => {
  it("passes the stream on, with the site's build as the version", async () => {
    const app = screenRelay({
      url: "http://screen:8090",
      build: "site-build",
      fetch: upstream({
        // Cut in the middle of a block, as a network would.
        "/api/events": () => new Response(stream(["event: ready\ndata: screen-build\n\nevent: ev", 'ent\ndata: {"kind":"fragment"}\n\n', "event: refresh\ndata: \n\n"])),
      }),
    });
    const res = await app.request("/events");
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const body = await res.text();
    expect(body).toContain("event: ready\ndata: site-build\n\n");
    expect(body).not.toContain("screen-build");
    expect(body).toContain('event: event\ndata: {"kind":"fragment"}\n\n');
    expect(body).toContain("event: refresh\n");
  });

  it("passes the snapshot and the machine on", async () => {
    const app = screenRelay({
      url: "http://screen:8090/",
      build: "b",
      fetch: upstream({ "/api/snapshot": () => Response.json({ facts: 3 }), "/api/machine": () => Response.json({ cpu: 12 }) }),
    });
    expect(await (await app.request("/snapshot")).json()).toEqual({ facts: 3 });
    expect(await (await app.request("/machine")).json()).toEqual({ cpu: 12 });
  });

  it("says when the screen's server doesn't answer", async () => {
    const app = screenRelay({ url: "http://screen:8090", build: "b", fetch: upstream({ "/api/machine": () => new Response("no", { status: 500 }) }) });
    expect((await app.request("/events")).status).toBe(502);
    expect((await app.request("/snapshot")).status).toBe(502);
    expect((await app.request("/machine")).status).toBe(502);
  });
});
