import { spawn } from "node:child_process";
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fingerprint, serverParts } from "../scripts/fingerprint.ts";

// An update restarts the game's server only when this fingerprint changes: what it misses would never reach the players.
const root = fileURLToPath(new URL("../../..", import.meta.url));
const ours = (name: string) => /^(apps|packages)\/.*\.ts$/.test(name);

/** Every file Node opens to run the real server, accounts included. The database doesn't answer, which it bears. */
async function loaded(): Promise<string[]> {
  const probe = createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => probe.once("listening", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  const hook = `import { registerHooks } from "node:module"; registerHooks({ load(url, context, next) { process.stderr.write("LOADED " + url + "\\n"); return next(url, context); } });`;
  const child = spawn(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(hook)}`, join(root, "apps/game/src/main.ts")], {
    env: { PATH: process.env.PATH, GAME_PORT: String(port), SITE_URL: "https://archive.example.org", GAME_SECRET: "s".repeat(32), GAME_DATABASE_URL: "postgres://nobody:nothing@127.0.0.1:1/none" },
  });
  let said = "";
  try {
    await new Promise<void>((resolve, reject) => {
      const hear = (text: Buffer) => {
        said += String(text);
        if (said.includes("game listening")) resolve();
      };
      child.stdout.on("data", hear);
      child.stderr.on("data", hear);
      child.once("exit", () => {
        reject(new Error(said));
      });
    });
  } finally {
    child.kill("SIGKILL");
  }
  return [...said.matchAll(/^LOADED (file:.*)$/gm)].map(([, url]) => relative(root, fileURLToPath(url ?? "")));
}

describe("what the server is made of", () => {
  it("is what Node really loads, packages included", async () => {
    const parts = [...serverParts(root).keys()];
    const files = await loaded();
    const mine = files.filter((file) => !file.includes("node_modules/"));
    // The user the bot makes for the game counts too, though the server doesn't load it.
    expect([...new Set(mine)].sort()).toEqual(parts.filter((name) => ours(name) && name !== "packages/db/src/game-role.ts").sort());
    const npm = new Set(files.flatMap((file) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(file)?.[1] ?? []));
    expect(npm.size).toBeGreaterThan(3);
    for (const name of npm) expect(parts.some((part) => part.startsWith(`npm ${name}@`)), name).toBe(true);
  }, 20_000);

  it("reads no other file of the repo", () => {
    // Only a trial reads files: its page. Anything else read that way has to be added to the fingerprint.
    const readers = [...serverParts(root)].filter(([name, source]) => ours(name) && /import\.meta|node:fs|node:worker_threads|node:child_process|process\.cwd/.test(source)).map(([name]) => name);
    expect(readers.sort()).toEqual(["apps/game/src/main.ts", "apps/game/src/pages.ts"]);
  });
});

describe("the fingerprint", () => {
  let copy: string;
  let before: string;
  const edit = (path: string, change: (text: string) => string) => {
    const text = readFileSync(join(copy, path), "utf8");
    expect(change(text), path).not.toBe(text);
    writeFileSync(join(copy, path), change(text));
  };
  const add = (path: string) => {
    appendFileSync(join(copy, path), "\n// changed\n");
  };
  const migrate = (sql: string) => {
    writeFileSync(join(copy, "packages/db/migrations/9999_next.sql"), sql);
  };

  beforeEach(() => {
    copy = mkdtempSync(join(tmpdir(), "a9-fingerprint-"));
    for (const path of ["apps", "packages", "docker", "docs", "docker-compose.yml", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
      cpSync(join(root, path), join(copy, path), { recursive: true, filter: (from) => !/\/(node_modules|dist|coverage|assets)$/.test(from) });
    }
    before = fingerprint(copy);
  });
  afterEach(() => {
    rmSync(copy, { recursive: true, force: true });
  });

  it("is the same for the same tree, wherever it is", () => {
    expect(before).toMatch(/^[0-9a-f]{64}$/);
    expect(before).toBe(fingerprint(root));
  });

  it.each<[string, () => void]>([
    ["its own code", () => { add("apps/game/src/world.ts"); }],
    ["what it imports from another package", () => { add("packages/game-protocol/src/protocol.ts"); }],
    ["what that imports in turn", () => { add("packages/game-protocol/src/land.ts"); }],
    ["what it loads only with accounts", () => { add("packages/db/src/game-store.ts"); }],
    ["its rights in the database", () => { add("packages/db/src/game-role.ts"); }],
    ["a column of its tables", () => { migrate('ALTER TABLE "game_players" ADD COLUMN "x" text;'); }],
    ["an index of its tables", () => { migrate('ALTER TABLE "skills" ADD COLUMN "x" text;--> statement-breakpoint\nDROP INDEX "game_moves_due";'); }],
    ["a column of the members", () => { migrate('ALTER TABLE "members" ADD COLUMN "x" text;'); }],
    ["a dependency", () => { edit("pnpm-lock.yaml", (text) => text.replaceAll(/\bws@8\.\d+\.\d+/g, "ws@8.99.0").replace(/(\n {6}ws:\n.*\n {8}version: ).*/, "$18.99.0")); }],
    ["a dependency of a dependency", () => { edit("pnpm-lock.yaml", (text) => text.replace(/( {2}sonic-boom@[\d.]+:\n {4}resolution: \{integrity: sha512-)/, "$1x")); }],
    ["its Dockerfile", () => { edit("docker/game.Dockerfile", (text) => text.replace("=96", "=90")); }],
    ["one of its networks", () => { edit("docker-compose.yml", (text) => text.replace(/^ {2}game-out:\n/m, "  game-out:\n    internal: true\n")); }],
  ])("changes with %s", (_, change) => {
    change();
    expect(fingerprint(copy)).not.toBe(before);
  });

  it("stays through what the server doesn't run", () => {
    for (const path of ["apps/bot/src/main.ts", "apps/web/src/server/main.ts", "apps/screen/src/server/main.ts", "apps/game/src/client/main.ts", "apps/game/src/trials.ts", "apps/game/scripts/crowd.ts"]) add(path);
    for (const path of ["packages/core/src/index.ts", "packages/db/src/schema.ts", "packages/db/src/index.ts", "packages/game-protocol/src/snapshot.ts", "packages/game-protocol/src/portrait.ts"]) add(path);
    for (const path of ["docs/site.md", "docker/web.Dockerfile", "docker/bot.Dockerfile", "docker/Caddyfile"]) appendFileSync(join(copy, path), "\n# changed\n");
    edit("apps/game/package.json", (text) => text.replace('"scripts": {', '"scripts": {\n    "x": "y",'));
    edit("pnpm-lock.yaml", (text) => text.replace(/( {2}(?:drizzle-orm|three)@[\d.]+:\n {4}resolution: \{integrity: sha512-)/g, "$1x"));
    edit("docker-compose.yml", (text) => text.replace("mem_limit: 448m", "mem_limit: 449m"));
    migrate('CREATE TABLE "bookmarks" ("member_id" text);--> statement-breakpoint\nALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade;');
    expect(fingerprint(copy)).toBe(before);
  });

  it("stops the build rather than missing something", () => {
    writeFileSync(join(copy, "apps/game/src/server.ts"), "export const load = (name: string) => import(name);");
    expect(() => fingerprint(copy)).toThrow("can't be followed");
    writeFileSync(join(copy, "apps/game/src/server.ts"), 'import "drizzle-orm";');
    expect(() => fingerprint(copy)).toThrow("isn't a dependency of apps/game");
  });
});
