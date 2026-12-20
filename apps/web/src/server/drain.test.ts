import { serve } from "@hono/node-server";
import { Hono } from "hono";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { closeServer, closeWhenDraining, createDrain } from "./drain.ts";
import { screenRelay } from "./screen.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A real server: a slow request, one that never ends, and le direct's stream that never ends. */
function start() {
  const drain = createDrain();
  // The screen's server keeps its stream open, as it does for real.
  const forever = () => new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode("event: ready\ndata: x\n\n")); } }));
  const app = new Hono();
  app.use(closeWhenDraining(drain));
  app.get("/slow", async (c) => {
    await wait(300);
    return c.text("done");
  });
  app.get("/stuck", () => new Promise<Response>(() => undefined));
  app.route("/screen", screenRelay({ url: "http://screen:8090", build: "b", drain, fetch: () => Promise.resolve(forever()) }));
  const server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }) as Server;
  const ready = new Promise<string>((resolve) => server.once("listening", () => { resolve(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`); }));
  return { server, drain, ready };
}

describe("shutdown", () => {
  let server: Server | undefined;
  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
  });

  it("finishes the requests in flight, closes the streams at once, and takes no new connection", async () => {
    const s = start();
    server = s.server;
    const base = await s.ready;
    const events = await fetch(`${base}/screen/events`);
    const reader = (events.body as ReadableStream<Uint8Array>).getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("event: ready");
    const slow = fetch(`${base}/slow`).then((r) => r.text());
    await wait(50);
    const started = Date.now();
    const closed = closeServer(s.server, s.drain, 5_000);
    // The stream ends right away, so the page reconnects elsewhere.
    for (;;) if ((await reader.read()).done) break;
    expect(Date.now() - started).toBeLessThan(200);
    expect(await slow).toBe("done");
    expect(await closed).toBe(true);
    expect(Date.now() - started).toBeLessThan(2_000);
    await expect(fetch(`${base}/slow`)).rejects.toThrow();
    // A stream opened while it stops is closed as soon as it opens.
    let shut = false;
    s.drain.track(() => (shut = true));
    expect(shut).toBe(true);
  });

  it("cuts what is still running after the grace period", async () => {
    const s = start();
    server = s.server;
    const base = await s.ready;
    const stuck = fetch(`${base}/stuck`).catch(() => "cut");
    await wait(50);
    expect(await closeServer(s.server, s.drain, 100)).toBe(false);
    expect(await stuck).toBe("cut");
  });
});
