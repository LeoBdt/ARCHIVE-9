import { createDb, ensureServerProfile, saveMessage, saveSetting, schema, syncGuildMembers, writeBotState, type BotSettings } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { jokeTint } from "@archive-9/game-protocol/mind";
import { worldSnapshot, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type AuthPort } from "./app.ts";

const url = process.env.TEST_DATABASE_URL;
const OWNER = "100000000000000001";
const TOM = "100000000000000002";
const BOT = "100000000000000003";
const GONE = "100000000000000004";
const OTHER_BOT = "100000000000000005";
const SERVER = "900000000000000001";
const [FIRST, SECOND, QUIET, SECRET, UNKNOWN, VOICE, SECRET_VOICE] = ["200000000000000001", "200000000000000002", "200000000000000003", "200000000000000004", "200000000000000005", "200000000000000006", "200000000000000007"] as const;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const auth: AuthPort = { handler: () => Promise.resolve(new Response("auth")), discordId: (headers) => Promise.resolve(headers.get("x-test-user")) };
const room = (id: string, name: string, more: Partial<BotSettings["channelDirectory"][number]> = {}) => ({ id, name, category: null, isPublic: true, ...more });
const DIRECTORY = [
  room(FIRST, "blabla", { category: "TEXTUEL", topic: "Le sujet du salon" }),
  room(SECOND, "agent-1"),
  room(QUIET, "vacances"),
  room(SECRET, "conseil-secret", { isPublic: false }),
  room(VOICE, "Vocal 1", { voice: true }),
  room(SECRET_VOICE, "Vocal caché", { voice: true, isPublic: false }),
];

describe.skipIf(!url)("the game's world", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let changed: (type: string) => void;
  /** A site that just started: nothing kept yet. */
  const site = () => {
    const listeners = new Set<(type: string) => void>();
    changed = (type) => {
      for (const listener of listeners) listener(type);
    };
    const live = { subscribe: (l: (type: string) => void) => (listeners.add(l), () => listeners.delete(l)) };
    return createApp({ db: conn.db, auth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", live, game: { dir: null, secret: "s".repeat(32) } });
  };
  const ask = (app: ReturnType<typeof site>, path = "/api/jeu/monde") => app.request(path, { headers: { "x-test-user": OWNER } });
  const read = async (app = site()) => {
    const response = await ask(app);
    expect(response.status).toBe(200);
    const raw = await response.text();
    return { raw, world: worldSnapshot.parse(JSON.parse(raw)) };
  };
  const queries = (response: Response) => Number(/(\d+) quer/.exec(response.headers.get("server-timing") ?? "")?.[1]);
  const set = <K extends keyof BotSettings>(key: K, value: BotSettings[K]) => saveSetting(conn.db, key, value, null);
  const person = (id: string, username: string, isBot = false, isKnownAiBot = false) => ({ id, username, displayName: null, isBot, isKnownAiBot });
  let n = 0;
  const say = (authorId: string, channelId: string, ago: number, guildId: string | null = SERVER) =>
    saveMessage(conn.db, { id: `m${String(++n)}`, guildId, channelId, authorId, content: "ce que quelqu'un a dit", replyToId: null, mentionedIds: [], createdAt: new Date(Date.now() - ago) });
  const fact = (memberId: string, category: string, more: Partial<typeof schema.profileFacts.$inferInsert> = {}) =>
    conn.db.insert(schema.profileFacts).values({ memberId, category, content: "un fragment écrit", confidence: 0.9, nature: "fact", ...more, updatedAt: more.updatedAt ?? more.createdAt ?? new Date() });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 5 });
    await syncGuildMembers(conn.db, [person(OWNER, "leo")]);
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("stands on a server where nothing happened yet", async () => {
    const { world } = await read();
    expect(world).toMatchObject({ server: { id: null, record: null, firstMessageAt: null }, channels: [], privateChannels: 0, dossiers: [], voice: { channels: [], bot: null }, bot: { status: null, mood: null }, mind: { versions: [] }, relations: { people: [], moves: [] }, models: { chains: [], pauses: [] }, tokenPass: null, costs: [] });
  });

  describe("once people live there", () => {
    let raw: string;
    let world: WorldSnapshot;

    beforeAll(async () => {
      const { db } = conn;
      await syncGuildMembers(db, [person(OWNER, "leo"), person(TOM, "tom"), person(BOT, "glyph", true, true), person(OTHER_BOT, "musique", true), person(GONE, "partie")]);
      await db.update(schema.members).set({ optedOutAt: new Date() }).where(eq(schema.members.id, GONE));
      await db.update(schema.members).set({ joinedAt: new Date(Date.now() - DAY) }).where(eq(schema.members.id, TOM));
      await ensureServerProfile(db, SERVER, "Le Royaume");
      await set("channelDirectory", DIRECTORY);
      await set("listenedChannelIds", [SECOND, SECRET, FIRST, UNKNOWN, QUIET, VOICE, SECOND]);
      await set("statusLines", ["Je relis #conseil-secret."]);

      await say(TOM, FIRST, 3 * DAY);
      await say(TOM, FIRST, 3 * DAY);
      await say(TOM, FIRST, 100 * MIN);
      await say(BOT, FIRST, 20 * MIN);
      await say(OTHER_BOT, FIRST, 10 * MIN);
      await say(OWNER, SECOND, 5 * MIN);
      // Later than everything they said in public.
      await say(TOM, SECRET, 2 * MIN);
      await say(TOM, "300000000000000001", MIN, null);

      const old = new Date(Date.now() - 40 * DAY);
      await fact(OWNER, "tastes", { createdAt: new Date(Date.now() - 20 * DAY) });
      await fact(TOM, "tastes");
      await fact(TOM, "tastes");
      await fact(TOM, "humor", { createdAt: old, deletedAt: new Date(), deletedBy: TOM });
      await fact(SERVER, "in_jokes");
      await fact(GONE, "tastes");
      await db.insert(schema.factCategories).values([
        { key: `velo~${TOM}`, label: "Vélo", color: "#AABBCC", memberId: TOM },
        { key: `moto~${GONE}`, label: "Moto", color: "#aabbcc", memberId: GONE },
      ]);
      await db.insert(schema.factOperations).values(
        (["done", "applied", "planned", "dismissed"] as const).map((status) => ({ memberId: TOM, op: "delete", status, reason: "doublon", run: "nightly" })),
      );
      const skill = (name: string, channelId: string | null = null) => ({ name, channelId, kind: "permanent" as const, rule: "une règle écrite" });
      await db.insert(schema.skills).values([skill("météo"), skill("blague", FIRST), { ...skill("caché", SECRET), kind: "triggered" as const }, skill("résumé de conseil-secret")]);
      const decided = (outcome: string, channelId: string, channelName: string) => ({ messageId: "m1", outcome, channelId, channelName, guildId: SERVER, authorId: TOM });
      await db.insert(schema.decisions).values([decided("replied", FIRST, "blabla"), decided("ignored", SECRET, "conseil-secret"), { ...decided("replied", FIRST, "blabla"), createdAt: new Date(Date.now() - 2 * DAY) }]);
      const call = (task: "reply" | "reflection", costUsd: number, ago: number, provider = "openrouter") => ({ runId: crypto.randomUUID(), task, provider, model: "m", costUsd, durationMs: 1, status: "ok" as const, createdAt: new Date(Date.now() - ago) });
      await db.insert(schema.aiUsage).values([call("reply", 0.25, MIN), call("reply", 0, MIN, "gateway"), call("reflection", 0.5, MIN), call("reply", 4, 3 * DAY)]);
      const release = (kind: string, label: string, ago: number) => ({ kind, label, sha: label, createdAt: new Date(Date.now() - ago) });
      await db.insert(schema.releases).values([release("core", "Ambre", DAY), { ...release("core", "Mirys", MIN), comment: "un mot de version", items: [{ type: "new" as const, text: "une note de version", sha: "a" }, { type: "fixed" as const, text: "une autre", sha: "b" }] }, release("site", "2.9.0", 2 * DAY), release("bot", "ailleurs", MIN)]);
      const told = "ce que je pense de conseil-secret";
      await db.insert(schema.selfStateVersions).values([
        { label: 0.5, source: "midday", state: { mood: told, opinions: [told], runningJokes: [told], notes: told, resolutions: [told] } },
        { label: 1, source: "reflection", state: { mood: "curieux", icon: "curious", opinions: [told, "une opinion"], runningJokes: ["une blague"], notes: told, resolutions: [told] } },
      ]);
      await db.insert(schema.feedback).values([
        { authorId: TOM, content: "un retour de membre" },
        { authorId: GONE, content: "un retour de membre" },
        { authorId: TOM, content: "un retour de membre", reviewedAt: new Date(), verdict: "partial", verdictReason: told },
      ]);
      await db.insert(schema.relationships).values([
        { memberId: TOM, affinity: 3.5, trust: 30, feeling: told, howTheyTreatMe: told },
        { memberId: BOT, affinity: -2, trust: 20 },
        { memberId: OTHER_BOT, affinity: 9 },
        { memberId: GONE, affinity: 8 },
      ]);
      const move = (memberId: string, ago: number) => ({ memberId, affinityDelta: 0.5, trustDelta: -0.1, reason: told, sourceMessageId: "300000000000000002", createdAt: new Date(Date.now() - ago) });
      await db.insert(schema.relationshipEvents).values([move(TOM, DAY), move(GONE, DAY), move(TOM, 9 * DAY)]);
      const fallback = "openrouter:deepseek/deepseek-v4.1-flash";
      const used = (task: "analysis" | "embedding", provider: string, model: string, fallbackReason: string | null = null) => ({ runId: crypto.randomUUID(), task, provider, model, costUsd: 0, durationMs: 1, status: "ok" as const, fallbackReason, createdAt: new Date(Date.now() - 2 * DAY) });
      await db.insert(schema.aiUsage).values([used("analysis", "openrouter", "openai/gpt-oss-120b"), used("analysis", "openrouter", "deepseek/deepseek-v4.1-flash", "gateway:x pass_window"), used("embedding", "openrouter", "baai/bge-m3")]);
      const until = (ms: number) => new Date(Date.now() + ms).toISOString();
      await writeBotState(db, "models", { chains: [{ task: "analysis", models: ["openrouter:openai/gpt-oss-120b@cerebras|deepinfra", fallback] }], pauses: [{ id: fallback, reason: "pass_window", until: until(DAY) }, { id: "over", reason: "pass_window", until: until(-DAY) }], publishedAt: until(0) });
      await db.insert(schema.tokenPassSnapshots).values({ grantedUsd: 5, remainingUsd: 3.5, monthEndsAt: new Date(Date.now() + 20 * DAY), windowLimitUsd: 1, windowUsedUsd: 0.25, windowStartedAt: new Date(Date.now() - 60 * MIN), windowEndsAt: new Date(Date.now() + 240 * MIN) });
      for (const [authorId, costUsd] of [[TOM, 0.5], [GONE, 0.7], [OTHER_BOT, 0.6]] as const) {
        const runId = crypto.randomUUID();
        await db.insert(schema.decisions).values({ ...decided("replied", FIRST, "blabla"), authorId, runId, createdAt: new Date(Date.now() - 3 * DAY) });
        await db.insert(schema.aiUsage).values({ runId, task: "reply", provider: "openrouter", model: "m", costUsd, durationMs: 1, status: "ok", createdAt: new Date(Date.now() - 3 * DAY) });
      }
      await writeBotState(db, "voice", { channelId: SECRET_VOICE, channel: "Vocal caché", people: 2, speaking: false, waiting: [{ memberId: TOM, since: new Date().toISOString() }] });
      ({ raw, world } = await read());
    });

    it("never says a private channel's name or ID, nor what anyone wrote", () => {
      for (const hidden of [SECRET, "conseil-secret", SECRET_VOICE, "Vocal caché", UNKNOWN, "caché", "300000000000000001"]) expect(raw).not.toContain(hidden);
      for (const written of ["ce que quelqu'un a dit", "un fragment écrit", "une règle écrite", "Le sujet du salon", "ce que je pense", "une opinion", "une blague", "un retour de membre", "300000000000000002", "un mot de version", "une note de version"]) expect(raw).not.toContain(written);
      expect(world.privateChannels).toBe(1);
      // A DM nothing was decided about: the Journal says nothing of it.
      expect(world.huts).toEqual([]);
      expect(world.voice.bot).toBeNull();
      expect(world.bot).toMatchObject({ status: null, mood: "curieux" });
      // The message in the private channel and the DM are later: neither shows.
      const last = world.people.find((p) => p.id === TOM)?.last;
      expect(last?.channelId).toBe(FIRST);
      expect(Date.parse(world.at) - Date.parse(last?.at ?? "")).toBeGreaterThan(99 * MIN);
    });

    it("leaves out who opted out, everywhere", () => {
      expect(raw).not.toContain(GONE);
      expect(raw).not.toContain("partie");
    });

    it("says who came into the game at least once, once it keeps accounts", async () => {
      const played = (w: WorldSnapshot) => w.people.filter((p) => p.played).map((p) => p.id);
      expect(played(world)).toEqual(world.people.map((p) => p.id));
      await conn.db.insert(schema.gamePlayers).values({ memberId: TOM });
      const kept = createApp({ db: conn.db, auth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", game: { dir: null, secret: "s".repeat(32), saves: true } });
      expect(played((await read(kept)).world)).toEqual([TOM]);
      await conn.db.delete(schema.gamePlayers);
    });

    it("puts the last things players found in the guest book: who and what, nothing more", async () => {
      expect(world.guestBook).toEqual([]);
      await conn.db.insert(schema.gamePlayers).values([{ memberId: TOM }, { memberId: OWNER }, { memberId: GONE }]);
      const at = (minute: number) => new Date(Date.UTC(2026, 11, 31, 10, minute));
      const found = (memberId: string, kind: string, placeId: string, minute: number) => ({ memberId, kind, placeId, foundAt: at(minute) });
      await conn.db.insert(schema.gameDiscoveries).values([
        found(TOM, "zone", "town", 1),
        found(TOM, "sub", "mill", 2),
        found(OWNER, "secret", "la-grotte", 3),
        found(TOM, "sub", `salon-${FIRST}`, 4),
        // A channel that turned private, a unit, someone who opted out.
        found(TOM, "sub", `salon-${SECRET}`, 5),
        found(TOM, "archive", "3", 6),
        found(GONE, "sub", "farm", 7),
      ]);
      const app = () => createApp({ db: conn.db, auth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", game: { dir: null, secret: "s".repeat(32), saves: true } });
      const book = (await read(app())).world.guestBook;
      expect(book).toEqual([
        { memberId: TOM, kind: "sub", id: `salon-${FIRST}` },
        { memberId: OWNER, kind: "secret" },
        { memberId: TOM, kind: "sub", id: "mill" },
        { memberId: TOM, kind: "zone", id: "town" },
      ]);
      await conn.db.insert(schema.gameDiscoveries).values([found(TOM, "sub", "well", 8), found(TOM, "sub", "lake", 9)]);
      const later = await read(app());
      expect(later.world.guestBook.map((g) => (g.kind === "secret" ? "a secret" : g.id))).toEqual(["lake", "well", `salon-${FIRST}`, "a secret", "mill"]);
      expect(later.raw).not.toContain("grotte");
      await conn.db.delete(schema.gamePlayers);
    });

    it("keeps the channels in the order they were added, silent ones included", () => {
      expect(world.channels.map((c) => c.id)).toEqual([SECOND, FIRST, QUIET]);
      expect(world.channels[2]).toMatchObject({ messages: { people: 0, bots: 0 }, lastAt: null, here: [], usual: 0 });
      const blabla = world.channels[1];
      expect(blabla).toMatchObject({ category: "TEXTUEL", messages: { people: 3, bots: 2 }, lastHour: { people: 0, bots: 2 } });
      // A bot the site doesn't list counts, without being named.
      expect(blabla?.here.map((h) => h.memberId)).toEqual([BOT]);
      expect(blabla?.hours[23]).toBe(2);
      expect(blabla?.hours[22]).toBe(1);
      expect(blabla?.hours.reduce((a, b) => a + b, 0)).toBe(3);
      expect(world.server.record).toMatchObject({ messages: 2, people: 1 });
    });

    it("counts each dossier by drawer, in the order they were opened", () => {
      expect(world.dossiers.map((d) => [d.memberId, d.drawers])).toEqual([
        [TOM, { tastes: 2 }],
        [OWNER, { tastes: 1 }],
        [SERVER, { in_jokes: 1 }],
      ]);
      // A fragment removed is a change too.
      const ago = (at: string | undefined) => Math.round((Date.parse(world.at) - Date.parse(at ?? "")) / DAY);
      expect(world.dossiers.map((d) => [ago(d.openedAt), ago(d.changedAt)])).toEqual([[40, 0], [20, 20], [0, 0]]);
      expect(world.drawers.find((d) => d.memberId === TOM)).toMatchObject({ label: "Vélo", color: "#aabbcc" });
      expect(world.fragments.removed).toBe(2);
      expect(Date.parse(world.at) - Date.parse(world.fragments.oldest?.at ?? "")).toBeGreaterThan(19 * DAY);
      expect(world.server).toMatchObject({ id: SERVER, name: "Le Royaume", lastArrival: { memberId: TOM } });
    });

    it("counts the skills it doesn't list, today's decisions and the latest versions", () => {
      expect(world.skills.count).toBe(4);
      expect(world.skills.permanent).toBe(3);
      expect(world.skills.list.map((k) => k.name).sort()).toEqual(["blague", "météo"]);
      expect(world.today.decisions).toEqual({ ignored: 1, silent: 0, replied: 1, reacted: 0, offline: 0, unit: 0 });
      expect(world.releases.map((r) => [r.kind, r.label, r.changes])).toEqual([["core", "Mirys", 2], ["core", "Ambre", 0], ["site", "2.9.0", 0]]);
    });

    it("tells its mind in counts, dates and colours", () => {
      expect(world.mind.versions).toMatchObject([
        { version: 2, label: 1, source: "reflection", icon: "curious", page: false, changes: { resolutions: 0, added: 2, removed: 1 } },
        { version: 1, label: 0.5, source: "midday", icon: null, page: true, changes: null },
      ]);
      expect(world.mind.lists).toEqual({ resolutions: 1, opinions: 2, jokes: [jokeTint("une blague")] });
      expect(world.mind.feedback).toEqual({ pending: 1, reviewed: ["partial"] });
      expect(world.mind.hours).toEqual({ midday: 12, evening: 22 });
    });

    it("tells where people stand with it and what moved this week, never why", async () => {
      expect(world.relations.people).toEqual([
        { memberId: TOM, affinity: 3.5, trust: 30, week: 0.5, weekTrust: -0.1 },
        { memberId: BOT, affinity: -2, trust: 20, week: 0, weekTrust: 0 },
      ]);
      expect(world.relations.moves).toMatchObject([{ memberId: TOM, affinity: 0.5, trust: -0.1 }]);
      // The game finds the reason on the site's own route by this date.
      const page = (await (await ask(site(), "/api/relations")).json()) as { moves: { createdAt: string }[] };
      expect(page.moves.map((m) => m.createdAt)).toEqual(world.relations.moves.map((m) => m.at));
    });

    it("counts each model's calls, the search index's too, and keeps only the pauses still running", () => {
      expect(world.models.chains).toEqual([
        { task: "analysis", links: [{ id: "openrouter:openai/gpt-oss-120b@cerebras|deepinfra", calls: 1, fallbacks: 0 }, { id: "openrouter:deepseek/deepseek-v4.1-flash", calls: 1, fallbacks: 1 }] },
        { task: "embedding", links: [{ id: "openrouter:baai/bge-m3", calls: 1, fallbacks: 0 }] },
      ]);
      expect(world.models.pauses.map((p) => p.id)).toEqual(["openrouter:deepseek/deepseek-v4.1-flash"]);
    });

    it("reads the Token Pass and who costs most like the Système page, minus who it doesn't list", async () => {
      const system = (await (await ask(site(), "/api/systeme")).json()) as { pass: Record<string, unknown> & { window: Record<string, unknown> }; byPerson: { id: string; costUsd: number; replies: number }[] };
      expect(system.pass).toMatchObject({ ...world.tokenPass });
      expect(world.tokenPass).toMatchObject({ grantedUsd: 5, usedUsd: 1.5, window: { usedUsd: 0.25, limitUsd: 1, calls: 1 } });
      expect(system.byPerson.map((p) => p.id)).toEqual([OTHER_BOT, TOM]);
      expect(world.costs).toEqual(system.byPerson.filter((p) => p.id === TOM).map(({ id, costUsd, replies }) => ({ memberId: id, costUsd, replies })));
    });

    it("spends what the Système page says", async () => {
      const system = (await (await ask(site(), "/api/systeme")).json()) as { budgets: { key: string; spent: number; passCalls: number; inForce: number }[] };
      for (const b of system.budgets) expect(world.spending.tasks.find((t) => t.task === b.key)).toEqual({ task: b.key, spentUsd: b.spent, passCalls: b.passCalls, capUsd: b.inForce });
      expect(world.spending.tasks.find((t) => t.task === "reflection")).toMatchObject({ spentUsd: 0.5, capUsd: null });
      expect(world.spending.totalUsd).toBeCloseTo(6.55);
    });

    it("is worked out once for everyone, and again when a setting changes", async () => {
      const app = site();
      const answers = await Promise.all([ask(app), ask(app), ask(app)]);
      const own = queries(await ask(app));
      // The session, and the huts, each player's own.
      expect(own).toBeLessThan(4);
      expect(answers.map(queries).filter((q) => q > own)).toHaveLength(1);
      expect(new Set(await Promise.all(answers.map((a) => a.text()))).size).toBe(1);
      changed("messages");
      expect(queries(await ask(app))).toBe(own);

      await set("channelDirectory", DIRECTORY.map((c) => (c.id === FIRST ? { ...c, isPublic: false } : c)));
      changed("settings");
      const after = await read(app);
      expect(after.raw).not.toContain(FIRST);
      expect(after.raw).not.toContain("blabla");
      expect(after.world.people.find((p) => p.id === TOM)?.last).toBeNull();
      expect(after.world.privateChannels).toBe(2);
      await set("channelDirectory", DIRECTORY);
    });

    it("moves nobody's cost for an answer in DM: it would say whose the sealed letter is", async () => {
      const app = site();
      const before = (await read(app)).world.costs;
      const runId = crypto.randomUUID();
      await conn.db.insert(schema.aiUsage).values({ runId, task: "reply", provider: "openrouter", model: "m", costUsd: 0.125, durationMs: 1, status: "ok" });
      await conn.db.insert(schema.decisions).values({ runId, messageId: "m2", channelId: "300000000000000001", guildId: null, authorId: TOM, outcome: "replied" });
      changed("settings");
      expect((await read(app)).world.costs).toEqual(before);
      await conn.db.delete(schema.decisions).where(eq(schema.decisions.runId, runId));
      await conn.db.delete(schema.aiUsage).where(eq(schema.aiUsage.runId, runId));
    });

    it("moves nobody's cost for an answer in a private channel either, only the total", async () => {
      const app = site();
      const before = (await read(app)).world;
      const runId = crypto.randomUUID();
      await conn.db.insert(schema.aiUsage).values({ runId, task: "reply", provider: "openrouter", model: "m", costUsd: 0.125, durationMs: 1, status: "ok" });
      await conn.db.insert(schema.decisions).values({ runId, messageId: "m3", channelId: SECRET, guildId: SERVER, authorId: TOM, outcome: "replied" });
      changed("settings");
      const after = (await read(app)).world;
      expect(after.costs).toEqual(before.costs);
      expect(after.spending.totalUsd).toBeCloseTo(before.spending.totalUsd + 0.125);
      await conn.db.delete(schema.decisions).where(eq(schema.decisions.runId, runId));
      await conn.db.delete(schema.aiUsage).where(eq(schema.aiUsage.runId, runId));
    });

    it("doesn't date a dossier from what its member did in private", async () => {
      const app = site();
      const changedAt = async () => (await read(app)).world.dossiers.find((d) => d.memberId === OWNER)?.changedAt;
      const before = await changedAt();
      const [known] = await conn.db.select({ id: schema.profileFacts.id }).from(schema.profileFacts).where(eq(schema.profileFacts.memberId, OWNER));
      const change = async (to: Partial<typeof schema.profileFacts.$inferInsert>) => {
        await conn.db.update(schema.profileFacts).set(to).where(eq(schema.profileFacts.id, known?.id ?? ""));
        changed("settings");
      };
      // A DM said again what was known.
      await change({ updatedAt: new Date() });
      expect(await changedAt()).toBe(before);
      // Their DMs erased, and what was learned only there.
      await change({ updatedAt: new Date(), deletedAt: new Date(), deletedBy: "mp-prives" });
      expect(await changedAt()).toBe(before);
      // Any other removal is a change.
      await change({ deletedBy: "archive-9" });
      expect(await changedAt()).not.toBe(before);
      await change({ deletedAt: null, deletedBy: null });
    });

    it("is worked out again for a new version, that the game asks it for", async () => {
      const app = site();
      const before = (await read(app)).world.releases.length;
      const [added] = await conn.db.insert(schema.releases).values({ kind: "site", label: "2.9.1", sha: "nouvelle", createdAt: new Date(Date.now() - 3 * DAY) }).returning({ id: schema.releases.id });
      changed("releases");
      expect((await read(app)).world.releases).toHaveLength(before + 1);
      if (added) await conn.db.delete(schema.releases).where(eq(schema.releases.id, added.id));
    });

    it("is worked out again for a page that starts listening: what happened while it loaded is in it", async () => {
      const app = site();
      const seen = Date.parse((await read(app)).world.at);
      const stream = await ask(app, "/api/jeu/direct");
      const opened = Date.now();
      const { at } = (await read(app)).world;
      await stream.body?.cancel();
      expect(Date.parse(at)).toBeGreaterThan(seen);
      expect(Date.parse(at)).toBeGreaterThanOrEqual(opened);
    });

    it("tries again after a failure", async () => {
      const app = site();
      await set("listenedChannelIds", 5 as never);
      expect((await ask(app)).status).toBe(500);
      await set("listenedChannelIds", [FIRST]);
      expect((await read(app)).world.channels.filter((c) => c.listened).map((c) => c.id)).toEqual([FIRST]);
    });

    it("keeps each channel's place when the list changes, and says which ones it stopped listening to", async () => {
      const places = async () => (await read()).world.channels.map((c) => [c.id, c.place, c.listened]);
      const NEW = "200000000000000009";
      await set("channelDirectory", [...DIRECTORY, room(NEW, "nouveau")]);
      // Another order, one gone, one more: nobody moves. The private and unknown ones leave a gap.
      await set("listenedChannelIds", [NEW, QUIET, SECOND, SECRET]);
      expect(await places()).toEqual([[SECOND, 0, true], [FIRST, 2, false], [QUIET, 4, true], [NEW, 6, true]]);
      await set("channelDirectory", [...DIRECTORY.map((c) => (c.id === SECOND ? { ...c, isPublic: false } : c)), room(NEW, "nouveau")]);
      expect(await places()).toEqual([[FIRST, 2, false], [QUIET, 4, true], [NEW, 6, true]]);
      await set("channelDirectory", DIRECTORY);
      await set("listenedChannelIds", [SECOND, SECRET, FIRST, UNKNOWN, QUIET, VOICE]);
      expect(await places()).toEqual([[SECOND, 0, true], [FIRST, 2, true], [QUIET, 4, true]]);
    });

    it("counts today's calls a fallback answered, with the latest one's reason", async () => {
      const used = (reason: string | null, ago: number, status: "ok" | "error" = "ok") => ({ runId: crypto.randomUUID(), task: "triage" as const, provider: "groq", model: "openai/gpt-oss-20b", costUsd: 0, durationMs: 1, status, fallbackReason: reason, createdAt: new Date(Date.now() - ago) });
      const midnight = Date.now() - new Date().setHours(0, 0, 0, 0);
      await conn.db.insert(schema.aiUsage).values([used("openrouter:x server_error", 2), used("openrouter:x budget_spent", 1), used("openrouter:x server_error", 0, "error"), used(null, 0), used("openrouter:x server_error", midnight + DAY / 2)]);
      expect((await read()).world.today.fallbacks).toMatchObject([{ task: "triage", id: "groq:openai/gpt-oss-20b", count: 2, last: { why: "budget" } }]);
    });

    it("says where ARCHIVE-9 sits when the voice channel is public", async () => {
      await writeBotState(conn.db, "voice", { channelId: VOICE, channel: "Vocal 1", people: 2, speaking: false, waiting: [] });
      await writeBotState(conn.db, "voice_rooms", { at: new Date().toISOString(), rooms: [{ channelId: VOICE, members: [TOM] }] });
      await writeBotState(conn.db, "jobs", { nextTickAt: new Date(Date.now() + 60_000).toISOString(), tickMs: 300_000, step: null });
      expect((await read()).world.voice).toEqual({ channels: [{ id: VOICE, name: "Vocal 1", category: null, members: [TOM] }], bot: { channelId: VOICE, people: 1 } });
    });

    it("holds 30 versions of its mind and 200 relations", async () => {
      const { db } = conn;
      const ids = Array.from({ length: 200 }, (_, i) => `5000000000000000${String(i).padStart(3, "0")}`.slice(0, 19));
      await syncGuildMembers(db, [...ids.map((id, i) => person(id, `membre-${String(i)}`)), person(OWNER, "leo"), person(TOM, "tom")]);
      await db.insert(schema.relationships).values(ids.map((memberId, i) => ({ memberId, affinity: (i % 100) - 50, trust: i % 50 })));
      await db.insert(schema.selfStateVersions).values(Array.from({ length: 40 }, (_, i) => ({ label: 2 + i / 2, source: "reflection" as const, state: { mood: "calme", opinions: [], runningJokes: [], notes: String(i) } })));
      const { world: full } = await read();
      expect(full.mind.versions).toHaveLength(30);
      expect(full.mind.versions.at(-1)?.changes).toBeNull();
      expect(full.relations.people).toHaveLength(202);
    });

    it("holds 80 channels", async () => {
      const many = Array.from({ length: 80 }, (_, i) => room(`4000000000000000${String(i).padStart(2, "0")}`, `salon-${String(i)}`));
      await set("channelDirectory", many);
      await set("listenedChannelIds", many.map((c) => c.id).reverse());
      expect((await read()).world.channels.filter((c) => c.listened).map((c) => c.id)).toEqual(many.map((c) => c.id).reverse());
    });
  });
});
