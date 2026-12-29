import { defineConfig } from "vite";

// Served by the site at /jeu, to those who may play. In development it takes the site's
// port, so the site's server accepts its requests: run one or the other.
export default defineConfig({
  base: "/jeu/",
  build: { outDir: "dist/client", emptyOutDir: true, assetsInlineLimit: 0 },
  server: { port: 5173, strictPort: true, proxy: { "/api": "http://localhost:3000", "/jeu/ws": { target: "http://localhost:8091", ws: true } } },
});
