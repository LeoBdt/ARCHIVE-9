import { createDb, createScreenKey, gamePlayerIds, grantSiteAdmin, noteTrialOpened, readTesterDates, readTesters, readTrialChoices, readTrialLog, saveTester, saveTrialChoice, schema, settingHistory, syncGuildMembers, TRIAL_LOG_MAX } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { toLook } from "@archive-9/game-protocol/look";
import { worldSnapshot } from "@archive-9/game-protocol/snapshot";
import { readTicket } from "@archive-9/game-protocol/ticket";
import { eq } from "drizzle-orm";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, type AuthPort } from "./app.ts";
import { fromTrial, SETTINGS_PAGE, TRIAL_TEXT_MAX, WAYS_PAGE } from "./game.ts";
import { parseWebEnv } from "./env.ts";

const url = process.env.TEST_DATABASE_URL;
const OWNER = "100000000000000001";
const ADMIN = "100000000000000002";
const MEMBER = "100000000000000003";
const LEFT = "100000000000000004";
const PLAYS = "100000000000000005";
const SETS = "100000000000000006";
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
    app = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: site, siteUrl: SITE, game: { dir: game, secret: SECRET, saves: true } });
    await saveTester(conn.db, MEMBER, "settings", OWNER);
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

  it("gives the owner their own game, checked, and nobody else's", async () => {
    const mine = async () => (await (await ask("/api/jeu/compte", { "x-test-user": OWNER })).json());
    const nothing = { found: [], owned: [], pets: [], emotes: [], look: null, pet: null, options: null, notes: null };
    expect(await mine()).toEqual(nothing);
    // Reading it isn't playing: they never came in.
    expect(await gamePlayerIds(conn.db)).toEqual(new Set());
    const at = new Date("2026-12-31T10:00:00.000Z");
    await conn.db.insert(schema.gamePlayers).values([
      { memberId: OWNER, pet: "renard", options: { amb: false }, look: { from: "another version" } },
      { memberId: ADMIN, pet: "roy" },
    ]);
    await conn.db.insert(schema.gameDiscoveries).values([
      { memberId: OWNER, kind: "secret", placeId: "la-grotte", foundAt: at },
      { memberId: ADMIN, kind: "sub", placeId: "mill", foundAt: at },
    ]);
    expect(await mine()).toEqual({ ...nothing, pet: "renard", options: { amb: false }, found: [{ kind: "secret", id: "la-grotte", at: at.toISOString() }] });
    // Neither named in the address nor asked for in any other way.
    expect(await (await ask(`/api/jeu/compte?id=${ADMIN}`, { "x-test-user": OWNER })).json()).toMatchObject({ pet: "renard" });
  });

  describe("their picture and the model", () => {
    const CODE = toLook({ skin: "#e0ac85" });
    const portrait = async (body?: unknown) => {
      const response = await app.request("/api/jeu/portrait", { method: body === undefined ? "GET" : "POST", headers: { origin: SITE, "x-test-user": OWNER, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    };
    const rows = () => conn.db.select().from(schema.gamePortraits);
    beforeAll(async () => {
      await conn.db.update(schema.members).set({ avatar: "3f1c" }).where(eq(schema.members.id, OWNER));
    });
    beforeEach(() => conn.db.delete(schema.gamePortraits));

    it("asks for nothing until they agree, and once when they do", async () => {
      expect(await portrait()).toEqual({ status: 200, body: { avatar: "3f1c", cap: false, answer: null } });
      expect(await rows()).toEqual([]);
      const waiting = { avatar: "3f1c", cap: false, answer: { state: "waiting", subject: null, says: null, look: null } };
      expect((await portrait({ avatar: "3f1c", look: CODE })).body).toEqual(waiting);
      expect((await portrait({ avatar: "3f1c", look: CODE })).body).toEqual(waiting);
      expect(await rows()).toMatchObject([{ memberId: OWNER, avatar: "3f1c", code: CODE, status: "waiting" }]);
      await conn.db.update(schema.gamePortraits).set({ status: "redo", look: { ...CODE, head: "cap" }, subject: "person", says: "Une casquette.", costUsd: 0.001 });
      const answer = { state: "redo", subject: "person", says: "Une casquette.", look: { ...CODE, head: "cap" } };
      expect((await portrait({ avatar: "3f1c", look: CODE })).body).toMatchObject({ answer });
      expect((await portrait()).body).toMatchObject({ answer });
      expect(await rows()).toHaveLength(1);
    });

    it("takes no paid piece, no address and no picture of someone else", async () => {
      for (const wrong of [null, {}, { avatar: "3f1c", look: { ...CODE, head: "crown" } }, { avatar: "3f1c/../x", look: CODE }, { avatar: "3f1c", look: CODE, memberId: ADMIN }]) expect((await portrait(wrong)).status).toBe(400);
      expect((await portrait({ avatar: "bbbb", look: CODE })).body).toMatchObject({ avatar: "3f1c", answer: { state: "gone" } });
      expect(await rows()).toEqual([]);
    });

    it("says when the day's budget is spent, or their own requests", async () => {
      await conn.db.insert(schema.gamePortraits).values({ memberId: ADMIN, avatar: "aa", code: CODE, status: "ok", costUsd: 0.05 });
      expect((await portrait()).body).toMatchObject({ cap: true, answer: null });
      expect((await portrait({ avatar: "3f1c", look: CODE })).body).toMatchObject({ answer: { state: "cap" } });
      expect(await rows()).toHaveLength(1);
      await conn.db.delete(schema.gamePortraits);
      await conn.db.insert(schema.gamePortraits).values([1, 2, 3].map(() => ({ memberId: OWNER, avatar: "3f1c", code: CODE, status: "down" })));
      expect((await portrait({ avatar: "3f1c", look: CODE })).body).toMatchObject({ answer: { state: "many" } });
    });
  });

  it("has no account to give when the game keeps none", async () => {
    const without = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: null, siteUrl: SITE, game: { dir: null, secret: SECRET } });
    const at = (path: string) => without.request(path, { headers: { origin: SITE, "x-test-user": OWNER } });
    expect(await seen(await at("/api/jeu/compte"))).toEqual(await seen(await at("/api/nulle/compte")));
  });

  it("answers everyone else like an address that doesn't exist", async () => {
    // The member is let into the trial: the real game stays closed to them.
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
      ["/api/jeu/compte", "/api/nulle/compte", "GET"],
      [`/api/jeu/compte?id=${OWNER}`, "/api/nulle/compte", "GET"],
      ["/api/jeu/compte", "/api/nulle/compte", "POST"],
      ["/api/jeu/portrait", "/api/nulle/portrait", "GET"],
      ["/api/jeu/portrait", "/api/nulle/portrait", "POST"],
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
  /** What it declares, as its server sends it, and what it says of itself. */
  let list = "";
  let status = "";
  const LIST = {
    version: "a-branch 1234567",
    trials: [
      { id: "beau", name: "Rendu", variants: [{ id: "complet", name: "complet" }, { id: "leger", name: "léger" }], default: "complet" },
      { id: "ui", name: "Interface", variants: [], default: "on" },
    ],
  };

  const trialServer: typeof fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    asked.push({ url: address, headers: Object.fromEntries(new Headers(init?.headers)) });
    if (!up) return Promise.reject(new TypeError("fetch failed"));
    const { pathname } = new URL(address);
    if (pathname === "/jeu-essai/") return Promise.resolve(new Response("<head><title>Essai</title></head>", { headers: { "content-type": "text/html; charset=utf-8", "set-cookie": "a=b", "x-other": "1" } }));
    if (pathname === "/jeu-essai/assets/main-abc.js") return Promise.resolve(new Response("try()", { headers: { "content-type": "text/javascript" } }));
    if (pathname === "/jeu-essai/assets/away.js") return Promise.resolve(new Response(null, { status: 302, headers: { location: "https://evil.example" } }));
    if (pathname === "/jeu-essai/status" && status) return Promise.resolve(new Response(status));
    if (pathname === "/jeu-essai/trials.json" && list) return Promise.resolve(new Response(list, { headers: { "content-length": String(Buffer.byteLength(list)) } }));
    return Promise.resolve(new Response("not found", { status: 404 }));
  };

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    const member = (id: string, name: string) => ({ id, username: name, displayName: null, isBot: false, isKnownAiBot: false });
    await syncGuildMembers(conn.db, [member(OWNER, "leo"), member(ADMIN, "ada"), member(MEMBER, "tom"), member(PLAYS, "nina"), member(SETS, "sam")]);
    await grantSiteAdmin(conn.db, ADMIN, OWNER);
    await saveTester(conn.db, PLAYS, "play", OWNER);
    await saveTester(conn.db, SETS, "settings", OWNER);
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
      expect([page.status, await page.text()]).toEqual([200, '<head><meta name="trial-choices" content="{}" data-settings="/jeu-reglages"><title>Essai</title></head>']);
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

  it("lets the trial's page read the world, with or without the real game beside it", async () => {
    const alone = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: null, siteUrl: SITE, trial: { url: "http://game-essai:8091", secret: TRIAL_SECRET, fetch: trialServer } });
    for (const to of [app, alone]) {
      for (const id of [OWNER, PLAYS]) {
        const from = { "x-test-user": id, referer: `${SITE}/jeu-essai/` };
        const world = await ask("/api/jeu/monde", from, "GET", to);
        expect(world.status).toBe(200);
        expect(worldSnapshot.safeParse(await world.json()).success).toBe(true);
        expect((await ask("/api/jeu/attente", from, "GET", to)).status).toBe(200);
      }
      // The page asking changes nothing for someone who isn't let in.
      expect((await ask("/api/jeu/monde", { "x-test-user": ADMIN, referer: `${SITE}/jeu-essai/` }, "GET", to)).status).toBe(404);
    }
    // Without a trial, having been let in opens nothing.
    expect((await ask("/api/jeu/monde", { "x-test-user": PLAYS }, "GET", without)).status).toBe(404);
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

  interface View {
    running: boolean;
    version: { name: string; href: string | null } | null;
    facts: { label: string; value?: string; at?: string; share?: number }[];
    log: { by: string | null; what: string; from: string | null; to: string }[];
    items: { id: string; choice: string; choices: { id: string }[] }[];
  }
  const controls = async () => {
    const answer = await ask("/api/settings/trials", owner);
    expect(answer.status).toBe(200);
    return (await answer.json()) as View;
  };
  const choose = (body: unknown, headers: Record<string, string> = owner) => app.request("/api/settings/trials", { method: "POST", headers: { origin: SITE, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const chosen = async () => /name="trial-choices" content="([^"]*)"/.exec(await (await ask("/jeu-essai", owner)).text())?.[1]?.replaceAll("&#34;", '"');

  it("lets the owner set what the running version declares, and hands it to the page", async () => {
    up = true;
    list = JSON.stringify(LIST);
    const view = await controls();
    expect(view.running).toBe(true);
    // A version from before it could say more: its name, and its commit.
    expect([view.version, view.facts]).toEqual([{ name: "a-branch 1234567", href: "https://github.com/LeoBdt/ARCHIVE-9/commit/1234567" }, []]);
    expect(view.items.map((it) => [it.id, it.choice, it.choices.map((one) => one.id)])).toEqual([
      ["beau", "complet", ["off", "complet", "leger"]],
      ["ui", "on", ["off", "on"]],
    ]);

    // From a version that had something else: ignored, then forgotten at the next choice.
    await saveTrialChoice(conn.db, "old", "on", ["old"], OWNER);
    expect((await controls()).items.map((it) => it.id)).toEqual(["beau", "ui"]);
    const [one, two] = await Promise.all([choose({ id: "beau", choice: "leger" }), choose({ id: "ui", choice: "off" })]);
    expect([one.status, two.status]).toEqual([200, 200]);
    expect((await controls()).items.map((it) => it.choice)).toEqual(["leger", "off"]);
    expect(JSON.parse((await chosen()) ?? "")).toEqual({ beau: "leger", ui: "off" });

    // A variant that is gone counts as no choice.
    list = JSON.stringify({ ...LIST, trials: [{ ...LIST.trials[0], variants: [{ id: "complet", name: "complet" }] }] });
    expect((await controls()).items.map((it) => it.choice)).toEqual(["complet"]);
  });

  it("refuses what isn't declared, and any change asked by the trial itself", async () => {
    list = JSON.stringify(LIST);
    const before = await readTrialChoices(conn.db);
    for (const [body, status] of [[{ id: "other", choice: "on" }, 409], [{ id: "beau", choice: "on" }, 409], [{ id: "ui" }, 400], [null, 400]] as const) expect((await choose(body)).status, JSON.stringify(body)).toBe(status);
    expect((await choose({ id: "ui", choice: "on" }, { ...owner, referer: `${SITE}/jeu-essai/` })).status).toBe(403);
    up = false;
    expect((await choose({ id: "ui", choice: "on" })).status).toBe(409);
    expect(await readTrialChoices(conn.db)).toEqual(before);
  });

  it("keeps the settings page whole when the trial is stopped or broken", async () => {
    up = false;
    expect(await controls()).toMatchObject({ running: false, version: null, facts: [], link: null, says: "Aucun essai ne tourne.", items: [] });
    up = true;
    for (list of ["", "{", "[]", '{"version":1,"trials":[]}', '{"version":"a","trials":[{"id":"x"}]}', JSON.stringify({ ...LIST, version: "v".repeat(TRIAL_TEXT_MAX) }), JSON.stringify({ ...LIST, trials: [{ ...LIST.trials[0], default: "gone" }] })]) {
      expect(await controls(), list.slice(0, 40)).toMatchObject({ running: true, says: "Cet essai ne dit pas ce qu'on peut y régler.", items: [] });
      expect((await ask("/api/settings", owner)).status).toBe(200);
      // The rest of the page goes on: who enters, and who may be added.
      expect((await ask("/api/settings/trials/people", owner)).status).toBe(200);
      expect((await choose({ all: "default" })).status).toBe(409);
    }
    list = JSON.stringify({ version: "a", trials: [] });
    expect(await controls()).toMatchObject({ running: true, version: { name: "a", href: null }, facts: [], items: [] });
  });

  it("says when the version was built, how its server is doing, and nothing it didn't say", async () => {
    up = true;
    list = JSON.stringify({ ...LIST, builtAt: "2026-12-30T10:00:00.000Z", trials: [{ ...LIST.trials[0], about: "La lumière." }] });
    status = JSON.stringify({ startedAt: "2026-12-30T10:05:00.000Z", players: 2, memory: 64 * 1024 * 1024, memoryMax: 128 * 1024 * 1024 });
    const view = await controls();
    expect(view.items).toMatchObject([{ id: "beau", about: "La lumière.", first: "complet" }]);
    expect(view.facts).toEqual([
      { label: "construite", at: "2026-12-30T10:00:00.000Z" },
      { label: "démarrée", at: "2026-12-30T10:05:00.000Z" },
      { label: "joueurs connectés", value: "2" },
      { label: "de mémoire, sur 128", value: "64 Mo", share: 0.5 },
    ]);
    for (status of ["{", "[]", '{"startedAt":"yesterday","players":1,"memory":1,"memoryMax":null}', '{"startedAt":"2026-12-30T10:05:00.000Z","players":-1,"memory":1,"memoryMax":null}', "a".repeat(TRIAL_TEXT_MAX + 1)]) expect((await controls()).facts.map((it) => it.label), status.slice(0, 40)).toEqual(["construite"]);
    // A date that isn't one costs only itself.
    list = JSON.stringify({ ...LIST, builtAt: "soon" });
    expect((await controls()).facts.map((it) => it.label)).toEqual([]);
    status = "";
  });

  it("follows a new version by itself, whatever was chosen for the one before", async () => {
    up = true;
    const [beau, ui] = LIST.trials;
    const items = async () => (await controls()).items.map((it) => [it.id, it.choice, (it as unknown as { first: string }).first]);
    list = JSON.stringify(LIST);
    await choose({ all: "default" });
    await choose({ id: "beau", choice: "leger" });
    await choose({ id: "ui", choice: "off" });
    const logged = (await controls()).log.slice(0, 2);
    expect(logged).toMatchObject([{ what: "Interface", to: "éteint" }, { what: "Rendu", to: "léger" }]);

    // One variant gone, one trial gone, a new one: each at its default, so nothing reads as changed.
    const nuit = { id: "nuit", name: "Nuit", variants: [], default: "off" };
    list = JSON.stringify({ ...LIST, trials: [{ ...beau, variants: [{ id: "complet", name: "complet" }, { id: "brume", name: "brume" }] }, nuit] });
    expect(await items()).toEqual([["beau", "complet", "complet"], ["nuit", "off", "off"]]);
    // The page handed to the game carries what was stored, and the game falls back the same way (trials.test.ts).
    expect(JSON.parse((await chosen()) ?? "")).toEqual({ beau: "leger", ui: "off" });
    // The history keeps the words of its time, though nothing declares them any more.
    expect((await controls()).log.slice(0, 2)).toEqual(logged);
    // A page opened before the new version can't choose what is gone.
    expect((await choose({ id: "beau", choice: "leger" })).status).toBe(409);
    expect((await choose({ id: "ui", choice: "on" })).status).toBe(409);
    // The first change is told from the default in force, and drops the trial that is gone.
    const after = (await (await choose({ id: "beau", choice: "brume" })).json()) as View;
    expect(after.log[0]).toMatchObject({ what: "Rendu", from: "complet", to: "brume" });
    expect(await readTrialChoices(conn.db)).toEqual({ beau: "brume" });

    // Its variants all gone, then the trial that had none gets some.
    list = JSON.stringify({ ...LIST, trials: [{ ...beau, variants: [], default: "on" }, { ...ui, variants: [{ id: "a", name: "A" }], default: "a" }] });
    await saveTrialChoice(conn.db, "ui", "on", ["beau", "ui"], OWNER);
    expect(await items()).toEqual([["beau", "on", "on"], ["ui", "a", "a"]]);
    await choose({ all: "default" });
  });

  it("puts every trial back to what it starts with, or off, and logs who did what", async () => {
    up = true;
    list = JSON.stringify(LIST);
    const lines = async (id = OWNER) => ((await (await ask("/api/settings/trials", { "x-test-user": id })).json()) as View).log;
    await choose({ all: "default" });
    expect(await readTrialChoices(conn.db)).toEqual({});
    await choose({ id: "beau", choice: "leger" }, { "x-test-user": SETS });
    // Already so: nothing to tell.
    await choose({ id: "beau", choice: "leger" });
    const off = (await (await choose({ all: "off" })).json()) as View;
    expect(off.items.map((it) => it.choice)).toEqual(["off", "off"]);
    expect((await lines()).slice(0, 3)).toMatchObject([
      { by: "leo", what: "Tout", from: null, to: "éteint" },
      { by: "sam", what: "Rendu", from: "complet", to: "léger" },
      { by: "leo", what: "Tout", from: null, to: "par défaut" },
    ]);
    for (const [body, answer] of [[{ all: "on" }, 400], [{ all: "off", referer: true }, 403]] as const) expect((await choose({ all: body.all }, "referer" in body ? { ...owner, referer: `${SITE}/jeu-essai/` } : owner)).status).toBe(answer);
    up = false;
    expect((await choose({ all: "default" })).status).toBe(409);
    up = true;
    // Who was let in is told to the owner alone.
    await saveTester(conn.db, MEMBER, "play", OWNER);
    await saveTester(conn.db, MEMBER, null, OWNER);
    expect((await lines()).slice(0, 2)).toMatchObject([{ by: "leo", what: "tom", from: "joue", to: "n'entre pas" }, { by: "leo", what: "tom", from: "n'entre pas", to: "joue" }]);
    expect(JSON.stringify(await lines(SETS))).not.toContain("tom");
    await choose({ all: "default" });
    for (let i = (await readTrialLog(conn.db)).length; i <= TRIAL_LOG_MAX; i++) await saveTester(conn.db, MEMBER, i % 2 ? "play" : null, OWNER);
    await saveTester(conn.db, MEMBER, null, OWNER);
    expect(await readTrialLog(conn.db)).toHaveLength(TRIAL_LOG_MAX);
  });

  const as = (id: string) => ({ "x-test-user": id });
  const setPerson = (body: unknown, id = OWNER) => app.request("/api/settings/trials/people", { method: "POST", headers: { origin: SITE, "content-type": "application/json", ...as(id) }, body: JSON.stringify(body) });
  /** What each address answers someone, the unknown ones told apart from a refusal. */
  const reach = async (headers: Record<string, string>) => {
    const status = async (path: string, method = "GET", body?: unknown) => {
      const answer = await app.request(path, { method, headers: { origin: SITE, "content-type": "application/json", ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      const unknown = await seen(await app.request(path.startsWith("/api/") ? "/api/nulle" : "/nulle", { method, headers: { origin: SITE, ...headers } }));
      const same = JSON.stringify(await seen(answer)) === JSON.stringify(unknown);
      return same ? "unknown" : answer.status;
    };
    return {
      game: [await status("/api/jeu/ticket", "POST")],
      trial: [await status("/jeu-essai"), await status("/jeu-essai/assets/main-abc.js"), await status("/api/jeu-essai/ticket", "POST"), await status("/api/jeu-essai/door")],
      settings: [await status("/api/settings/trials"), await status("/api/settings/trials", "POST", { id: "ui", choice: "on" })],
      world: [await status("/api/jeu/monde"), await status("/api/jeu/attente")],
      people: [await status("/api/settings/trials/people"), await status("/api/settings/trials/people", "POST", { id: SETS, level: "settings" })],
    };
  };
  const NOTHING = { game: ["unknown"], trial: ["unknown", "unknown", "unknown", "unknown"], settings: ["unknown", "unknown"], world: ["unknown", "unknown"], people: ["unknown", "unknown"] };

  it("lets each one go as far as the owner said, checked at every request", async () => {
    up = true;
    list = JSON.stringify(LIST);
    expect(await reach({}), "anonymous").toEqual(NOTHING);
    expect(await reach(as(MEMBER)), "member").toEqual(NOTHING);
    expect(await reach(as(ADMIN)), "admin").toEqual(NOTHING);
    expect(await reach(as(PLAYS)), "trial only").toEqual({ ...NOTHING, trial: [200, 200, 200, 204], world: [200, 200] });
    expect(await reach(as(SETS)), "trial and settings").toEqual({ ...NOTHING, trial: [200, 200, 200, 204], settings: [200, 200], world: [200, 200] });
    expect(await reach(as(OWNER)), "owner").toEqual({ game: [200], trial: [200, 200, 200, 204], settings: [200, 200], world: [200, 200], people: [200, 200] });

    // The page leads to the settings only those who may open them.
    expect(await (await ask("/jeu-essai", as(PLAYS))).text()).not.toContain("data-settings");
    expect(await (await ask("/jeu-essai", as(SETS))).text()).toContain('data-settings="/jeu-reglages"');
    // Nor may the trial's page change anything in their name.
    expect((await ask("/api/settings/trials", { ...as(SETS), referer: `${SITE}/jeu-essai/` }, "POST")).status).toBe(403);
    // One window each: several are the owner's.
    const { ticket } = (await (await ask("/api/jeu-essai/ticket", as(PLAYS), "POST")).json()) as { ticket: string };
    expect(readTicket(TRIAL_SECRET, ticket)).toMatchObject({ memberId: PLAYS, manyWindows: false });
  });

  it("opens the hub's door only on what is behind it for this person", async () => {
    const door = async (id: string, to = app) => {
      const me = (await (await ask("/api/me", as(id), "GET", to)).json()) as { game?: { door: { href: string }; ways: { href: string }[] } };
      return me.game && [me.game.door.href, me.game.ways.map((way) => way.href)];
    };
    expect(await door(OWNER)).toEqual(["/jeu-choix", ["/jeu", "/jeu-essai", "/jeu-reglages"]]);
    expect(await door(SETS)).toEqual(["/jeu-choix", ["/jeu-essai", "/jeu-reglages"]]);
    expect(await door(PLAYS)).toEqual(["/jeu-essai", ["/jeu-essai"]]);
    for (const id of [ADMIN, MEMBER]) expect(await door(id)).toBeUndefined();
    // No trial set up: the owner's door is the game's, and nobody else has one.
    expect(await door(OWNER, without)).toEqual(["/jeu", ["/jeu"]]);
    expect(await door(SETS, without)).toBeUndefined();
    // Nothing runs: they are told, and nobody else is.
    up = false;
    for (const id of [PLAYS, SETS]) {
      const page = await ask("/jeu-essai", as(id));
      expect([page.status, (await page.text()).includes("Aucun essai en cours")]).toEqual([404, true]);
    }
  });

  it("tells the owner when someone was let in, and last opened it", async () => {
    up = true;
    const row = async (id: string) => ((await (await ask("/api/settings/trials/people", owner)).json()) as { people: { id: string; since: string | null; by: string | null; opened: string | null }[] }).people.find((it) => it.id === id);
    await saveTester(conn.db, MEMBER, "play", OWNER);
    const first = await row(MEMBER);
    expect(first).toMatchObject({ by: "leo", opened: null });
    expect(Date.now() - Date.parse(first?.since ?? "")).toBeLessThan(60_000);
    await ask("/jeu-essai", as(MEMBER));
    const seenOnce = await row(MEMBER);
    expect(Date.now() - Date.parse(seenOnce?.opened ?? "")).toBeLessThan(60_000);
    // Another level keeps both dates; out, nothing is left, whatever they still open.
    await saveTester(conn.db, MEMBER, "settings", OWNER);
    expect(await row(MEMBER)).toMatchObject({ since: first?.since, opened: seenOnce?.opened });
    await saveTester(conn.db, MEMBER, null, OWNER);
    await ask("/jeu-essai", as(MEMBER));
    await noteTrialOpened(conn.db, MEMBER);
    await ask("/jeu-essai", owner);
    expect(Object.keys(await readTesterDates(conn.db)).filter((id) => id === MEMBER || id === OWNER)).toEqual([]);
  });

  it("gives the choice and the settings only to those they are for, and the same page as any address to everyone", async () => {
    up = true;
    const people = { anonymous: {}, member: as(MEMBER), admin: as(ADMIN), "trial only": as(PLAYS), "trial and settings": as(SETS), owner };
    /** The site's pages someone is told of: without that, the page they get shows them nothing. */
    const told = async (headers: Record<string, string>) => {
      const answer = await (await ask("/api/me", headers)).text();
      return [WAYS_PAGE, SETTINGS_PAGE].filter((page) => answer.includes(`"${page}"`));
    };
    const pages: Record<string, string[]> = {};
    for (const [who, headers] of Object.entries(people)) {
      pages[who] = await told(headers);
      for (const page of [WAYS_PAGE, SETTINGS_PAGE]) {
        for (const [path, unknown] of [[page, "/nulle"], [`${page}/`, "/nulle/"], [`${page}?a=1`, "/nulle?a=1"], [`${page}/ws`, "/nulle/ws"]] as const) expect({ who, path, ...(await seen(await ask(path, headers))) }).toEqual({ who, path, ...(await seen(await ask(unknown, headers))) });
      }
    }
    expect(pages).toEqual({ anonymous: [], member: [], admin: [], "trial only": [], "trial and settings": ["/jeu-choix", "/jeu-reglages"], owner: ["/jeu-choix", "/jeu-reglages"] });
    // The settings page is not the trial's: what it sends is not refused.
    expect((await choose({ id: "ui", choice: "on" }, { ...as(SETS), referer: `${SITE}${SETTINGS_PAGE}` })).status).toBe(200);
  });

  it("puts someone out at the next request, and their open game at once", async () => {
    up = true;
    asked.length = 0;
    expect((await setPerson({ id: PLAYS, level: "settings" })).status).toBe(200);
    expect((await reach(as(PLAYS))).settings).toEqual([200, 200]);
    expect(asked.some((it) => it.url.endsWith("/out"))).toBe(false);

    const view = (await (await setPerson({ id: PLAYS, level: null })).json()) as { people: { id: string; level: string | null }[] };
    expect(view.people.find((it) => it.id === PLAYS)?.level).toBeNull();
    expect(await reach(as(PLAYS))).toEqual(NOTHING);
    const out = asked.find((it) => it.url === "http://game-essai:8091/jeu-essai/out");
    expect(readTicket(TRIAL_SECRET, out?.headers.authorization ?? "")?.memberId).toBe(PLAYS);
    // With the trial's server away, they are out all the same.
    up = false;
    expect((await setPerson({ id: PLAYS, level: "play" })).status).toBe(200);
    expect((await setPerson({ id: PLAYS, level: null })).status).toBe(200);
    expect(await reach(as(PLAYS))).toEqual(NOTHING);
    await setPerson({ id: PLAYS, level: "play" });
  });

  it("only takes the owner's word on who enters, and only for someone of the server", async () => {
    const before = await readTesters(conn.db);
    for (const id of [SETS, PLAYS, ADMIN, MEMBER]) expect((await setPerson({ id: MEMBER, level: "settings" }, id)).status).toBe(404);
    for (const [body, status] of [[{ id: LEFT, level: "play" }, 404], [{ id: OWNER, level: "play" }, 400], [{ id: MEMBER, level: "owner" }, 400], [{ id: "x", level: "play" }, 400], [null, 400]] as const) expect((await setPerson(body)).status, JSON.stringify(body)).toBe(status);
    expect(await readTesters(conn.db)).toEqual(before);

    // Someone who left the server is refused, and stays on the list until taken out.
    await saveTester(conn.db, LEFT, "settings", OWNER);
    expect(await reach(as(LEFT))).toMatchObject({ trial: ["unknown", "unknown", "unknown", "unknown"] });
    expect((await ask("/api/settings/trials", as(LEFT))).status).toBe(403);
    const view = (await (await ask("/api/settings/trials/people", owner)).json()) as { people: { id: string; here: boolean }[] };
    expect(view.people.find((it) => it.id === LEFT)).toMatchObject({ here: false });
    expect(view.people.some((it) => it.id === OWNER)).toBe(false);
    await setPerson({ id: LEFT, level: null });
    expect(await readTesters(conn.db)).toEqual(before);
  });

  describe("whatever the trial's server answers", () => {
    let server: Server;
    let answer: RequestListener;
    let real: ReturnType<typeof createApp>;
    beforeAll(async () => {
      server = createServer((request, response) => {
        response.on("error", () => undefined);
        answer(request, response);
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      real = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: await mkdtemp(join(tmpdir(), "a9-trial-")), siteUrl: SITE, trial: { url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, secret: TRIAL_SECRET } });
    });
    afterAll(() => {
      server.closeAllConnections();
      server.close();
    });
    const get = (path: string) => real.request(path, { headers: owner });
    const says = async () => ((await (await get("/api/settings/trials")).json()) as { says: string }).says;
    const UNREADABLE = "Cet essai ne dit pas ce qu'on peut y régler.";

    it("reads no more than it needs of a page or a list without end", async () => {
      let sent = 0;
      answer = (_, response) => {
        response.writeHead(200, { "content-type": "text/html" });
        const part = Buffer.alloc(64 * 1024, "a");
        const more = () => {
          // Far more than the cap, and still an end: the test must not take the memory it is about.
          while (sent < 64 * 1024 * 1024 && !response.destroyed) {
            sent += part.length;
            if (!response.write(part)) {
              response.once("drain", more);
              return;
            }
          }
          response.end();
        };
        more();
      };
      const page = await get("/jeu-essai");
      expect([page.status, (await page.text()).includes("Aucun essai en cours")]).toEqual([404, true]);
      // What the network holds on the way counts too.
      expect(sent).toBeLessThan(16 * 1024 * 1024);
      sent = 0;
      expect(await says()).toBe(UNREADABLE);
      expect(sent).toBeLessThan(16 * 1024 * 1024);
    });

    it("counts what an answer unpacks to, not what it weighs", async () => {
      const list = Buffer.from(JSON.stringify({ ...LIST, padding: "a".repeat(8 * 1024 * 1024) }));
      for (const [encoding, body] of [["br", brotliCompressSync(list)], ["gzip", gzipSync(list)]] as const) {
        expect(body.length).toBeLessThan(TRIAL_TEXT_MAX);
        answer = (_, response) => {
          response.writeHead(200, { "content-encoding": encoding, "content-length": body.length }).end(body);
        };
        expect(await says(), encoding).toBe(UNREADABLE);
        expect((await get("/jeu-essai")).status, encoding).toBe(404);
        // A file goes on as it comes: packed, its length would no longer be the one announced.
        expect((await get("/jeu-essai/assets/a.js")).status, encoding).toBe(404);
      }
    });

    it("lets no cookie through, whatever the answer", async () => {
      const list = JSON.stringify(LIST);
      for (const status of [200, 206, 404, 500]) {
        answer = (_, response) => {
          response.writeHead(status, { "set-cookie": ["session=stolen; Path=/", "b=c"], "content-length": list.length }).end(list);
        };
        for (const path of ["/jeu-essai", "/jeu-essai/assets/a.js", "/api/settings/trials"]) expect((await get(path)).headers.getSetCookie(), `${path} ${String(status)}`).toEqual([]);
      }
    });
  });

  it("tells nobody else what the owner chose", async () => {
    await saveTrialChoice(conn.db, "beau", "leger", ["beau"], OWNER);
    expect(await settingHistory(conn.db)).toEqual([]);
    expect(await (await ask("/api/settings", { "x-test-user": ADMIN })).text()).not.toMatch(/trial|leger/);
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
      ["/api/jeu-essai/door", "/api/nulle/door", "GET"],
      ["/api/settings/trials", "/api/settings/nulle", "GET"],
      ["/api/settings/trials", "/api/settings/nulle", "POST"],
      ["/api/settings/trials/people", "/api/settings/nulle", "GET"],
      ["/api/settings/trials/people", "/api/settings/nulle", "POST"],
      ["/jeu-essai/trials.json", "/nulle/trials.json", "GET"],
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
    // Nor does anything say there is one: who they are reads the same with and without.
    for (const person of Object.values(others)) {
      const me = await seen(await ask("/api/me", person));
      expect(me).toEqual(await seen(await ask("/api/me", person, "GET", without)));
      expect(me.body).not.toMatch(/jeu/);
    }
    // Not set up, the owner has nothing there either.
    expect(await seen(await ask("/jeu-essai", owner, "GET", without))).toEqual(await seen(await ask("/nulle", owner, "GET", without)));
    expect((await ask("/api/settings/trials", owner, "GET", without)).status).toBe(404);
  });
});

describe("the site's own code, which everyone downloads", () => {
  it("says nothing of the game nor of its trial", async () => {
    const root = fileURLToPath(new URL("../client/", import.meta.url));
    for (const file of await readdir(root, { recursive: true })) {
      if (/^mock\/|\.test\./.test(file) || !/\.(tsx?|css)$/.test(file)) continue;
      expect(await readFile(join(root, file), "utf8"), file).not.toMatch(/\/jeu\b|jeu-|a9-essai|essai du jeu/i);
    }
  });
});

describe("where a request comes from", () => {
  it("knows the trial's page from the others", () => {
    for (const from of [`${SITE}/jeu-essai`, `${SITE}/jeu-essai/`, `${SITE}/jeu-essai?ui=2`, `${SITE}/jeu-essai/assets/worker.js`, "http://localhost:5210/jeu-essai/"]) expect(fromTrial(from), from).toBe(true);
    for (const from of [undefined, "", SITE, `${SITE}/jeu/`, `${SITE}/jeu-essais`, `${SITE}/jeu-choix`, `${SITE}/jeu-reglages`, `${SITE}/?a=/jeu-essai/`]) expect(fromTrial(from), from).toBe(false);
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
