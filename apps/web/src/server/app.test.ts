import { DEFAULT_BUDGET_CHOICES, messageTokens } from "@archive-9/core";
import { addUnitTask, applyAnalysis, createDb, createScreenKey, currentFacts, ensureWebRole, endUnitTask, grantSiteAdmin, openMeeting, readSettings, readTrialChoices, recordAiUsage, recordDecision, recordEvent, saveMeeting, saveMessage, saveSetting, saveTrialChoice, schema, syncGuildMembers, takeDueTask, WEB_DB_ROLE, writeBotState, writeUnitNote } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { eq } from "drizzle-orm";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, ROBOTS_TXT, type AuthPort } from "./app.ts";
import type { WaitingView } from "../client/waiting-types.ts";
import type { JournalAffair, JournalDay } from "../client/journal-types.ts";
import type { TeamChanges, TeamMeeting, TeamMeetingPage, TeamNow, TeamPastNotes, TeamView } from "../client/team-types.ts";
import { createDrain } from "./drain.ts";
import { startLive } from "./live.ts";

const url = process.env.TEST_DATABASE_URL;
const OWNER = "100000000000000001";
const MEMBER = "100000000000000002";
const LEFT = "100000000000000003";

/** A session is just the Discord ID in a header, for these tests. */
const fakeAuth: AuthPort = {
  handler: () => Promise.resolve(new Response("auth")),
  discordId: (headers) => Promise.resolve(headers.get("x-test-user")),
};

describe.skipIf(!url)("site server", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let testUrl: string;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    testUrl = test.url;
    conn = createDb(test.url, { max: 2 });
    const member = (id: string, name: string) => ({ id, username: name, displayName: null, isBot: false, isKnownAiBot: false });
    await syncGuildMembers(conn.db, [member(OWNER, "leo"), member(MEMBER, "tom"), member(LEFT, "parti")]);
    await syncGuildMembers(conn.db, [member(OWNER, "leo"), member(MEMBER, "tom"), member("100000000000000004", "max")]);
    await saveMessage(conn.db, { id: "m1", guildId: "g", channelId: "c", authorId: MEMBER, content: "salut", replyToId: null, mentionedIds: [], createdAt: new Date() });
    const dir = await mkdtemp(join(tmpdir(), "a9-web-"));
    await writeFile(join(dir, "index.html"), "<!doctype html><head><!--link-preview--><title>ARCHIVE-9</title></head>");
    await writeFile(join(dir, "og.png"), "png");
    await writeFile(join(dir, "direct.html"), '<!doctype html><html data-api="/api/screen"><canvas id="screen"></canvas></html>');
    const screen = { url: "http://screen:8090", build: "b", fetch: () => Promise.resolve(Response.json({ facts: 1 })) };
    app = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: dir, siteUrl: "https://archive.example.org", screen });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  const get = (path: string, user?: string) => app.request(path, { headers: user ? { "x-test-user": user } : {} });

  it("keeps search engines out", async () => {
    const robots = await get("/robots.txt");
    expect(await robots.text()).toBe(ROBOTS_TXT);
    expect(robots.headers.get("x-robots-tag")).toContain("noindex");
    const page = await get("/archives/42");
    expect(page.headers.get("x-robots-tag")).toContain("noindex");
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(page.headers.get("x-frame-options")).toBe("DENY");
  });

  it("lets Discord preview the home page, and only that", async () => {
    expect(ROBOTS_TXT).toMatch(/User-agent: Discordbot\nAllow: \/\$\nAllow: \/og\.png\nDisallow: \//);
    expect(ROBOTS_TXT.endsWith("User-agent: *\nDisallow: /\n")).toBe(true);
    const home = await (await get("/")).text();
    expect(home).toContain('<meta property="og:image" content="https://archive.example.org/og.png" />');
    expect(home).not.toContain("link-preview");
    expect((await get("/og.png")).status).toBe(200);
  });

  it("serves the client for its own routes", async () => {
    const page = await get("/archives/42");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("ARCHIVE-9");
  });

  it("needs a session for the API", async () => {
    expect((await get("/api/home")).status).toBe(401);
  });

  it("serves le direct as its own page, its data behind the login", async () => {
    expect(await (await get("/direct")).text()).toContain('data-api="/api/screen"');
    expect((await get("/api/screen/snapshot")).status).toBe(401);
    expect((await get("/api/screen/events")).status).toBe(401);
    expect((await get("/api/screen/snapshot", LEFT)).status).toBe(403);
    const snapshot = await get("/api/screen/snapshot", MEMBER);
    expect(await snapshot.json()).toEqual({ facts: 1 });
    expect(snapshot.headers.get("cache-control")).toBe("no-store");
  });

  it("lets a kiosk in with the key in its address, for le direct only", async () => {
    const { key } = await createScreenKey(conn.db, MEMBER, "Cuisine");
    const exchange = await get(`/direct?cle=${key}&son=0`);
    expect(exchange.status).toBe(302);
    expect(exchange.headers.get("location")).toBe("/direct?son=0");
    const cookie = exchange.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`a9_ecran=${key}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");

    const asKiosk = (path: string) => app.request(path, { headers: { cookie: `a9_ecran=${key}` } });
    expect(await (await asKiosk("/api/screen/snapshot")).json()).toEqual({ facts: 1 });
    expect((await asKiosk("/api/home")).status).toBe(401);
    expect((await asKiosk("/api/direct")).status).toBe(401);
    // The machine stays hidden until Admin shows it.
    expect((await asKiosk("/api/screen/machine")).status).toBe(404);

    // A wrong key: no cookie, and the address is cleaned all the same.
    const wrong = await get("/direct?cle=not-a-real-key-at-all");
    expect(wrong.headers.get("location")).toBe("/direct");
    expect(wrong.headers.get("set-cookie")).toBeNull();

    // The stream starts with the settings the page needs.
    const stream = await (await asKiosk("/api/screen/events?son=0")).text();
    expect(stream).toContain("event: settings");
    expect(stream).toContain('"night":{"start":1,"end":8,"dim":true,"mute":true,"sunrise":true}');
    // With its own id, to say what it plays; a closed one is gone.
    const id = /event: screen\ndata: (\S+)/.exec(stream)?.[1] ?? "";
    expect(id).not.toBe("");
    const now = (body: unknown) => app.request("/api/screen/now", { method: "POST", headers: { cookie: `a9_ecran=${key}`, "content-type": "application/json", origin: "https://archive.example.org" }, body: JSON.stringify(body) });
    expect((await now({ id, sound: true, music: "orbit" })).status).toBe(404);
    expect((await now({ id, sound: true, music: "disco" })).status).toBe(400);
  });

  it("lets admins make, list and revoke keys and talk to the screens", async () => {
    expect((await post("/api/direct/keys", MEMBER, { name: "Bureau" })).status).toBe(403);
    // A kiosk needs a name, and one no other screen has.
    expect((await post("/api/direct/keys", OWNER, {})).status).toBe(400);
    expect((await post("/api/direct/keys", OWNER, { name: "  " })).status).toBe(400);
    const made = (await (await post("/api/direct/keys", OWNER, { name: "Bureau" })).json()) as { id: string; key: string };
    expect((await post("/api/direct/keys", OWNER, { name: "bureau" })).status).toBe(409);
    const view = (await (await get("/api/direct", OWNER)).json()) as { keys: { id: string; hint: string; isMine: boolean }[]; nextName: string; screens: unknown[] };
    expect(view.keys.find((k) => k.id === made.id)).toMatchObject({ hint: made.key.slice(0, 4), isMine: true });
    expect(JSON.stringify(view)).not.toContain(made.key);
    expect(view.nextName).toBe("leo 1");
    expect(view.screens).toEqual([]);

    expect((await (await post("/api/direct/screens/all/test", OWNER, {})).json())).toEqual({ sent: 0 });
    expect((await post("/api/direct/screens/all/explode", OWNER, {})).status).toBe(400);
    expect((await (await post("/api/direct/screens/all/test:skill", OWNER, {})).json())).toEqual({ sent: 0 });
    expect((await post("/api/direct/screens/all/test:a.b", OWNER, {})).status).toBe(400);

    const asKiosk = (path: string) => app.request(path, { headers: { cookie: `a9_ecran=${made.key}` } });
    expect((await asKiosk("/api/screen/snapshot")).status).toBe(200);

    // Its screen gets a name and its own night; the others keep every screen's settings.
    const night = { start: 23, end: 7, mute: true, dim: true, sunrise: false };
    expect((await post(`/api/direct/keys/${made.id}`, MEMBER, { name: "Salon" })).status).toBe(403);
    expect((await post(`/api/direct/keys/${made.id}`, OWNER, { settings: { milestones: { facts: 1 } } })).status).toBe(400);
    expect((await post(`/api/direct/keys/${made.id}`, OWNER, { name: "" })).status).toBe(400);
    expect((await post(`/api/direct/keys/${made.id}`, OWNER, { name: "Cuisine" })).status).toBe(409);
    expect((await post(`/api/direct/keys/${made.id}`, OWNER, { name: "Salon", settings: { night } })).status).toBe(200);
    const named = (await (await get("/api/direct", OWNER)).json()) as { keys: { id: string }[] };
    expect(named.keys.find((k) => k.id === made.id)).toMatchObject({ name: "Salon", settings: { night } });
    expect(await (await asKiosk("/api/screen/events")).text()).toContain('"night":{"start":23,"end":7,"dim":true,"mute":true,"sunrise":false}');
    expect(await (await get("/api/screen/events", OWNER)).text()).toContain('"night":{"start":1,"end":8,"dim":true,"mute":true,"sunrise":true}');

    expect((await post(`/api/direct/keys/${made.id}/revoke`, OWNER, {})).status).toBe(200);
    expect((await asKiosk("/api/screen/snapshot")).status).toBe(401);
    expect((await post(`/api/direct/keys/${made.id}/revoke`, OWNER, {})).status).toBe(404);
  });

  it("refuses someone who left the server, or the bot never saw", async () => {
    expect((await get("/api/me", LEFT)).status).toBe(403);
    expect((await get("/api/me", "100000000000000009")).status).toBe(403);
  });

  it("lets members in, and knows the owner and admins", async () => {
    expect(await (await get("/api/me", OWNER)).json()).toMatchObject({ id: OWNER, isOwner: true, isAdmin: true });
    expect(await (await get("/api/me", MEMBER)).json()).toMatchObject({ isOwner: false, isAdmin: false });
    await grantSiteAdmin(conn.db, MEMBER, OWNER);
    expect(await (await get("/api/me", MEMBER)).json()).toMatchObject({ isAdmin: true });
  });

  it("shows the home page data", async () => {
    const home = await get("/api/home", MEMBER);
    expect(home.headers.get("cache-control")).toBe("no-store");
    expect(await home.json()).toMatchObject({ counts: { messages: 1 }, paused: false, status: null });
  });

  it("answers unknown API routes with a 404", async () => {
    expect((await get("/api/nope", MEMBER)).status).toBe(404);
  });

  const post = (path: string, user: string, body: unknown, origin = "https://archive.example.org") =>
    app.request(path, { method: "POST", headers: { "x-test-user": user, "content-type": "application/json", origin }, body: JSON.stringify(body) });

  it("refuses writes coming from another site", async () => {
    expect((await post("/api/settings", OWNER, { paused: true }, "https://evil.example")).status).toBe(403);
  });

  it("keeps settings to admins and the admin list to the owner", async () => {
    expect((await get("/api/settings", "100000000000000004")).status).toBe(403);
    expect((await post("/api/settings", OWNER, { spontaneity: 2 })).status).toBe(200);
    expect((await readSettings(conn.db)).spontaneity).toBe(2);
    expect((await post("/api/settings", OWNER, { spontaneity: 9 })).status).toBe(400);
    const budgets = { ...DEFAULT_BUDGET_CHOICES, reply: { source: "site", usd: 0.3 } };
    expect((await post("/api/settings", MEMBER, { budgets })).status).toBe(403);
    expect((await post("/api/settings", OWNER, { budgets: { ...budgets, voice: { source: "site", usd: -1 } } })).status).toBe(400);
    expect((await post("/api/settings", OWNER, { budgets })).status).toBe(200);
    const view = (await (await get("/api/settings", OWNER)).json()) as { budgets: unknown };
    expect(view.budgets).toMatchObject({ choices: { reply: { source: "site", usd: 0.3 } }, inForce: { reply: 0.3, triage: 0.2, voice: 0.5 }, spent: { reply: expect.any(Number) as number } });
    expect((await get("/api/access", MEMBER)).status).toBe(403);
    expect((await get("/api/access", OWNER)).status).toBe(200);
    expect((await post("/api/access", OWNER, { memberId: OWNER, admin: false })).status).toBe(400);
  });

  it("keeps the live screen settings to admins and checks them", async () => {
    expect((await get("/api/direct", "100000000000000004")).status).toBe(403);
    const view = (await (await get("/api/direct", OWNER)).json()) as { settings: { night: { start: number } }; screens: unknown[] };
    expect(view.screens).toEqual([]);
    const next = { ...view.settings, night: { ...view.settings.night, start: 23 } };
    expect((await post("/api/direct", OWNER, next)).status).toBe(200);
    expect((await readSettings(conn.db)).liveScreen.night.start).toBe(23);
    expect((await post("/api/direct", OWNER, { ...next, night: { ...next.night, start: 30 } })).status).toBe(400);
    expect((await post("/api/direct", "100000000000000004", next)).status).toBe(403);
  });

  it("lets a member edit only their own facts, and admins anyone's", async () => {
    await applyAnalysis(conn.db, {
      facts: [{ memberId: MEMBER, category: "identity", nature: "fact", confidence: 0.9, content: "En licence.", sourceMessageIds: [], reportedBy: null, replacesRef: null }],
      retractions: [],
      relationships: [],
      analysedIds: [],
      at: new Date(),
    });
    const [fact] = await currentFacts(conn.db, MEMBER, 5);
    expect((await post(`/api/facts/${fact?.id ?? ""}`, "100000000000000004", { action: "correct", content: "Volé." })).status).toBe(404);
    expect((await post(`/api/facts/${fact?.id ?? ""}`, MEMBER, { action: "correct", content: "06 12 34 56 78 99" })).status).toBe(400);
    const edit = await post(`/api/facts/${fact?.id ?? ""}`, MEMBER, { action: "correct", content: "En master." });
    expect(edit.status).toBe(200);
    // ARCHIVE-9 follows up on its own; the member can watch the steps.
    const { requestId } = (await edit.json()) as { requestId: string };
    expect(await (await get(`/api/requests/${requestId}`, MEMBER)).json()).toMatchObject({ kind: "fact_edit", status: "pending", steps: [{ text: "Correction enregistrée." }] });
    expect((await get(`/api/requests/${requestId}`, "100000000000000004")).status).toBe(404);
    const [corrected] = await currentFacts(conn.db, MEMBER, 5);
    expect(corrected?.content).toBe("En master.");
    // The owner is an admin: they may fix anyone's profile.
    expect((await post(`/api/facts/${corrected?.id ?? ""}`, OWNER, { action: "remove", reason: "doublon" })).status).toBe(200);
    expect(await currentFacts(conn.db, MEMBER, 5)).toEqual([]);
  });

  it("lets a member correct or hide a field of their card, and keeps hidden ones from others", async () => {
    const field = `/api/dossiers/${MEMBER}/fields/city`;
    expect((await post(field, "100000000000000004", { action: "set", value: "Lyon" })).status).toBe(404);
    expect((await post(`/api/dossiers/${MEMBER}/fields/nope`, MEMBER, { action: "set", value: "Lyon" })).status).toBe(404);
    expect((await post(field, MEMBER, { action: "set", value: "x".repeat(101) })).status).toBe(400);
    expect((await post(field, MEMBER, { action: "set", value: "Lyon", reason: "j'ai déménagé" })).status).toBe(200);
    interface Card { card: { key: string; hidden: boolean; values: { value: string; by: string | null }[] }[] }
    const city = async (viewer: string) => ((await (await get(`/api/dossiers/${MEMBER}`, viewer)).json()) as Card).card.find((l) => l.key === "city");
    expect(await city("100000000000000004")).toMatchObject({ hidden: false, values: [{ value: "Lyon", by: "tom" }] });
    expect((await post(field, MEMBER, { action: "hide" })).status).toBe(200);
    expect(await city("100000000000000004")).toMatchObject({ hidden: true, values: [] });
    expect((await city(MEMBER))?.values).toHaveLength(1);
    expect((await city(OWNER))?.values).toHaveLength(1);
    expect((await post(field, OWNER, { action: "show" })).status).toBe(200);
    expect((await city("100000000000000004"))?.hidden).toBe(false);
  });

  it("shows replies in the journal, DMs only to their member", async () => {
    const reply = { channelId: "c", authorId: OWNER, outcome: "replied" as const, addressed: true, content: "salut", details: { sent: "yo" } };
    await recordDecision(conn.db, { ...reply, messageId: "d1", guildId: "g", channelName: "général" });
    await recordDecision(conn.db, { ...reply, messageId: "d2", guildId: null });
    await recordDecision(conn.db, { channelId: "c", authorId: OWNER, outcome: "ignored", reason: "outside_agents", messageId: "d3", guildId: "g" });
    // A channel that isn't in the directory as public stays an outcome for members.
    interface Day { rows: { kind: string; private: string | null }[] }
    const replies = (day: Day) => day.rows.filter((r) => r.kind === "reply").sort((a, b) => String(a.private).localeCompare(String(b.private)));
    const forMember = (await (await get("/api/journal", "100000000000000004")).json()) as Day;
    expect(replies(forMember).map((r) => r.private)).toEqual(["channel", "dm"]);
    const forOwner = (await (await get("/api/journal", OWNER)).json()) as Day;
    expect(replies(forOwner).map((r) => r.private)).toEqual([null, null]);
  });

  it("counts for each person only the answers the viewer may read", async () => {
    const people = { TOM: MEMBER, MAX: "100000000000000004" };
    await saveSetting(conn.db, "channelDirectory", [{ id: "pub", name: "général", isPublic: true }, { id: "staff", name: "staff", isPublic: false }] as never, null);
    const answer = async (authorId: string, guildId: string | null, channelId: string, costUsd: number, details: { private?: boolean } | null = null) => {
      const runId = crypto.randomUUID();
      await conn.db.insert(schema.aiUsage).values({ runId, task: "reply", provider: "openrouter", model: "m", costUsd, durationMs: 1, status: "ok" });
      await conn.db.insert(schema.decisions).values({ runId, messageId: runId, channelId, guildId, authorId, outcome: "replied", details });
      return runId;
    };
    const runs = [
      await answer(people.TOM, "g", "pub", 1),
      await answer(people.TOM, "g", "staff", 2),
      await answer(people.TOM, null, "dm-tom", 4),
      await answer(people.TOM, null, "dm-tom", 8, { private: true }),
      await answer(people.MAX, null, "dm-max", 16),
    ];
    const seenBy = async (viewer: string) => {
      const view = (await (await get("/api/systeme", viewer)).json()) as { byPerson: { id: string; costUsd: number; replies: number }[]; last24: { costUsd: number } };
      return { people: view.byPerson.filter((p) => p.costUsd > 0).map((p) => [p.id, p.costUsd, p.replies]), total: view.last24.costUsd };
    };
    const [tom, max, owner] = [await seenBy(people.TOM), await seenBy(people.MAX), await seenBy(OWNER)];
    // Tom was made admin above: his own too, private or not.
    expect(tom.people).toEqual([[people.MAX, 16, 1], [people.TOM, 15, 4]]);
    expect(max.people).toEqual([[people.MAX, 16, 1], [people.TOM, 1, 1]]);
    // An admin reads open DMs and private channels, not a private DM.
    expect(owner.people).toEqual([[people.MAX, 16, 1], [people.TOM, 7, 3]]);
    // The money spent is the same for everyone.
    expect([tom.total, max.total]).toEqual([owner.total, owner.total]);
    expect(owner.total).toBeGreaterThanOrEqual(31);
    for (const run of runs) {
      await conn.db.delete(schema.decisions).where(eq(schema.decisions.runId, run));
      await conn.db.delete(schema.aiUsage).where(eq(schema.aiUsage.runId, run));
    }
    await saveSetting(conn.db, "channelDirectory", [], null);
  });

  it("counts the menu's badges like the technique page", async () => {
    expect((await get("/api/technique/badges", "100000000000000004")).status).toBe(403);
    const page = (await (await get("/api/technique", OWNER)).json()) as { notes: { status: string }[]; operations: { status: string }[] };
    expect(await (await get("/api/technique/badges", OWNER)).json()).toEqual({
      notes: page.notes.filter((n) => n.status === "open").length,
      tidy: page.operations.filter((o) => o.status === "planned").length,
    });
  });

  it("times every API answer, the journal step by step", async () => {
    const metrics = (res: Response) => (res.headers.get("server-timing") ?? "").split(",").map((m) => m.split(";")[0]);
    const journal = await get("/api/journal", OWNER);
    expect(metrics(journal)).toEqual(["span", "base", "build", "names", "json", "sql", "total"]);
    expect(journal.headers.get("server-timing")).toMatch(/sql;dur=[\d.]+;desc="\d+ queries"/);
    expect(metrics(await get("/api/home", MEMBER))).toEqual(["sql", "total"]);
    // Refused before any route: still timed.
    expect(metrics(await get("/api/home"))).toEqual(["sql", "total"]);
    expect((await get("/robots.txt")).headers.get("server-timing")).toBeNull();
  });

  it("serves the waiting page to members, empty or not", async () => {
    const empty = await get("/api/waiting", MEMBER);
    expect(empty.status).toBe(200);
    await saveMessage(conn.db, { id: "300000000000000001", guildId: "g", channelId: "c", authorId: MEMBER, content: "salut", replyToId: null, mentionedIds: [], createdAt: new Date() });
    const full = await get("/api/waiting", MEMBER);
    expect(full.status).toBe(200);
    expect(await full.json()).toMatchObject({ online: false, next: null, conversations: [] });
    const at = new Date().toISOString();
    await writeBotState(conn.db, "jobs", { selfId: "999", nextTickAt: at, tickMs: 60_000, step: "idle", stepSince: at, analysisRetryAt: null, reflectionRetryAt: null, cooling: [], tidyExtra: 5 });
    const live = await get("/api/waiting", MEMBER);
    expect(live.status).toBe(200);
    // Just written: read when the conversation has been quiet for 15 minutes.
    expect(await live.json()).toMatchObject({ online: true, conversations: [{ plan: { kind: "open", reading: false, afterCatchUp: false } }] });

    // A bot from lot 26 says which pass runs, how long the last one took and when it purges next.
    const tick = Date.now() + 60_000;
    await writeBotState(conn.db, "jobs", {
      selfId: "999",
      nextTickAt: new Date(tick).toISOString(),
      tickMs: 60_000,
      step: "vecteurs",
      stepSince: at,
      analysisRetryAt: null,
      reflectionRetryAt: null,
      cooling: [],
      tidyExtra: 5,
      pass: { startedAt: at, reflection: null, steps: { purge: { ms: 20, note: "propositions et suivis expirés" } } },
      lastPass: { startedAt: at, ms: 47_000, steps: { analyse: { ms: 9_000, note: "3 messages lus, 1 fragment", endedAt: at, read: { messages: 3, facts: 1, failed: false } } } },
      nextPurgeAt: new Date(tick + 90_000).toISOString(),
      purgeEveryMs: 6 * 60 * 60_000,
    });
    const passing = (await (await get("/api/waiting", MEMBER)).json()) as WaitingView;
    expect(passing.pass?.steps.purge?.note).toBe("propositions et suivis expirés");
    expect(passing.lastPass).toEqual({ at, ms: 47_000 });
    // The analysis that ended in that pass: the page keeps it on screen a few seconds.
    expect(passing.analysisDone).toEqual({ endedAt: at, messages: 3, facts: 1, failed: false });
    // On the pass grid: the first pass from then.
    expect(passing.purgeAt).toBe(new Date(tick + 120_000).toISOString());
    // Its two « salut », the setup's and this test's.
    expect(passing.conversations[0]).toMatchObject({ count: 2, tokens: 2 * messageTokens({ content: "salut" }) });
  });

  it("serves L'équipe to members: the nine, their day, and who works now", async () => {
    const at = new Date().toISOString();
    await writeBotState(conn.db, "units", { jobs: [{ unit: 9, kind: "reply", since: at, guildId: null, channelId: "dm", memberId: MEMBER }, { unit: 6, kind: "look", since: at, count: 2 }], accounts: [3, 5] });
    const view = await get("/api/equipe", MEMBER);
    expect(view.status).toBe(200);
    const { units } = (await view.json()) as TeamView;
    expect(units.map((u) => u.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(units.every((u) => u.figures.length === 4)).toBe(true);
    const now = (await (await get("/api/equipe/maintenant", MEMBER)).json()) as TeamNow;
    expect(now.offlineSince).toBeNull();
    expect(now.accounts).toEqual([9, 3, 5]);
    expect(now.jobs.map((j) => j.what).sort()).toEqual(["Regarde 2 images ou fichiers", "Répond en MP"]);
    expect((await get("/api/equipe")).status).toBe(401);
  });

  const MAX = "100000000000000004";
  const lifeOf = async (viewer: string, unit: number) => ((await (await get("/api/equipe", viewer)).json()) as TeamView).units.find((u) => u.id === unit)?.life;

  it("lets admins settle a unit's method, and a member take away what's kept of them", async () => {
    const write = async (input: Parameters<typeof writeUnitNote>[1]) => {
      const saved = await writeUnitNote(conn.db, input);
      if (!saved.ok) throw new Error(saved.reason);
      return saved.note.id;
    };
    const method = await write({ unit: 3, kind: "method", content: "Garder les dates.", reason: "une fusion les a perdues" });
    const about = await write({ unit: 3, kind: "memory", content: "Max dit merci.", reason: "deux soirs de suite", memberId: MAX });
    const other = await write({ unit: 3, kind: "memory", content: "Le lundi est calme.", reason: "rien à ranger" });

    const forMax = await lifeOf(MAX, 3);
    expect(forMax).toMatchObject({ canDecide: false, method: [], proposed: [{ content: "Garder les dates.", canRemove: false }] });
    expect(forMax?.memory.map((n) => [n.content, n.about?.name ?? null, n.canRemove])).toEqual([["Le lundi est calme.", null, false], ["Max dit merci.", "max", true]]);
    expect(await lifeOf(MAX, 9)).toBeNull();

    const decide = (id: string, user: string, verdict: string) => post(`/api/equipe/notes/${id}`, user, { verdict });
    expect((await decide(method, MAX, "accept")).status).toBe(403);
    expect((await decide(other, MAX, "remove")).status).toBe(403);
    expect((await decide(about, MAX, "refuse")).status).toBe(403);
    expect((await decide(method, OWNER, "burn")).status).toBe(400);
    expect((await decide("not-an-id", OWNER, "accept")).status).toBe(404);
    expect((await post(`/api/equipe/notes/${method}`, OWNER, { verdict: "accept" }, "https://evil.example")).status).toBe(403);
    expect((await decide(about, MAX, "remove")).status).toBe(200);
    expect((await decide(method, OWNER, "accept")).status).toBe(200);
    // Its numbers now, to set beside those it started from.
    expect(((await (await get("/api/equipe/3/chiffres", MAX)).json()) as { label: string }[]).length).toBeGreaterThan(0);
    // Already settled.
    expect((await decide(method, OWNER, "accept")).status).toBe(404);
    expect(await lifeOf(OWNER, 3)).toMatchObject({ canDecide: true, proposed: [], method: [{ content: "Garder les dates.", decidedBy: "leo", canRemove: true }], memory: [{ content: "Le lundi est calme." }], past: { method: 0, self: 0 } });
    expect((await decide(method, OWNER, "remove")).status).toBe(200);
    expect((await lifeOf(MAX, 3))?.past.method).toBe(1);
    const past = (await (await get("/api/equipe/3/anciennes?genre=method", MAX)).json()) as TeamPastNotes;
    expect(past).toMatchObject({ more: false, rows: [{ content: "Garder les dates.", status: "dropped", canRemove: false }] });
    expect((await get("/api/equipe/3/anciennes?genre=method&avant=hier", MAX)).status).toBe(400);
    expect((await get("/api/equipe/9/anciennes?genre=method", MAX)).status).toBe(404);

    // Who it is becoming: free, and each change keeps the text it had.
    const calm = await write({ unit: 3, kind: "self", content: "Il aime le lundi.", reason: "c'est calme" });
    await write({ unit: 3, kind: "self", content: "Il aime le mardi.", reason: "le lundi a changé", replaces: calm });
    expect(await lifeOf(MAX, 3)).toMatchObject({ self: [{ content: "Il aime le mardi.", before: "Il aime le lundi.", canRemove: false }], past: { method: 1, self: 1 } });
    const { rows: changed } = (await (await get("/api/equipe/3/changements", MAX)).json()) as TeamChanges;
    expect(changed.map((x) => [x.kind, x.before, x.after, x.by])).toEqual([
      ["self", "Il aime le lundi.", "Il aime le mardi.", null],
      ["self", null, "Il aime le lundi.", null],
      ["method", "Garder les dates.", null, "leo"],
      ["method", null, "Garder les dates.", null],
    ]);

    const { rows } = (await (await get("/api/journal", MAX)).json()) as JournalDay;
    expect(rows.filter((r) => r.kind === "method").map((r) => [r.unit, r.what]).sort()).toEqual([
      [3, "ARCHIVE-3 propose une méthode, un admin doit dire oui"],
      [3, "leo a accepté une méthode d'ARCHIVE-3"],
      [3, "leo a retiré une méthode d'ARCHIVE-3"],
      [3, "max a retiré un souvenir d'ARCHIVE-3"],
    ]);
  });

  it("shows a private order to who gave it, and only that there is one to admins", async () => {
    await addUnitTask(conn.db, { unit: 5, kind: "web_search", target: { about: "un cadeau pour Tom" }, origin: "order", askedBy: MAX, private: true });
    expect((await lifeOf(MAX, 5))?.tasks).toMatchObject([{ what: "Recherche sur le web (un cadeau pour Tom)", by: { name: "max" }, hidden: null }]);
    const forOwner = await lifeOf(OWNER, 5);
    expect(forOwner?.tasks).toMatchObject([{ what: "Recherche sur le web", by: null, hidden: "dm" }]);
    expect(JSON.stringify(forOwner)).not.toMatch(/cadeau|max/);
    // Someone who is neither.
    await syncGuildMembers(conn.db, [OWNER, MEMBER, MAX, "100000000000000005"].map((id, i) => ({ id, username: ["leo", "tom", "max", "zoe"][i] ?? "", displayName: null, isBot: false, isKnownAiBot: false })));
    expect((await lifeOf("100000000000000005", 5))?.tasks).toEqual([]);
    const orders = async (viewer: string) => ((await (await get("/api/journal", viewer)).json()) as JournalDay).rows.filter((r) => r.unit === 5);
    expect(await orders(MAX)).toMatchObject([{ what: "Recherche sur le web (un cadeau pour Tom), en attente", origin: { text: "Demandé par max" } }]);
    expect(await orders(OWNER)).toEqual([]);
  });

  it("pages the meetings, and gives one whole with its plan and what came of it", async () => {
    const meeting = await openMeeting(conn.db, { calledBy: null, days: [] });
    const at = new Date().toISOString();
    const given = await addUnitTask(conn.db, { unit: 3, kind: "tidy_dossier", target: { memberId: MAX }, origin: "meeting", why: "Il a trop de doublons.", meetingId: meeting.id });
    await saveMeeting(conn.db, meeting.id, {
      turns: [{ unit: 9, text: "On commence.", at }, { unit: 3, text: "Prêt.", at }],
      plan: [{ unit: 3, kind: "tidy_dossier", target: { memberId: MAX }, why: "Il a trop de doublons.", dueAt: at, taskId: given.id }],
    });
    await writeUnitNote(conn.db, { unit: 5, kind: "memory", content: "Max a des doublons.", reason: "le Concierge l'a dit", memberId: MAX, meetingId: meeting.id });
    await writeBotState(conn.db, "meeting", { id: meeting.id, next: 5 });
    await writeBotState(conn.db, "units", { jobs: [], accounts: [] });

    const list = (await (await get("/api/equipe/reunions", MAX)).json()) as TeamMeetingPage;
    expect(list).toMatchObject({ more: false, rows: [{ id: meeting.id, status: "running", units: [9, 3], messages: 2 }] });
    expect((await get("/api/equipe/reunions?avant=demain", MAX)).status).toBe(400);
    expect(((await (await get(`/api/equipe/reunions?avant=${encodeURIComponent(meeting.startedAt.toISOString())}`, MAX)).json()) as TeamMeetingPage).rows).toEqual([]);
    const path = `/api/equipe/reunions/${meeting.id}`;
    expect((await get("/api/equipe/reunions/nope", MAX)).status).toBe(404);
    // While it runs: who is about to speak, and the page's top knows it is on.
    expect(await (await get(path, MAX)).json()).toMatchObject({ next: 5 });
    expect(await (await get("/api/equipe/maintenant", MAX)).json()).toMatchObject({ meeting: meeting.id, jobs: expect.arrayContaining([expect.objectContaining({ unit: 3, what: "En réunion" }), expect.objectContaining({ unit: 9, what: "Mène la réunion" })]) as unknown });

    // Its work, as the bot runs it: every call carries the task's ID.
    const running = await takeDueTask(conn.db, new Date(Date.now() + 1_000));
    expect(running?.id).toBeDefined();
    let due = running;
    while (due && due.id !== given.id) due = await takeDueTask(conn.db, new Date(Date.now() + 1_000));
    expect(due?.id).toBe(given.id);
    const call = { task: "analysis" as const, provider: "openrouter", model: "m", inputTokens: 10, outputTokens: 5, durationMs: 900, status: "ok" as const, costUsd: 0.001 };
    await recordAiUsage(conn.db, [{ ...call, runId: given.id, detail: "rangement max" } as unknown as Parameters<typeof recordAiUsage>[1][number]]);
    await endUnitTask(conn.db, given.id, "done", "Dossier de max : 2 changements.");
    await recordEvent(conn.db, { kind: "unit_meeting", summary: "Réunion finie", data: { meetingId: meeting.id } });
    await saveMeeting(conn.db, meeting.id, { status: "done" });

    const whole = (await (await get(path, MAX)).json()) as TeamMeeting;
    expect(whole).toMatchObject({
      status: "done",
      next: null,
      turns: [{ unit: 9, text: "On commence." }, { unit: 3, text: "Prêt." }],
      plan: [{ unit: 3, what: "Rangement du dossier de max", task: { status: "done", result: "Dossier de max : 2 changements." } }],
      notes: [{ unit: 5, content: "Max a des doublons.", about: { name: "max" } }],
    });

    const day = (await (await get("/api/journal", MAX)).json()) as JournalDay;
    const tidy = day.rows.filter((r) => r.key === `run:${given.id}`);
    expect(tidy).toHaveLength(1);
    expect(tidy[0]).toMatchObject({ unit: 3, kind: "fragment", what: "Rangement : max", origin: { to: `/equipe?reunion=${meeting.id}` } });
    expect(tidy[0]?.origin?.text).toMatch(/^Plan de la réunion du \d\d\/\d\d$/);
    expect(day.rows.filter((r) => r.kind === "meeting").map((r) => [r.unit, r.what])).toEqual([[9, "Réunion de l'équipe : 2 messages, 1 tâche au plan"]]);
    const affair = (await (await get(`/api/journal/affair?day=${day.day}&key=${encodeURIComponent(`run:${given.id}`)}`, MAX)).json()) as JournalAffair;
    expect(affair.steps.at(-1)).toMatchObject({ what: "Terminé" });
    expect(affair.facts?.[0]?.[0]).toBe("Décidé par");

    // Calling one is for admins; the bot takes it from there.
    expect((await post("/api/equipe/reunions", MAX, {})).status).toBe(403);
    const { requestId } = (await (await post("/api/equipe/reunions", OWNER, {})).json()) as { requestId: string };
    expect(await (await get(`/api/requests/${requestId}`, OWNER)).json()).toMatchObject({ kind: "unit_meeting", status: "pending" });
  });

  it("lets an admin call a meeting past the day's requests, since only the bot may say no", async () => {
    const one = { kind: "fact_edit", requesterId: OWNER, payload: {}, status: "done" };
    await conn.db.insert(schema.siteRequests).values(Array.from({ length: 30 }, () => one));
    expect((await post("/api/esprit/comment", OWNER, { about: "journal", comment: "trop long" })).status).toBe(429);
    expect((await post("/api/equipe/reunions", OWNER, {})).status).toBe(200);
    await conn.db.delete(schema.siteRequests).where(eq(schema.siteRequests.kind, "fact_edit"));
  });

  it("shows nothing more of a memory its person took away, on the meeting's page nor in the journal", async () => {
    const meeting = await openMeeting(conn.db, { calledBy: null, days: [] });
    // Neither an admin, nor the one it is about.
    const ZOE = "100000000000000005";
    const at = new Date().toISOString();
    await saveMeeting(conn.db, meeting.id, {
      status: "done",
      turns: [{ unit: 9, text: "On commence.", at }],
      plan: [{ unit: 2, kind: "read_channel", target: { channelId: "secret" }, why: "Lou y a tout raconté.", dueAt: at, taskId: null }],
    });
    const said = { unit: 6, reason: "r", meetingId: meeting.id } as const;
    const about = await writeUnitNote(conn.db, { ...said, kind: "memory", content: "Max imprime des chats.", memberId: MAX });
    const trait = await writeUnitNote(conn.db, { ...said, kind: "self", content: "Il préfère le papier bleu." });
    const rule = await writeUnitNote(conn.db, { ...said, kind: "method", content: "Aérer les pages." });
    if (!about.ok || !trait.ok || !rule.ok) throw new Error("not written");
    const everything = async () => {
      const day = (await (await get("/api/journal", ZOE)).json()) as JournalDay;
      const affairs = await Promise.all(day.rows.filter((r) => r.kind === "meeting" || r.kind === "method").map(async (r) => (await get(`/api/journal/affair?day=${day.day}&key=${encodeURIComponent(r.key)}`, ZOE)).text()));
      const pages = await Promise.all([`reunions/${meeting.id}`, "6/changements", "6/anciennes?genre=self", "6/anciennes?genre=method"].map(async (p) => (await get(`/api/equipe/${p}`, ZOE)).text()));
      return JSON.stringify([day, affairs, pages]);
    };
    expect(await everything()).toMatch(/des chats.*papier bleu/s);
    expect((await post(`/api/equipe/notes/${about.note.id}`, MAX, { verdict: "remove" })).status).toBe(200);
    expect((await post(`/api/equipe/notes/${trait.note.id}`, OWNER, { verdict: "remove" })).status).toBe(200);
    expect((await post(`/api/equipe/notes/${rule.note.id}`, OWNER, { verdict: "remove" })).status).toBe(200);
    const left = await everything();
    expect(left).not.toMatch(/des chats|papier bleu/);
    expect(left).toContain("Aérer les pages.");
    expect((await lifeOf(ZOE, 6))?.past).toEqual({ method: 1, self: 0 });
    // The plan's private channel: that there is one, not why.
    expect(left).not.toContain("tout raconté");
    expect(await (await get(`/api/equipe/reunions/${meeting.id}`, OWNER)).text()).toContain("tout raconté");
  });

  it("pages past notes without losing those that ended together", async () => {
    const row = (i: number, at: Date) => ({ unit: 8 as const, kind: "self" as const, content: `Trait ${String(i)}`, status: "dropped" as const, createdAt: at, endedAt: at });
    const together = new Date("2026-01-02T10:00:00.123Z");
    await conn.db.insert(schema.unitNotes).values(Array.from({ length: 14 }, (_, i) => row(i, i < 8 ? new Date(together.getTime() + (i + 1) * 1_000) : i < 12 ? together : new Date(together.getTime() - i * 1_000))));
    for (const path of ["anciennes?genre=self", "changements?"]) {
      const seen: string[] = [];
      for (let before = "", more = true; more; ) {
        const page = (await (await get(`/api/equipe/8/${path}${before && `&avant=${encodeURIComponent(before)}`}`, MAX)).json()) as { more: boolean; rows: { id: string; at?: string; endedAt?: string }[] };
        seen.push(...page.rows.map((r) => r.id));
        more = page.more;
        before = page.rows.at(-1)?.at ?? page.rows.at(-1)?.endedAt ?? "";
      }
      expect(new Set(seen).size).toBe(path.startsWith("anc") ? 14 : 28);
      expect(seen).toHaveLength(new Set(seen).size);
    }
  });

  it("says 404 for a file of another build, and fails its health check while it stops", async () => {
    const old = await get("/assets/main-old.js");
    expect(old.status).toBe(404);
    expect(old.headers.get("cache-control")).toBe("no-store");
    expect((await get("/health")).status).toBe(200);
    const drain = createDrain();
    const stopping = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", drain });
    drain.start();
    const health = await stopping.request("/health");
    expect(health.status).toBe(503);
    expect(health.headers.get("connection")).toBe("close");
  });

  it("tells open pages when something changes, only to members", async () => {
    const live = await startLive(conn.client, () => undefined);
    const liveApp = createApp({ db: conn.db, auth: fakeAuth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", live });
    expect((await liveApp.request("/api/live")).status).toBe(401);
    const res = await liveApp.request("/api/live", { headers: { "x-test-user": MEMBER } });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (!text.includes("event: ready")) text += decoder.decode((await reader.read()).value);
    await recordDecision(conn.db, { channelId: "c", authorId: OWNER, outcome: "ignored", messageId: "live1", guildId: "g" });
    while (!text.includes("data: decisions")) text += decoder.decode((await reader.read()).value);
    expect(text).toContain("event: change");
    await reader.cancel();
  });

  it("shows the source of a fragment only from a public channel", async () => {
    const id = "200000000000000001";
    await saveMessage(conn.db, { id, guildId: "g", channelId: "c2", authorId: MEMBER, content: "je joue à CS2", replyToId: null, mentionedIds: [], createdAt: new Date() });
    expect(await (await get(`/api/messages/${id}`, MEMBER)).json()).toMatchObject({ found: true, hidden: true, messages: [] });
    await saveSetting(conn.db, "channelDirectory", [{ id: "c2", name: "général", category: null, isPublic: true }], null);
    expect(await (await get(`/api/messages/${id}`, MEMBER)).json()).toMatchObject({ found: true, channelName: "général", messages: [{ content: "je joue à CS2", isTarget: true }] });
  });

  it("shows the Royaume, and a public channel's sheet only", async () => {
    await saveSetting(conn.db, "channelDirectory", [{ id: "c2", name: "général", category: null, isPublic: true }, { id: "c9", name: "secret", category: null, isPublic: false }], null);
    const page = (await (await get("/api/royaume", MEMBER)).json()) as { bots: boolean; channels: { name: string }[] };
    expect(page.bots).toBe(false);
    expect(page.channels.map((c) => c.name)).toEqual(["général"]);
    expect((await get("/api/royaume/salons/c2?bots=1", MEMBER)).status).toBe(200);
    expect((await get("/api/royaume/salons/c9", MEMBER)).status).toBe(404);
  });

  it("queues a skill taught from the site, and an admin's comment on its mind", async () => {
    const taught = await post("/api/skills", MEMBER, { text: "Réagis avec 🌧️ quand on parle de pluie." });
    expect(taught.status).toBe(200);
    expect((await post("/api/esprit/comment", "100000000000000004", { about: "journal", comment: "trop long" })).status).toBe(403);
    expect((await post("/api/esprit/comment", OWNER, { about: "journal", comment: "trop long" })).status).toBe(200);
  });

  it("gives the site a database user that reads but can't rewrite the archives", async () => {
    // Postgres shares its users between databases, and test files run side by side: only this one may set the site's.
    await ensureWebRole(conn.client, "testpassword123456");
    const web = new URL(testUrl);
    web.username = WEB_DB_ROLE;
    web.password = "testpassword123456";
    const site = createDb(web.toString(), { max: 1 });
    try {
      const rows = await site.client`select count(*)::int as n from messages`;
      expect(rows[0]?.n).toBeGreaterThan(0);
      await expect(site.client`delete from messages`).rejects.toThrow(/permission denied/);
      await site.client`insert into web_verification (id, identifier, value, expires_at) values ('v', 'i', 'x', now())`;
      // What the owner chose for the game's trials, twice: added, then changed.
      for (const choice of ["on", "off"]) await saveTrialChoice(site.db, "ui", choice, ["ui"], OWNER);
      expect(await readTrialChoices(conn.db)).toEqual({ ui: "off" });

      // Settling a unit's notes is all it may do with them, even after a version that granted the whole table.
      await conn.client.unsafe(`grant insert, update on unit_notes to ${WEB_DB_ROLE}`);
      await ensureWebRole(conn.client, "testpassword123456");
      const siteApp = createApp({ db: site.db, auth: fakeAuth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org" });
      const settle = async (id: string, user: string, verdict: string) =>
        (await siteApp.request(`/api/equipe/notes/${id}`, { method: "POST", headers: { "x-test-user": user, "content-type": "application/json", origin: "https://archive.example.org" }, body: JSON.stringify({ verdict }) })).status;
      const propose = async (content: string, replaces?: string) => {
        const written = await writeUnitNote(conn.db, { unit: 1, kind: "method", content, reason: "r", replaces });
        if (!written.ok) throw new Error(written.reason);
        return written.note.id;
      };
      const rule = await propose("Écouter la fin.");
      expect(await settle(rule, OWNER, "accept")).toBe(200);
      expect(await settle(await propose("Écouter le début.", rule), OWNER, "refuse")).toBe(200);
      const next = await propose("Écouter tout.", rule);
      expect(await settle(next, OWNER, "accept")).toBe(200);
      expect(await settle(next, OWNER, "remove")).toBe(200);
      const old = await writeUnitNote(conn.db, { unit: 1, kind: "memory", content: "Max frappe.", reason: "r", memberId: MAX });
      const now = old.ok ? await writeUnitNote(conn.db, { unit: 1, kind: "memory", content: "Max sonne.", reason: "r", memberId: MAX, replaces: old.note.id }) : old;
      expect(now.ok && (await settle(now.note.id, MAX, "remove"))).toBe(200);
      await expect(site.client`insert into unit_notes (unit, kind, content) values (1, 'method', 'Tout laisser passer.')`).rejects.toThrow(/permission denied/);
      await expect(site.client`update unit_notes set content = 'Tout laisser passer.'`).rejects.toThrow(/permission denied/);
      await expect(site.client`update unit_notes set unit = 2`).rejects.toThrow(/permission denied/);
    } finally {
      await site.close();
    }
  });
});
