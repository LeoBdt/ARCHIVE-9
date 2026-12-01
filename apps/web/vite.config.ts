import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `--mode mock` builds the site on fake data (mock.html), with relative paths so it can be opened from anywhere.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: mode === "mock" ? "./" : "/",
  build:
    mode === "mock"
      ? { outDir: "dist/mock", emptyOutDir: true, assetsInlineLimit: 0, rolldownOptions: { input: "mock.html" } }
      : { outDir: "dist/client", emptyOutDir: true, assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://localhost:3000" } },
}));
