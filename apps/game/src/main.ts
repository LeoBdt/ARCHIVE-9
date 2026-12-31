import { fileURLToPath } from "node:url";
import pino from "pino";
import { parseGameEnv } from "./env.ts";
import { trialPages, trialStatus } from "./pages.ts";
import { closeGameServer, createGameServer } from "./server.ts";
import { attachSocket, SOCKET_PATH, TRIAL_SOCKET_PATH } from "./socket.ts";

const env = parseGameEnv();
const log = pino({ level: env.LOG_LEVEL, base: { service: "game" } });
const server = createGameServer(env.GAME_TRIAL ? await trialPages(fileURLToPath(new URL("../dist/trial", import.meta.url)), (ticket) => socket.expel(ticket), () => trialStatus(socket.world.size)) : undefined);
const socket = attachSocket(server, { secret: env.GAME_SECRET, origin: env.SITE_URL, path: env.GAME_TRIAL ? TRIAL_SOCKET_PATH : SOCKET_PATH, log: (what, text) => { log.info(what, text); } });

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
  void closeGameServer(server, socket).then((clean) => {
    if (!clean) log.warn("connections still open after the grace period, cut");
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
