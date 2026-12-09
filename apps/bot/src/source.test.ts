import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { CODE_LIMITS, cleanPath, CodeRefusal, findInLines, lineWindow, listFolder, SourceCode, splitLineRef } from "./source.ts";
import { createCodeTools } from "./tools/code.ts";
import type { ToolContext } from "./tools/context.ts";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const temp: string[] = [];

function write(root: string, path: string, content: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

/** A small checkout: real files, plus everything the reader must never show. */
function makeRepo(options: { githubList?: string } = {}): string {
  const root = mkdtempSync(join(tmpdir(), "a9-source-"));
  const outside = mkdtempSync(join(tmpdir(), "a9-outside-"));
  temp.push(root, outside);
  write(root, ".env", "DISCORD_TOKEN=SECRET_TOKEN\n");
  write(outside, "secret.ts", "export const SECRET_TOKEN = 1;\n");
  write(root, "apps/bot/src/main.ts", "export const MAX_REPLY_STEPS = 6;\nconst prompt = `<donnees>\\n${x}\\n</donnees>`;\n");
  write(root, "apps/bot/src/tools/memory.ts", "export function howIWork() {}\n");
  write(root, "apps/bot/src/main.test.ts", "SECRET_TOKEN in a test\n");
  write(root, "apps/bot/src/.hidden.ts", "SECRET_TOKEN in a dotfile\n");
  write(root, "apps/bot/src/node_modules/x.ts", "SECRET_TOKEN in a dependency\n");
  write(root, "apps/bot/package.json", '{ "SECRET_TOKEN": 1 }\n');
  symlinkSync(join(root, ".env"), join(root, "apps/bot/src/leak.ts"));
  symlinkSync(outside, join(root, "apps/bot/src/outside"));
  write(root, "packages/core/src/content.ts", `export const long = "${"a".repeat(400)} the needle is here";\n`);
  write(root, "packages/db/src/big.ts", Array.from({ length: 300 }, (_, i) => `line ${String(i + 1)} hit`).join("\n"));
  write(root, "docs/bot.md", "# Bot\n\n## Tools\n\nmyCode reads the source.\n");
  write(root, "apps/web/src/client/app.tsx", "export function App() {}\n");
  write(root, "apps/web/src/client/app.test.tsx", "test\n");
  write(root, "apps/web/public/logo.png", "png");
  if (options.githubList !== undefined) write(root, "apps/bot/github-files.txt", options.githubList);
  return root;
}

afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

describe("cleanPath", () => {
  it("keeps a relative path, whatever its prefix", () => {
    expect(cleanPath("apps/bot/src/pipeline.ts")).toBe("apps/bot/src/pipeline.ts");
    expect(cleanPath("./apps/bot/src/")).toBe("apps/bot/src");
    expect(cleanPath("/app/packages/ai/src/reply.ts")).toBe("packages/ai/src/reply.ts");
    expect(cleanPath("`docs/bot.md`")).toBe("docs/bot.md");
    expect(cleanPath("/")).toBe("");
  });

  it("refuses anything that could lead elsewhere", () => {
    for (const bad of ["../.env", ".env", "apps/bot/src/../../../.env", "apps/web/.env.local", "apps//bot", "C:\\Windows", "~/x", "apps/bot/src/a b.ts", "%2e%2e/x"]) {
      expect(cleanPath(bad), bad).toBeNull();
    }
  });

  it("reads a line reference", () => {
    expect(splitLineRef("apps/bot/src/main.ts:42")).toEqual({ path: "apps/bot/src/main.ts", from: 42, to: undefined });
    expect(splitLineRef("docs/bot.md:10-20")).toEqual({ path: "docs/bot.md", from: 10, to: 20 });
    expect(splitLineRef("docs/bot.md")).toEqual({ path: "docs/bot.md" });
  });
});

describe("lineWindow", () => {
  const lines = Array.from({ length: 300 }, (_, i) => `l${String(i + 1)}`);

  it("gives 200 lines at most, and where to go on", () => {
    expect(lineWindow(lines)).toMatchObject({ from: 1, to: 200, total: 300, next: 201 });
    expect(lineWindow(lines, 250)).toMatchObject({ from: 250, to: 300, next: undefined });
    expect(lineWindow(lines, 10, 12).text).toBe("10| l10\n11| l11\n12| l12");
    expect(lineWindow(lines, 0, 1).text).toBe("1| l1");
  });

  it("stops early on long lines", () => {
    const long = Array.from({ length: 50 }, () => "x".repeat(1_000));
    const window = lineWindow(long);
    expect(window.to).toBeLessThan(50);
    expect(window.text.length).toBeLessThanOrEqual(CODE_LIMITS.chars);
    expect(window.next).toBe(window.to + 1);
  });

  it("refuses lines past the end", () => {
    expect(() => lineWindow(lines, 301)).toThrow(CodeRefusal);
    expect(() => lineWindow(lines, 20, 10)).toThrow(CodeRefusal);
  });
});

describe("findInLines", () => {
  const files = [{ path: "a.ts", lines: ["const MIN_SIMILARITY = 0.55;", "search by meaning", "meaning of the search"] }];

  it("finds the phrase in any case, else every word", () => {
    expect(findInLines(files, "min_similarity")).toMatchObject({ found: 1, allWords: false, results: [{ file: "a.ts", line: 1 }] });
    expect(findInLines(files, "search meaning")).toMatchObject({ found: 2, allWords: true });
    expect(findInLines(files, "nothing")).toMatchObject({ found: 0, results: [] });
  });
});

describe("listFolder", () => {
  it("gives every file under a folder at once", () => {
    const paths = ["apps/bot/src/tools/b.ts", "apps/bot/src/main.ts", "apps/bot/src/tools/a.ts", "docs/bot.md"];
    expect(listFolder(paths, "apps/bot/src")).toEqual({ files: ["main.ts", "tools/a.ts", "tools/b.ts"], more: undefined });
    expect(listFolder(paths, "apps/web")).toBeNull();
    const many = Array.from({ length: CODE_LIMITS.listed + 5 }, (_, i) => `docs/${String(i).padStart(3, "0")}.md`);
    expect(listFolder(many, "docs")).toMatchObject({ more: 5 });
  });
});

describe("SourceCode from the image", () => {
  const root = makeRepo();
  const fetch = vi.fn<typeof globalThis.fetch>();
  const source = new SourceCode({ repo: "owner/repo", sha: "dev", root, fetch });

  it("lists the folders it reads", async () => {
    const overview = await source.overview();
    expect(overview.inImage).toEqual([
      { folder: "apps/bot/src", files: 2 },
      { folder: "packages/core/src", files: 1 },
      { folder: "packages/db/src", files: 1 },
      { folder: "docs", files: 1 },
    ]);
    expect(overview.onGitHub).toEqual([
      { folder: "apps/web", files: 1 },
      { folder: "apps/screen", files: 0 },
    ]);
    expect(overview.note).toMatch(/main/);
  });

  it("never finds secrets, tests, dotfiles, dependencies or what links lead to", async () => {
    expect(await source.search("SECRET_TOKEN")).toMatchObject({ found: 0, results: [], files: [] });
  });

  it("finds a line with its file and number", async () => {
    const found = await source.search("max_reply_steps");
    expect(found.results).toEqual([{ file: "apps/bot/src/main.ts", line: 1, text: "export const MAX_REPLY_STEPS = 6;" }]);
    expect(found.notSearched).toMatch(/apps\/web/);
  });

  it("shows the match in a long line", async () => {
    const found = await source.search("the needle");
    expect(found.results[0]?.text).toMatch(/^….*the needle is here/);
  });

  it("caps the results and says where the rest is", async () => {
    const found = await source.search("hit", "packages/db");
    expect(found.found).toBe(300);
    expect(found.results).toHaveLength(CODE_LIMITS.results);
    expect(found.byFile).toEqual([{ file: "packages/db/src/big.ts", hits: 300 }]);
  });

  it("finds files by name too", async () => {
    expect((await source.search("memory")).files).toEqual(["apps/bot/src/tools/memory.ts"]);
  });

  it("reads a file as data, in windows", async () => {
    const read = await source.read("/app/packages/db/src/big.ts", 199);
    expect(read).toMatchObject({ path: "packages/db/src/big.ts", source: "image", from: 199, to: 300, total: 300 });
    expect("code" in read && read.code).toMatch(/^<donnees>\n199\| line 199 hit\n/);
  });

  it("keeps a tag in the code from closing the data block", async () => {
    const read = await source.read("apps/bot/src/main.ts");
    const code = "code" in read ? read.code : "";
    expect(code.match(/<\/donnees>/g)).toHaveLength(1);
    expect(code).toContain("<\\/donnees>");
  });

  it("lists a folder", async () => {
    expect(await source.read("apps/bot/src")).toEqual({ path: "apps/bot/src", files: ["main.ts", "tools/memory.ts"], more: undefined });
  });

  it("refuses anything outside its source", async () => {
    for (const path of [".env", "../.env", "apps/bot/src/../../../.env", "/etc/passwd", "apps/bot/src/leak.ts", "apps/bot/src/outside/secret.ts", "apps/bot/package.json", "apps/bot/src/main.test.ts", "apps/bot/src/node_modules/x.ts"]) {
      await expect(source.read(path), path).rejects.toThrow(CodeRefusal);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a file swapped for a link once listed", async () => {
    const swapped = makeRepo();
    const reader = new SourceCode({ repo: "owner/repo", sha: "dev", root: swapped, fetch });
    await reader.overview();
    rmSync(join(swapped, "apps/bot/src/tools/memory.ts"));
    symlinkSync(join(swapped, ".env"), join(swapped, "apps/bot/src/tools/memory.ts"));
    await expect(reader.read("apps/bot/src/tools/memory.ts")).rejects.toThrow(/sort de mon code/);
  });
});

describe("SourceCode on GitHub", () => {
  const list = "apps/web/src/client/app.tsx\napps/web/public/logo.png\napps/web/.env\n../etc/passwd\napps/bot/src/main.ts\napps/screen/src/server/main.ts\n";
  const root = makeRepo({ githubList: list });

  it("reads the site at the running commit, once", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response("export function App() {}\n")));
    const source = new SourceCode({ repo: "owner/repo", sha: SHA, root, fetch });
    const read = await source.read("apps/web/src/client/app.tsx");
    expect(read).toMatchObject({ source: "GitHub (0123456)", from: 1, to: 1, total: 1 });
    expect(fetch).toHaveBeenCalledWith(`https://raw.githubusercontent.com/owner/repo/${SHA}/apps/web/src/client/app.tsx`, expect.objectContaining({ redirect: "error" }));
    await source.read("apps/web/src/client/app.tsx");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("only knows the listed text files of the site and le direct", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const source = new SourceCode({ repo: "owner/repo", sha: SHA, root, fetch });
    expect((await source.overview()).onGitHub).toEqual([
      { folder: "apps/web", files: 1 },
      { folder: "apps/screen", files: 1 },
    ]);
    for (const path of ["apps/web/public/logo.png", "apps/web/.env", "apps/web/src/client/other.tsx"]) {
      await expect(source.read(path), path).rejects.toThrow(CodeRefusal);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads main when running from a checkout", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response("x\n")));
    const source = new SourceCode({ repo: "owner/repo", sha: "dev", root, fetch });
    const read = await source.read("apps/screen/src/server/main.ts");
    expect(fetch.mock.calls[0]?.[0]).toBe("https://raw.githubusercontent.com/owner/repo/main/apps/screen/src/server/main.ts");
    expect(read).toMatchObject({ source: "GitHub (main)", note: expect.stringMatching(/main/) as unknown });
  });

  it("turns GitHub's failures into refusals", async () => {
    const cases: [Response | Error, RegExp][] = [
      [new Response("Not Found", { status: 404 }), /pas sur GitHub/],
      [new Response("", { status: 500 }), /500/],
      [new Error("timeout"), /ne répond pas/],
      [new Response("x".repeat(CODE_LIMITS.githubBytes + 1)), /trop gros/],
      [new Response("x", { headers: { "content-length": "999999999" } }), /trop gros/],
    ];
    for (const [answer, reason] of cases) {
      const fetch = vi.fn<typeof globalThis.fetch>(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
      const source = new SourceCode({ repo: "owner/repo", sha: SHA, root, fetch });
      await expect(source.read("apps/web/src/client/app.tsx")).rejects.toThrow(reason);
    }
  });

  it("searches inside a file or a small folder of the site", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response("const a = 1;\nexport function App() {}\n")));
    const source = new SourceCode({ repo: "owner/repo", sha: SHA, root, fetch });
    const inside = await source.search("function app", "apps/web/src/client/app.tsx");
    expect(inside).toMatchObject({ found: 1, results: [{ file: "apps/web/src/client/app.tsx", line: 2 }], source: "GitHub (0123456)" });
    expect(await source.search("function app", "apps/web")).toMatchObject({ found: 1, results: [{ file: "apps/web/src/client/app.tsx", line: 2 }] });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("won't fetch a big folder of the site to search it", async () => {
    const many = Array.from({ length: CODE_LIMITS.githubSearch + 1 }, (_, i) => `apps/screen/src/f${String(i)}.ts`).join("\n");
    const fetch = vi.fn<typeof globalThis.fetch>();
    const source = new SourceCode({ repo: "owner/repo", sha: SHA, root: makeRepo({ githubList: many }), fetch });
    expect(await source.search("draw", "apps/screen")).toMatchObject({ found: 0, note: expect.stringMatching(/21 fichiers/) as unknown });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("still answers when some files of a folder can't be fetched", async () => {
    let calls = 0;
    const fetch = vi.fn<typeof globalThis.fetch>(() => (++calls === 1 ? Promise.reject(new Error("down")) : Promise.resolve(new Response("draw()\n"))));
    const list = "apps/screen/src/a.ts\napps/screen/src/b.ts\n";
    const source = new SourceCode({ repo: "owner/repo", sha: SHA, root: makeRepo({ githubList: list }), fetch });
    expect(await source.search("draw", "apps/screen")).toMatchObject({ found: 1, note: expect.stringMatching(/1 fichiers pas lus/) as unknown });
  });
});

describe("myCode", () => {
  const root = makeRepo();
  const opts = { toolCallId: "t", messages: [], context: {} };
  const run = (source: SourceCode | null, input: { query?: string; path?: string; from?: number; to?: number }) =>
    createCodeTools({ source } as unknown as ToolContext).myCode.execute(input, opts) as Promise<Record<string, unknown>>;
  const source = new SourceCode({ repo: "owner/repo", sha: "dev", root, fetch: vi.fn() });

  it("searches with a query, reads with a path, shows its folders with nothing", async () => {
    expect(await run(source, { query: "MAX_REPLY_STEPS" })).toMatchObject({ ok: true, found: 1 });
    expect(await run(source, { path: "packages/db/src/big.ts:120-121" })).toMatchObject({ ok: true, from: 120, to: 121 });
    expect(await run(source, {})).toMatchObject({ ok: true, version: "dev" });
  });

  it("refuses in words, never throws at the model", async () => {
    expect(await run(source, { path: "../.env" })).toMatchObject({ ok: false, refused: expect.stringMatching(/chemin refusé/) as unknown });
    expect(await run(null, {})).toMatchObject({ ok: false });
  });
});
