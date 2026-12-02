import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** In development, /direct opens direct.html, as the site's server does in production. */
const directPage: Plugin = {
  name: "direct-page",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url === "/direct" || req.url?.startsWith("/direct?")) req.url = `/direct.html${req.url.slice(7)}`;
      next();
    });
  },
};

// `--mode mock` builds the site on fake data (mock.html), with relative paths so it can be opened from anywhere.
export default defineConfig(({ mode }) => ({
  plugins: [react(), directPage],
  base: mode === "mock" ? "./" : "/",
  build:
    mode === "mock"
      ? { outDir: "dist/mock", emptyOutDir: true, assetsInlineLimit: 0, rolldownOptions: { input: "mock.html" } }
      : { outDir: "dist/client", emptyOutDir: true, assetsInlineLimit: 0, rolldownOptions: { input: { main: "index.html", direct: "direct.html" } } },
  server: { proxy: { "/api": "http://localhost:3000" } },
}));
