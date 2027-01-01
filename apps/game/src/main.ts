import { fileURLToPath } from "node:url";
import pino from "pino";
import { parseGameEnv } from "./env.ts";
import { Courses } from "./courses.ts";
import { trialPages, trialStatus } from "./pages.ts";
import { royApi } from "./roy.ts";
import { closeGameServer, createGameServer } from "./server.ts";
import { attachSocket, SOCKET_PATH, TRIAL_SOCKET_PATH } from "./socket.ts";

const env = parseGameEnv();
const log = pino({ level: env.LOG_LEVEL, base: { service: "game" } });
// A trial never touches the real game's accounts, whatever its environment holds. Its image doesn't load the database's code either.
const database = env.GAME_DATABASE_URL && !env.GAME_TRIAL ? (await import("@archive-9/db/game-store")).openGameStore(env.GAME_DATABASE_URL) : null;
log.info({ accounts: database !== null }, database ? "accounts kept in the database" : "accounts kept by each browser");
const say = (what: Record<string, unknown>, text: string) => {
  log.info(what, text);
};
// A trial has no key either, whatever its environment holds.
const roy = database && env.ROY_API_URL && env.ROY_API_KEY ? royApi({ url: env.ROY_API_URL, key: env.ROY_API_KEY, log: say }) : null;
log.info({ shop: roy !== null }, roy ? "the shop takes ROY" : "the shop is closed: it needs accounts, ROY_API_URL and ROY_API_KEY");
const server = createGameServer(env.GAME_TRIAL ? await trialPages(fileURLToPath(new URL("../dist/trial", import.meta.url)), (ticket) => socket.expel(ticket), () => trialStatus(socket.world.size)) : undefined);
const socket = attachSocket(server, { secret: env.GAME_SECRET, origin: env.SITE_URL, path: env.GAME_TRIAL ? TRIAL_SOCKET_PATH : SOCKET_PATH, store: database ?? undefined, roy, log: say, ...(env.GAME_TRIAL && { courses: new Courses() }) });

server.on("error", (err) => {
  log.fatal({ err }, "server failed");
  process.exit(1);
});
server.listen(env.GAME_PORT, () => {
  log.info({ port: env.GAME_PORT, version: process.env.GIT_SHA ?? "dev", ...(env.GAME_TRIAL && { trial: true }) }, "game listening");
});

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "shutting down");
  void closeGameServer(server, socket)
    .then(async (clean) => {
      if (!clean) log.warn("connections still open after the grace period, cut");
      await socket.saved();
      await database?.close();
    })
    .catch((err: unknown) => {
      log.error({ err }, "stopped without writing everything");
    })
    .finally(() => process.exit(0));
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
