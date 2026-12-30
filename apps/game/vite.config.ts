import { signTicket } from "@archive-9/game-protocol/ticket";
import { defineConfig, type Plugin } from "vite";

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

// Served by the site at /jeu, to those who may play. In development it takes the site's
// port, so the site's server accepts its requests: run one or the other.
export default defineConfig({
  base: "/jeu/",
  plugins: [devTickets],
  build: { outDir: "dist/client", emptyOutDir: true, assetsInlineLimit: 0 },
  server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:3000", "/jeu/ws": { target: "http://localhost:8091", ws: true } } },
});
