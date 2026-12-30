import { fileURLToPath } from "node:url";
import { build, type Rolldown } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

// What helps us build the game must not reach players: it lives in src/client/dev/ and src/client/game/dev/, loaded behind import.meta.env.DEV.
const root = fileURLToPath(new URL("..", import.meta.url));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the game's page, once built", () => {
  it("carries no development tool", async () => {
    // Under "test", Vite would keep what is behind import.meta.env.DEV.
    vi.stubEnv("NODE_ENV", "production");
    const result = (await build({ root, logLevel: "silent", build: { write: false } })) as Rolldown.RolldownOutput;
    const chunks = result.output.filter((file) => file.type === "chunk");
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.flatMap((chunk) => chunk.moduleIds).filter((id) => /\/client\/(game\/)?dev\//.test(id))).toEqual([]);
    const ours = chunks.flatMap((chunk) => Object.entries(chunk.modules)).filter(([id]) => !id.includes("/node_modules/"));
    const code = ours.map(([, module]) => module.code ?? "").join("\n");
    expect(code).toContain("Tu joues dans une autre fenêtre");
    // The design was driven by options in the address and by functions on window.
    for (const left of ["location.hash", "location.search", "window.__", "globalThis.__", "/client/dev/", "x-dev-account", "only-for-the-game"]) expect(code.includes(left), left).toBe(false);
    // Nor the source, nor the way to it.
    expect(result.output.filter((file) => file.fileName.endsWith(".map"))).toEqual([]);
  }, 20_000);
});
