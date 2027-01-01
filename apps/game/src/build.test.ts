import { fileURLToPath } from "node:url";
import { build, type Rolldown } from "vite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHOICES } from "./client/trial/declare.ts";
import { readCovers, readTrials } from "./trials.ts";

// What helps us build the game must not reach players: it lives in src/client/dev/ and src/client/game/dev/, loaded behind import.meta.env.DEV.
const root = fileURLToPath(new URL("..", import.meta.url));
const TOOLS = /\/client\/(game\/)?dev\//;

/**
 * What is only being tried, loaded behind import.meta.env.MODE === "trial": the folders and files that ship at /jeu-essai and nowhere else.
 * A branch adds its own here, and takes them out once they are finished and meant for everyone.
 */
const TRIED: RegExp[] = [
  /\/client\/trial\//,
  /\/game\/ui\/(pointer-lock|mouse-right|full-screen)\.js/,
  /\/game\/ui\/fiches\//,
  /\/game\/actors\/gait\.js/,
  /\/game\/camera\/tight\.js/,
  /\/game\/world\/(court-(more|relay|borders)|edge|grotto|well-room)\.js/,
  /\/game\/update\//,
  /\/client\/style-(fiches|full-screen|update)\.css/,
];

async function page(mode: "production" | "trial") {
  const result = (await build({ root, mode, logLevel: "silent", build: { write: false } })) as Rolldown.RolldownOutput;
  const chunks = result.output.filter((file) => file.type === "chunk");
  const ours = chunks.flatMap((chunk) => Object.entries(chunk.modules)).filter(([id]) => !id.includes("/node_modules/"));
  return {
    files: result.output.map((file) => file.fileName),
    first: result.output.flatMap((file) => (/\/first-\w+\.css$/.test(file.fileName) && file.type === "asset" ? [{ name: file.fileName, rule: String(file.source) }] : [])),
    html: result.output.flatMap((file) => (file.fileName === "index.html" && file.type === "asset" ? [String(file.source)] : [])).join(""),
    // Style sheets are assets, but their modules are in the chunks too.
    trials: result.output.flatMap((file) => (file.fileName === "trials.json" && file.type === "asset" ? [JSON.parse(String(file.source)) as unknown] : [])),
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
    const { files, first, html, modules, code, trials } = await page("production");
    expect(modules.length).toBeGreaterThan(0);
    expect(modules.filter((id) => [TOOLS, ...TRIED].some((kept) => kept.test(id)))).toEqual([]);
    expect(code).toContain("Tu joues dans une autre fenêtre");
    // The design was driven by options in the address and by functions on window.
    for (const left of ["location.hash", "location.search", "document.URL", "searchParams", "window.__", "globalThis.__", "/client/dev/", "x-dev-account", "only-for-the-game", "a9-essai:", "/jeu-essai/", CHOICES, "trial-broken"]) expect(code.includes(left), left).toBe(false);
    // No way to make ROY up: neither a purse to start with, nor the button that fills it.
    expect(modules.filter((id) => id.includes("purse") && !id.includes("/client/net/purse.ts"))).toEqual([]);
    for (const left of ["24650", "24_650", "24\u202f650", "devmoney", "devshop", "makeUpPurse", "ROY_API", "leroyaume.fun"]) expect(code.includes(left), left).toBe(false);
    expect(code).not.toMatch(/\.bal\s*[+-]=/);
    expect(html).toContain('src="/jeu/assets/');
    expect(html).not.toContain("jeu-essai");
    expect(trials).toEqual([]);
    expect(first).toEqual([]);
    expect(html).not.toContain("first-");
    // Nor the source, nor the way to it.
    expect(files.filter((name) => name.endsWith(".map"))).toEqual([]);
  }, 20_000);

  it("as a trial, says so, lives at its own address, and still carries no development tool", async () => {
    vi.stubEnv("TRIAL_VERSION", "a-branch 1234567");
    const { first, html, modules, code, trials } = await page("trial");
    expect(modules.filter((id) => TOOLS.test(id))).toEqual([]);
    for (const tried of TRIED) expect(modules.some((id) => tried.test(id)), String(tried)).toBe(true);
    expect(code).toContain("a-branch 1234567");
    expect(html).toContain('src="/jeu-essai/assets/');
    expect(html).not.toContain('"/jeu/');
    expect(code).toContain("/jeu-essai/");
    expect(code).not.toContain("only-for-the-game");
    // What the trials replace is kept out of the first picture by a style sheet that blocks it, before any script.
    const rule = await readCovers(fileURLToPath(new URL("client/trial/trials", import.meta.url)));
    expect(first.map((it) => it.rule)).toEqual(rule ? [rule] : []);
    for (const { name } of first) expect(html).toContain(`<link rel="stylesheet" href="/jeu-essai/${name}">`);
    // The owner chooses on the site: nothing left in the page reads its address.
    for (const left of ["location.search", "location.hash", "document.URL", "searchParams", "URLSearchParams"]) expect(code.includes(left), left).toBe(false);
    expect(code).toContain(CHOICES);
    // The site offers every trial this version declares, and those only.
    const declared = await readTrials(fileURLToPath(new URL("client/trial/trials", import.meta.url)));
    expect(trials).toEqual([{ version: "a-branch 1234567", builtAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) as string, trials: declared }]);
    expect(modules.flatMap((id) => /\/trial\/trials\/(.+)\.ts$/.exec(id)?.[1] ?? []).sort()).toEqual(declared.map((it) => it.id).sort());
  }, 20_000);
});
