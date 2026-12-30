import { createDb, createScreenKey, grantSiteAdmin, syncGuildMembers } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { readTicket } from "@archive-9/game-protocol/ticket";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type AuthPort } from "./app.ts";
import { fromTrial } from "./game.ts";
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
    ] as const;
    for (const [who, headers] of Object.entries(others)) {
      for (const [path, unknown, method] of pairs) {
        expect({ who, path, ...(await seen(await ask(path, headers, method))) }).toEqual({ who, path, ...(await seen(await ask(unknown, headers, method))) });
      }
    }
  });
});

describe.skipIf(!url)("a trial of the game, beside the real one", () => {
  const TRIAL_SECRET = "t".repeat(32);
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let app: ReturnType<typeof createApp>;
  let without: ReturnType<typeof createApp>;
  /** What the trial's server was asked, and whether it is there. */
  const asked: { url: string; headers: Record<string, string> }[] = [];
  let up = true;

  const trialServer: typeof fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    asked.push({ url: address, headers: Object.fromEntries(new Headers(init?.headers)) });
    if (!up) return Promise.reject(new TypeError("fetch failed"));
    const { pathname } = new URL(address);
    if (pathname === "/jeu-essai/") return Promise.resolve(new Response("<title>Essai</title>", { headers: { "content-type": "text/html; charset=utf-8", "set-cookie": "a=b", "x-other": "1" } }));
    if (pathname === "/jeu-essai/assets/main-abc.js") return Promise.resolve(new Response("try()", { headers: { "content-type": "text/javascript" } }));
    if (pathname === "/jeu-essai/assets/away.js") return Promise.resolve(new Response(null, { status: 302, headers: { location: "https://evil.example" } }));
    return Promise.resolve(new Response("not found", { status: 404 }));
  };

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    const member = (id: string, name: string) => ({ id, username: name, displayName: null, isBot: false, isKnownAiBot: false });
    await syncGuildMembers(conn.db, [member(OWNER, "leo"), member(ADMIN, "ada"), member(MEMBER, "tom")]);
    await grantSiteAdmin(conn.db, ADMIN, OWNER);
    const site = join(await mkdtemp(join(tmpdir(), "a9-trial-")), "client");
    await mkdir(site);
    await writeFile(join(site, "index.html"), "<!doctype html><title>ARCHIVE-9</title>");
    const deps = { db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: site, siteUrl: SITE, game: { dir: null, secret: SECRET } };
    app = createApp({ ...deps, trial: { url: "http://game-essai:8091", secret: TRIAL_SECRET, fetch: trialServer } });
    without = createApp(deps);
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  const ask = (path: string, headers: Record<string, string>, method = "GET", to = app) => to.request(path, { method, headers: { origin: SITE, ...headers } });
  const seen = async (response: Response) => ({ status: response.status, headers: [...response.headers].filter(([name]) => name !== "server-timing"), body: await response.text() });
  const owner = { "x-test-user": OWNER };

  it("shows the owner the trial's page and files, and lets nothing else through", async () => {
    up = true;
    asked.length = 0;
    for (const path of ["/jeu-essai", "/jeu-essai/", "/jeu-essai?beau=1&ui=2"]) {
      const page = await ask(path, { ...owner, cookie: "session=secret" });
      expect([page.status, await page.text()]).toEqual([200, "<title>Essai</title>"]);
      expect(page.headers.get("cache-control")).toBe("no-store");
      expect(page.headers.get("content-security-policy")).toContain("script-src 'self'");
      expect([page.headers.get("set-cookie"), page.headers.get("x-other")]).toEqual([null, null]);
    }
    const file = await ask("/jeu-essai/assets/main-abc.js", { ...owner, range: "bytes=0-" });
    expect(await file.text()).toBe("try()");
    expect(file.headers.get("cache-control")).toMatch(/^private,/);
    // Neither the session nor what is after the ? reaches the trial.
    expect(asked[0]).toEqual({ url: "http://game-essai:8091/jeu-essai/", headers: {} });
    expect(asked.at(-1)).toEqual({ url: "http://game-essai:8091/jeu-essai/assets/main-abc.js", headers: { range: "bytes=0-" } });
    for (const path of ["/jeu-essai/assets/gone.js", "/jeu-essai/assets/away.js"]) {
      const gone = await ask(path, owner);
      expect([gone.status, gone.headers.get("cache-control"), gone.headers.get("location")]).toEqual([404, "no-store", null]);
    }
  });

  it("tells the owner when nothing is being tried", async () => {
    up = false;
    const page = await ask("/jeu-essai", owner);
    expect([page.status, page.headers.get("cache-control")]).toEqual([404, "no-store"]);
    expect(await page.text()).toContain("Aucun essai en cours");
    expect((await ask("/jeu-essai/assets/main-abc.js", owner)).status).toBe(404);
    // The rest of the site doesn't notice.
    expect((await ask("/api/me", owner)).status).toBe(200);
  });

  it("gives a ticket for the trial only", async () => {
    const { ticket } = (await (await ask("/api/jeu-essai/ticket", owner, "POST")).json()) as { ticket: string };
    expect(readTicket(TRIAL_SECRET, ticket)).toMatchObject({ memberId: OWNER, manyWindows: true });
    expect(readTicket(SECRET, ticket)).toBeNull();
  });

  it("reads the real data and never changes it", async () => {
    const from = { ...owner, referer: `${SITE}/jeu-essai/?beau=1` };
    expect((await ask("/api/me", from)).status).toBe(200);
    expect((await ask("/api/jeu-essai/ticket", from, "POST")).status).toBe(200);
    for (const path of ["/api/settings", "/api/jeu/ticket", "/api/access"]) {
      const refused = await ask(path, from, "POST");
      expect([refused.status, await refused.json()]).toEqual([403, { error: "trial_read_only" }]);
    }
    // The same request from the site itself goes on.
    expect((await ask("/api/jeu/ticket", { ...owner, referer: `${SITE}/jeu/` }, "POST")).status).toBe(200);
  });

  it("answers everyone else like an address that doesn't exist, on or off, set up or not", async () => {
    const others = { nobody: {}, admin: { "x-test-user": ADMIN }, member: { "x-test-user": MEMBER } };
    const pairs = [
      ["/jeu-essai", "/nulle", "GET"],
      ["/jeu-essai/", "/nulle/", "GET"],
      ["/jeu-essai/ws", "/nulle/ws", "GET"],
      ["/jeu-essai/assets/main-abc.js", "/nulle/assets/main-abc.js", "GET"],
      ["/api/jeu-essai/ticket", "/api/nulle/ticket", "POST"],
      ["/api/jeu-essai/ticket", "/api/nulle/ticket", "GET"],
    ] as const;
    asked.length = 0;
    for (up of [true, false]) {
      for (const [who, person] of Object.entries(others)) {
        // A page that claims to come from the trial learns nothing either.
        for (const headers of [person, { ...person, referer: `${SITE}/jeu-essai/` }]) {
          for (const [path, unknown, method] of pairs) {
            const answer = { who, path, ...(await seen(await ask(path, headers, method))) };
            expect(answer).toEqual({ who, path, ...(await seen(await ask(unknown, headers, method))) });
            expect(answer).toEqual({ who, path, ...(await seen(await ask(path, headers, method, without))) });
          }
        }
      }
    }
    expect(asked).toEqual([]);
    // Not set up, the owner has nothing there either.
    expect(await seen(await ask("/jeu-essai", owner, "GET", without))).toEqual(await seen(await ask("/nulle", owner, "GET", without)));
  });
});

describe("where a request comes from", () => {
  it("knows the trial's page from the others", () => {
    for (const from of [`${SITE}/jeu-essai`, `${SITE}/jeu-essai/`, `${SITE}/jeu-essai?ui=2`, `${SITE}/jeu-essai/assets/worker.js`, "http://localhost:5210/jeu-essai/"]) expect(fromTrial(from), from).toBe(true);
    for (const from of [undefined, "", SITE, `${SITE}/jeu/`, `${SITE}/jeu-essais`, `${SITE}/?a=/jeu-essai/`]) expect(fromTrial(from), from).toBe(false);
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

  it("is never the trial's, and a bad one for the trial doesn't stop the site", () => {
    const trial = (value?: string) => parseWebEnv({ ...base, GAME_SECRET: SECRET, GAME_TRIAL_SECRET: value }).GAME_TRIAL_SECRET;
    expect(trial("t".repeat(32))).toBe("t".repeat(32));
    for (const unusable of [undefined, "", "short", SECRET]) expect(trial(unusable)).toBeUndefined();
  });
});
