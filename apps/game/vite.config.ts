import { signTicket } from "@archive-9/game-protocol/ticket";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { readTrials } from "./src/trials.ts";

/** Known to everyone who reads this: only a game server started by hand with it accepts these tickets. */
const DEV_SECRET = "only-for-the-game-on-your-own-machine";

/** Signs the tickets in the site's place, for the pages opened with ?as=1 (src/client/dev/account.ts). The others go to the site. */
const devTickets: Plugin = {
  name: "dev-tickets",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/api/jeu/ticket", (request, response, next) => {
      const account = request.headers["x-dev-account"];
      if (typeof account !== "string" || !/^[1-9]\d?$/.test(account)) {
        next();
        return;
      }
      const ticket = signTicket(process.env.GAME_SECRET ?? DEV_SECRET, { id: account.padStart(18, "1"), name: `Joueur ${account}`, manyWindows: account === "1" });
      response.setHeader("Content-Type", "application/json").end(JSON.stringify({ ticket }));
    });
  },
};

/** What the banner and the site call this version. */
const VERSION = process.env.TRIAL_VERSION ?? "local";

/**
 * What makes a build a trial: its banner, and its saves kept apart, before the game's own script so nothing reads a save first;
 * and trials.json, what it lets the owner choose on the site.
 */
const trialPage: Plugin = {
  name: "trial-page",
  async generateBundle() {
    const trials = await readTrials(fileURLToPath(new URL("src/client/trial/trials", import.meta.url)));
    this.emitFile({ type: "asset", fileName: "trials.json", source: JSON.stringify({ version: VERSION, trials }) });
  },
  transformIndexHtml: { order: "pre", handler: () => [{ tag: "script", attrs: { type: "module", src: "/src/client/trial/index.ts" }, injectTo: "head-prepend" }] },
};

// Served by the site at /jeu, to those who may play. In development it takes the site's
// port, so the site's server accepts its requests: run one or the other.
// `--mode trial` builds the page of /jeu-essai instead, which docker/essai.Dockerfile ships.
export default defineConfig(({ mode }) => {
  const trial = mode === "trial";
  return {
    base: trial ? "/jeu-essai/" : "/jeu/",
    plugins: trial ? [devTickets, trialPage] : [devTickets],
    define: { __TRIAL_VERSION__: JSON.stringify(VERSION) },
    build: { outDir: trial ? "dist/trial" : "dist/client", emptyOutDir: true, assetsInlineLimit: 0 },
    server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:3000", "/jeu/ws": { target: "http://localhost:8091", ws: true } } },
  };
});
