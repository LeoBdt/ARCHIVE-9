import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { streamSSE } from "hono/streaming";
import { EVENT_KINDS, type EventKind, type MachineStats, type Snapshot, type StreamMessage } from "../shared/events.ts";
import { sampleEvent } from "../shared/samples.ts";
import type { Watcher } from "./live.ts";

const HEARTBEAT_MS = 25_000;

export interface ScreenDeps {
  snapshot: () => Promise<Snapshot>;
  machine: () => MachineStats;
  watcher: Pick<Watcher, "subscribe" | "publish">;
  /** The built page, served in production; Vite serves it in development. */
  clientDir: string | null;
  /** Changes with each build of the page, so an open page knows to reload. */
  build: string;
  /** Lets `POST /api/dev/<kind>` play a made-up event. Never in production. */
  dev: boolean;
}

export function createApp(deps: ScreenDeps) {
  const app = new Hono();
  app.use(secureHeaders());

  app.get("/health", (c) => c.text("ok"));
  app.get("/api/snapshot", async (c) => c.json(await deps.snapshot()));
  app.get("/api/machine", (c) => c.json(deps.machine()));

  app.get("/api/events", (c) =>
    streamSSE(c, async (stream) => {
      const send = (message: StreamMessage) => {
        void stream.writeSSE({ event: message.type, data: message.type === "event" ? JSON.stringify(message.event) : "" });
      };
      const unsubscribe = deps.watcher.subscribe(send);
      stream.onAbort(() => {
        unsubscribe();
      });
      await stream.writeSSE({ event: "ready", data: deps.build });
      for (;;) {
        await stream.sleep(HEARTBEAT_MS);
        if (stream.aborted) break;
        await stream.writeSSE({ event: "ping", data: "" });
      }
      unsubscribe();
    }),
  );

  if (deps.dev) {
    app.post("/api/dev/:kind", (c) => {
      const kind = c.req.param("kind");
      if (!EVENT_KINDS.includes(kind as EventKind)) return c.json({ error: "unknown kind", kinds: EVENT_KINDS }, 400);
      deps.watcher.publish({ type: "event", event: sampleEvent(kind as EventKind) });
      return c.json({ ok: true });
    });
  }

  if (deps.clientDir) app.use("/*", serveStatic({ root: deps.clientDir }));
  return app;
}
