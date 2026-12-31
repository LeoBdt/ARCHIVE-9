import { createDb } from "@archive-9/db";
import { serve } from "@hono/node-server";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import pino from "pino";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { closeServer, createDrain } from "./drain.ts";
import { parseWebEnv } from "./env.ts";
import { startLive } from "./live.ts";

const env = parseWebEnv();
const log = pino({ level: env.LOG_LEVEL, base: { service: "web" } });
if (process.env.GAME_TRIAL_SECRET && !env.GAME_TRIAL_SECRET) log.warn("GAME_TRIAL_SECRET ignored: shorter than 32 characters, or the same as GAME_SECRET");
const { db, client, close } = createDb(env.DATABASE_URL, { max: 5 });
const auth = createAuth(db, env);

const live = await startLive(client, (err: unknown) => {
  log.warn({ err }, "bad live event");
}).catch((err: unknown) => {
  log.error({ err }, "live updates unavailable, pages will poll");
  return undefined;
});

const clientDir = env.NODE_ENV === "production" ? fileURLToPath(new URL("../../dist/client", import.meta.url)) : null;
// The built /direct page names its hashed assets: its hash changes with every new version.
const directBuild = clientDir
  ? createHash("sha256").update(await readFile(`${clientDir}/direct.html`, "utf8").catch(() => "")).digest("hex").slice(0, 12)
  : "dev";

const drain = createDrain();
const gameUnread = (err: unknown) => {
  log.warn({ err }, "couldn't read what happens for the game");
};
const app = createApp({
  live,
  drain,
  db,
  ownerId: env.SITE_OWNER_ID,
  timezone: env.BOT_TIMEZONE,
  siteUrl: env.SITE_URL,
  clientDir,
  screen: { url: env.SCREEN_URL, build: directBuild },
  game: env.GAME_SECRET ? { secret: env.GAME_SECRET, dir: clientDir ? fileURLToPath(new URL("../../dist/jeu", import.meta.url)) : null, saves: env.GAME_SAVES, onError: gameUnread } : undefined,
  trial: env.GAME_TRIAL_SECRET ? { secret: env.GAME_TRIAL_SECRET, url: env.GAME_TRIAL_URL, onError: gameUnread } : undefined,
  auth: {
    handler: (request) => auth.handler(request),
    discordId: async (headers) => {
      const session = await auth.api.getSession({ headers });
      // Declared in `user.additionalFields`, which the session type doesn't carry.
      return (session?.user as { discordId?: string } | undefined)?.discordId ?? null;
    },
  },
});

app.onError((error, c) => {
  log.error({ err: error, path: c.req.path }, "request failed");
  return c.json({ error: "internal" }, 500);
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  log.info({ port: info.port }, "site listening");
});

// On SIGTERM (an update), the proxy already sends new visits to the other instance:
// finish what is running, close the streams so the pages reconnect there, then go.
let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "shutting down");
  void closeServer(server as Server, drain)
    .then((clean) => {
      if (!clean) log.warn("requests still running after the grace period, cut");
      return close();
    })
    .finally(() => process.exit(0));
}
process.once("SIGTERM", () => {
  shutdown("SIGTERM");
});
process.once("SIGINT", () => {
  shutdown("SIGINT");
});
