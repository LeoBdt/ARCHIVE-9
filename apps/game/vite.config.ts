import { signTicket } from "@archive-9/game-protocol/ticket";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { readCovers, readTrials } from "./src/trials.ts";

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

/** The ?monde= of the page that asks. */
const pageWorld = (referer = "") => (URL.canParse(referer) ? new URL(referer).searchParams.get("monde") : null);

/** Made-up servers in the site's place (src/client/dev/worlds.ts), by ?monde=; a name it doesn't know goes to the site. */
const devWorlds: Plugin = {
  name: "dev-worlds",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/api/jeu/monde", (request, response, next) => {
      const asked = new URL(request.url ?? "/", "http://localhost").searchParams;
      // The page reads it again while you play, without the parameter.
      const name = asked.get("monde") ?? pageWorld(request.headers.referer) ?? "maquette";
      server
        .ssrLoadModule("/src/client/dev/worlds.ts")
        .then((worlds) => {
          const world = (worlds as { devWorld: (name: string, now?: number) => unknown }).devWorld(name, Number(asked.get("now")) || undefined);
          if (world) response.setHeader("Content-Type", "application/json").end(JSON.stringify(world));
          else next();
        })
        .catch(next);
    });
  },
};

/** The site's own routes that the panels read (src/client/net/site.ts), answered for the page's made-up server (src/client/dev/site.ts). With ?site=panne they all fail. */
const devSiteRoutes: Plugin = {
  name: "dev-site",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/api", (request, response, next) => {
      const page = URL.canParse(request.headers.referer ?? "") ? new URL(request.headers.referer ?? "").searchParams : null;
      if (request.method !== "GET" || !page) {
        next();
        return;
      }
      server
        .ssrLoadModule("/src/client/dev/site.ts")
        .then((site) => {
          const answer = (site as { devSite: (path: string, name: string) => unknown }).devSite((request.url ?? "/").replace(/\?.*/, ""), page.get("monde") ?? "maquette");
          if (answer === undefined) {
            next();
            return;
          }
          response.statusCode = page.get("site") === "panne" ? 500 : answer === null ? 404 : 200;
          response.setHeader("Content-Type", "application/json").end(JSON.stringify(response.statusCode === 200 ? answer : { error: "made_up" }));
        })
        .catch(next);
    });
  },
};

/** What the banner and the site call this version. */
const VERSION = process.env.TRIAL_VERSION ?? "local";

const TRIALS = fileURLToPath(new URL("src/client/trial/trials", import.meta.url));
/** A file of its own: the site's policy allows no style in the page. */
const covers = async () => {
  const source = await readCovers(TRIALS);
  return source ? { fileName: `assets/first-${createHash("sha256").update(source).digest("hex").slice(0, 8)}.css`, source } : null;
};

/**
 * What makes a build a trial: its banner, and its saves kept apart, before the game's own script so nothing reads a save first;
 * what its trials replace, kept out of the first picture; and trials.json, what it lets the owner choose on the site.
 */
const trialPage: Plugin = {
  name: "trial-page",
  async generateBundle() {
    const trials = await readTrials(TRIALS);
    const first = await covers();
    if (first) this.emitFile({ type: "asset", ...first });
    this.emitFile({ type: "asset", fileName: "trials.json", source: JSON.stringify({ version: VERSION, builtAt: new Date().toISOString(), trials }) });
  },
  transformIndexHtml: { order: "pre", handler: () => [{ tag: "script", attrs: { type: "module", src: "/src/client/trial/index.ts" }, injectTo: "head-prepend" }] },
};
/** Added once the page is built: before, Vite would look for this file among the sources. */
const trialCovers: Plugin = {
  name: "trial-covers",
  transformIndexHtml: {
    order: "post",
    handler: async () => {
      const first = await covers();
      return first ? [{ tag: "link", attrs: { rel: "stylesheet", href: `/jeu-essai/${first.fileName}` }, injectTo: "head" }] : [];
    },
  },
};

// Served by the site at /jeu, to those who may play. In development it takes the site's
// port, so the site's server accepts its requests: run one or the other.
// `--mode trial` builds the page of /jeu-essai instead, which docker/essai.Dockerfile ships.
export default defineConfig(({ mode }) => {
  const trial = mode === "trial";
  return {
    base: trial ? "/jeu-essai/" : "/jeu/",
    plugins: [devTickets, devWorlds, devSiteRoutes, ...(trial ? [trialPage, trialCovers] : [])],
    define: { __TRIAL_VERSION__: JSON.stringify(VERSION) },
    build: { outDir: trial ? "dist/trial" : "dist/client", emptyOutDir: true, assetsInlineLimit: 0 },
    server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:3000", "/jeu/ws": { target: "http://localhost:8091", ws: true } } },
  };
});
