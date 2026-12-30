import { fileURLToPath } from "node:url";
import { build, type Rolldown } from "vite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import on from "./client/trial/on.json" with { type: "json" };

// What helps us build the game must not reach players: it lives in src/client/dev/ and src/client/game/dev/, loaded behind import.meta.env.DEV.
const root = fileURLToPath(new URL("..", import.meta.url));
const TOOLS = /\/client\/(game\/)?dev\//;

/**
 * What is only being tried, loaded behind import.meta.env.MODE === "trial": the folders and files that ship at /jeu-essai and nowhere else.
 * A branch adds its own here, and takes them out once they are finished and meant for everyone.
 */
const TRIED: RegExp[] = [/\/client\/trial\//];

async function page(mode: "production" | "trial") {
  const result = (await build({ root, mode, logLevel: "silent", build: { write: false } })) as Rolldown.RolldownOutput;
  const chunks = result.output.filter((file) => file.type === "chunk");
  const ours = chunks.flatMap((chunk) => Object.entries(chunk.modules)).filter(([id]) => !id.includes("/node_modules/"));
  return {
    files: result.output.map((file) => file.fileName),
    html: result.output.flatMap((file) => (file.fileName === "index.html" && file.type === "asset" ? [String(file.source)] : [])).join(""),
    // Style sheets are assets, but their modules are in the chunks too.
    modules: chunks.flatMap((chunk) => chunk.moduleIds),
    code: ours.map(([, module]) => module.code ?? "").join("\n"),
  };
}

beforeEach(() => {
  // Under "test", Vite would keep what is behind import.meta.env.DEV.
  vi.stubEnv("NODE_ENV", "production");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the game's page, once built", () => {
  it("carries no development tool, and nothing that is only being tried", async () => {
    const { files, html, modules, code } = await page("production");
    expect(modules.length).toBeGreaterThan(0);
    expect(modules.filter((id) => [TOOLS, ...TRIED].some((kept) => kept.test(id)))).toEqual([]);
    expect(code).toContain("Tu joues dans une autre fenêtre");
    // The design was driven by options in the address and by functions on window.
    for (const left of ["location.hash", "location.search", "document.URL", "searchParams", "window.__", "globalThis.__", "/client/dev/", "x-dev-account", "only-for-the-game", "a9-essai:", "/jeu-essai/"]) expect(code.includes(left), left).toBe(false);
    expect(html).toContain('src="/jeu/assets/');
    expect(html).not.toContain("jeu-essai");
    // Nor the source, nor the way to it.
    expect(files.filter((name) => name.endsWith(".map"))).toEqual([]);
  }, 20_000);

  it("as a trial, says so, lives at its own address, and still carries no development tool", async () => {
    vi.stubEnv("TRIAL_VERSION", "a-branch 1234567");
    const { html, modules, code } = await page("trial");
    expect(modules.filter((id) => TOOLS.test(id))).toEqual([]);
    for (const tried of TRIED) expect(modules.some((id) => tried.test(id)), String(tried)).toBe(true);
    expect(code).toContain("a-branch 1234567");
    expect(html).toContain('src="/jeu-essai/assets/');
    expect(html).not.toContain('"/jeu/');
    expect(code).toContain("/jeu-essai/");
    expect(code).not.toContain("only-for-the-game");
    // What is on is decided by on.json: nothing left in the page reads its address, and no name is there for nothing.
    for (const left of ["location.search", "location.hash", "document.URL", "searchParams", "URLSearchParams"]) expect(code.includes(left), left).toBe(false);
    for (const name of Object.keys(on)) expect(code, name).toContain(`tried("${name}")`);
  }, 20_000);
});
