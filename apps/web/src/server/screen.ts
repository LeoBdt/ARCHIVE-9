import { Hono, type Context, type Env } from "hono";
import { streamSSE } from "hono/streaming";
import type { Drain } from "./drain.ts";

/** Past this, the screen's server counts as down for a plain request. */
const TIMEOUT_MS = 5_000;

export type Push = (event: string, data: string) => void;

/** What the site adds around the relay: who is watching, and what they may see. */
export interface RelayHooks<E extends Env> {
  /** A page opened the stream: register it. Returns what to do when it closes. */
  open?: (c: Context<E>, push: Push) => Promise<() => void>;
  /** Shapes what goes to the page that asked; null refuses it (404). */
  adapt?: (c: Context<E>, what: "snapshot" | "machine" | "event", body: unknown) => Promise<unknown>;
}

export interface ScreenRelayDeps {
  /** The screen's server on the internal network, e.g. http://screen:8090. */
  url: string;
  /** Changes with each build of the site's /direct page, so an open page knows to reload. */
  build: string;
  fetch?: typeof fetch;
  /** Closes the open streams when the site shuts down. */
  drain?: Drain;
}

/** One block of a server-sent stream: `event:` and `data:` lines. */
export function parseSSEBlock(block: string): { event: string; data: string } | null {
  let event: string | null = null;
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  // Only comments (`: ...`): nothing to pass on.
  if (event === null && !data.length) return null;
  return { event: event ?? "message", data: data.join("\n") };
}

/**
 * Le direct, relayed from the screen's server: the browser only talks to the site,
 * which already checked the session, and the screen's server stays on the internal network.
 */
export function screenRelay<E extends Env>(deps: ScreenRelayDeps, hooks: RelayHooks<E> = {}) {
  const app = new Hono<E>();
  const base = deps.url.replace(/\/$/, "");
  const get = deps.fetch ?? fetch;
  const adapt = hooks.adapt ?? ((_c, _what, body) => Promise.resolve(body));

  const passJson = (what: "snapshot" | "machine") => async (c: Context<E>) => {
    try {
      const res = await get(`${base}/api/${what}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) {
        const body = await adapt(c, what, await res.json());
        return body === null ? c.json({ error: "not_found" }, 404) : c.json(body as object);
      }
    } catch {
      // Same answer as an error from the screen's server.
    }
    return c.json({ error: "screen_unavailable" }, 502);
  };
  app.get("/snapshot", passJson("snapshot"));
  app.get("/machine", passJson("machine"));

  app.get("/events", async (c) => {
    const upstream = new AbortController();
    let res: Response;
    try {
      res = await get(`${base}/api/events`, { signal: upstream.signal, headers: { accept: "text/event-stream" } });
    } catch {
      return c.json({ error: "screen_unavailable" }, 502);
    }
    const body = res.body;
    if (!res.ok || !body) {
      upstream.abort();
      return c.json({ error: "screen_unavailable" }, 502);
    }
    return streamSSE(c, async (stream) => {
      const untrack = deps.drain?.track(() => {
        stream.abort();
        void stream.close();
      });
      stream.onAbort(() => {
        upstream.abort();
        untrack?.();
      });
      const push: Push = (event, data) => {
        if (!stream.aborted) void stream.writeSSE({ event, data }).catch(() => undefined);
      };
      const close = hooks.open ? await hooks.open(c, push) : () => undefined;
      const reader = body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done || stream.aborted) break;
          buffer += value.replaceAll("\r\n", "\n");
          let end = buffer.indexOf("\n\n");
          while (end !== -1) {
            const message = parseSSEBlock(buffer.slice(0, end));
            buffer = buffer.slice(end + 2);
            end = buffer.indexOf("\n\n");
            if (!message) continue;
            let data = message.data;
            // The page is the site's, not the screen's: its version is the site's build.
            if (message.event === "ready") data = deps.build;
            if (message.event === "event") {
              const event = await adapt(c, "event", JSON.parse(data));
              if (event === null) continue;
              data = JSON.stringify(event);
            }
            await stream.writeSSE({ event: message.event, data });
          }
        }
      } catch {
        // The screen's server went away: closing lets the page reconnect.
      } finally {
        upstream.abort();
        close();
      }
    });
  });

  return app;
}
