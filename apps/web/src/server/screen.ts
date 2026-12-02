import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";

/** Past this, the screen's server counts as down for a plain request. */
const TIMEOUT_MS = 5_000;

export interface ScreenRelayDeps {
  /** The screen's server on the internal network, e.g. http://screen:8090. */
  url: string;
  /** Changes with each build of the site's /direct page, so an open page knows to reload. */
  build: string;
  fetch?: typeof fetch;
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
export function screenRelay(deps: ScreenRelayDeps) {
  const app = new Hono();
  const base = deps.url.replace(/\/$/, "");
  const get = deps.fetch ?? fetch;

  const passJson = (path: string) => async (c: Context) => {
    try {
      const res = await get(`${base}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) return c.json(await res.json());
    } catch {
      // Same answer as an error from the screen's server.
    }
    return c.json({ error: "screen_unavailable" }, 502);
  };
  app.get("/snapshot", passJson("/api/snapshot"));
  app.get("/machine", passJson("/api/machine"));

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
      stream.onAbort(() => {
        upstream.abort();
      });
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
            // The page is the site's, not the screen's: its version is the site's build.
            await stream.writeSSE({ event: message.event, data: message.event === "ready" ? deps.build : message.data });
          }
        }
      } catch {
        // The screen's server went away: closing lets the page reconnect.
      } finally {
        upstream.abort();
      }
    });
  });

  return app;
}
