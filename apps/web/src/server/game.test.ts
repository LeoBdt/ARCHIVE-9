import { createDb, createScreenKey, grantSiteAdmin, syncGuildMembers } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { readTicket } from "@archive-9/game-protocol/ticket";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type AuthPort } from "./app.ts";
import { parseWebEnv } from "./env.ts";

const url = process.env.TEST_DATABASE_URL;
const OWNER = "100000000000000001";
const ADMIN = "100000000000000002";
const MEMBER = "100000000000000003";
const LEFT = "100000000000000004";
const SITE = "https://archive.example.org";
const SECRET = "s".repeat(32);

const fakeAuth: AuthPort = {
  handler: () => Promise.resolve(new Response("auth")),
  discordId: (headers) => Promise.resolve(headers.get("x-test-user")),
};

describe.skipIf(!url)("the game, while only the owner may play", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let app: ReturnType<typeof createApp>;
  let kiosk: string;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    const member = (id: string, name: string) => ({ id, username: name, displayName: null, isBot: false, isKnownAiBot: false });
    const here = [member(OWNER, "leo"), member(ADMIN, "ada"), member(MEMBER, "tom")];
    await syncGuildMembers(conn.db, [...here, member(LEFT, "parti")]);
    await syncGuildMembers(conn.db, here);
    await grantSiteAdmin(conn.db, ADMIN, OWNER);
    kiosk = `a9_ecran=${(await createScreenKey(conn.db, OWNER, "Bureau")).key}`;
    const dist = await mkdtemp(join(tmpdir(), "a9-game-"));
    const [site, game] = [join(dist, "client"), join(dist, "jeu")];
    await mkdir(site);
    await mkdir(join(game, "assets"), { recursive: true });
    await writeFile(join(site, "index.html"), "<!doctype html><title>ARCHIVE-9</title>");
    await writeFile(join(game, "index.html"), "<!doctype html><title>Le jeu</title>");
    await writeFile(join(game, "assets", "main-abc.js"), "play()");
    app = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: site, siteUrl: SITE, game: { dir: game, secret: SECRET } });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  const ask = (path: string, headers: Record<string, string>, method = "GET") => app.request(path, { method, headers: { origin: SITE, ...headers } });
  /** Everything a visitor can see of an answer; the durations change each time. */
  const seen = async (response: Response) => {
    const headers = [...response.headers].filter(([name]) => name !== "server-timing");
    return { status: response.status, headers, body: await response.text() };
  };

  it("lets the owner in", async () => {
    for (const path of ["/jeu", "/jeu/"]) {
      const page = await ask(path, { "x-test-user": OWNER });
      expect(await page.text()).toContain("Le jeu");
      expect(page.headers.get("cache-control")).toBe("no-store");
    }
    const file = await ask("/jeu/assets/main-abc.js", { "x-test-user": OWNER });
    expect(await file.text()).toBe("play()");
    expect(file.headers.get("content-type")).toContain("javascript");
    expect(file.headers.get("cache-control")).toMatch(/^private,/);
    const old = await ask("/jeu/assets/old.js", { "x-test-user": OWNER });
    expect(old.status).toBe(404);
    expect(old.headers.get("cache-control")).toBe("no-store");
    expect(await (await ask("/jeu/assets/..%2f..%2fclient/index.html", { "x-test-user": OWNER })).text()).not.toContain("ARCHIVE-9");
  });

  it("gives the owner a ticket the game's server can read", async () => {
    const response = await ask("/api/jeu/ticket", { "x-test-user": OWNER }, "POST");
    const { ticket } = (await response.json()) as { ticket: string };
    expect(readTicket(SECRET, ticket)).toMatchObject({ memberId: OWNER, name: "leo", manyWindows: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await ask("/api/jeu/ticket", { "x-test-user": OWNER, origin: "https://evil.example" }, "POST")).status).toBe(403);
  });

  it("answers everyone else like an address that doesn't exist", async () => {
    const others = { nobody: {}, admin: { "x-test-user": ADMIN }, member: { "x-test-user": MEMBER }, left: { "x-test-user": LEFT }, kiosk: { cookie: kiosk } };
    const pairs = [
      ["/jeu", "/nulle", "GET"],
      ["/jeu/", "/nulle/", "GET"],
      ["/jeu/assets/main-abc.js", "/nulle/assets/main-abc.js", "GET"],
      ["/assets/main-abc.js", "/assets/nulle.js", "GET"],
      ["/api/jeu/ticket", "/api/nulle/ticket", "POST"],
      ["/api/jeu/ticket", "/api/nulle/ticket", "GET"],
      ["/api/jeu/monde", "/api/nulle/monde", "GET"],
      ["/api/jeu/monde", "/api/nulle/monde", "POST"],
    ] as const;
    for (const [who, headers] of Object.entries(others)) {
      for (const [path, unknown, method] of pairs) {
        expect({ who, path, ...(await seen(await ask(path, headers, method))) }).toEqual({ who, path, ...(await seen(await ask(unknown, headers, method))) });
      }
    }
  });
});

describe("the game's secret", () => {
  const base = { DATABASE_URL: "postgres://a@b/c", SITE_URL: SITE, SITE_OWNER_ID: OWNER, DISCORD_GUILD_ID: OWNER, DISCORD_CLIENT_ID: "x", DISCORD_CLIENT_SECRET: "x", BETTER_AUTH_SECRET: SECRET };

  it("may be missing or empty, never short", () => {
    expect(parseWebEnv(base).GAME_SECRET).toBeUndefined();
    expect(parseWebEnv({ ...base, GAME_SECRET: "" }).GAME_SECRET).toBeUndefined();
    expect(parseWebEnv({ ...base, GAME_SECRET: SECRET }).GAME_SECRET).toBe(SECRET);
    expect(() => parseWebEnv({ ...base, GAME_SECRET: "short" })).toThrow("GAME_SECRET");
  });
});
