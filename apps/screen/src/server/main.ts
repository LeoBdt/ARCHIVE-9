import { createDb } from "@archive-9/db";
import { serve } from "@hono/node-server";
import pino from "pino";
import { createApp } from "./app.ts";
import { parseScreenEnv } from "./env.ts";
import { readSnapshot } from "./feed.ts";
import { startWatcher } from "./live.ts";
import { parseServices, startMachine } from "./machine.ts";

const env = parseScreenEnv();
const log = pino({ level: env.LOG_LEVEL, base: { service: "screen" } });
const { client, close } = createDb(env.SCREEN_DATABASE_URL, { max: 3 });

const watcher = await startWatcher(client, (err: unknown) => {
  log.warn({ err }, "could not read new events");
});

const machine = startMachine(parseServices(env.SCREEN_SERVICES), async () => {
  await client`select 1`;
  return true;
});

const app = createApp({
  snapshot: () => readSnapshot(client, env.BOT_TIMEZONE),
  machine: machine.read,
  watcher,
  clientDir: env.NODE_ENV === "production" ? "dist/client" : null,
  dev: env.NODE_ENV !== "production",
});

app.onError((error, c) => {
  log.error({ err: error, path: c.req.path }, "request failed");
  return c.json({ error: "internal" }, 500);
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  log.info({ port: info.port }, "screen listening");
});

function shutdown(signal: string) {
  log.info({ signal }, "shutting down");
  watcher.stop();
  machine.stop();
  server.close();
  void close().finally(() => process.exit(0));
}
process.once("SIGTERM", () => {
  shutdown("SIGTERM");
});
process.once("SIGINT", () => {
  shutdown("SIGINT");
});
