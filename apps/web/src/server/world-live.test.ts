import { createDb, saveMessage, saveSetting, saveTester, schema, syncGuildMembers, writeBotState, type BotSettings } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { worldWaiting, type LiveEvent } from "@archive-9/game-protocol/live";
import { eq, ne } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, type AuthPort } from "./app.ts";
import { worldLive } from "./world-live.ts";

const url = process.env.TEST_DATABASE_URL;
const [OWNER, TOM, SELF, GONE, OTHER_BOT] = ["100000000000000001", "100000000000000002", "100000000000000003", "100000000000000004", "100000000000000005"] as const;
const SERVER = "900000000000000001";
const [OPEN, SECRET, VOICE, SECRET_VOICE, DM] = ["200000000000000001", "200000000000000002", "200000000000000003", "200000000000000004", "300000000000000001"] as const;
/** The bot stores what is said in a channel's threads, and lists none of them. */
const THREAD = "200000000000000009";
const SECRET_KEY = "s".repeat(32);
const MIN = 60_000;
const room = (id: string, name: string, more: Partial<BotSettings["channelDirectory"][number]> = {}) => ({ id, name, category: null, isPublic: true, ...more });
const DIRECTORY = [room(OPEN, "blabla"), room(SECRET, "conseil-secret", { isPublic: false }), room(VOICE, "Vocal 1", { voice: true }), room(SECRET_VOICE, "Vocal caché", { voice: true, isPublic: false })];
const auth: AuthPort = { handler: () => Promise.resolve(new Response("auth")), discordId: (headers) => Promise.resolve(headers.get("x-test-user")) };

describe.skipIf(!url)("what happens, as the game is told", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const listeners = new Set<(type: string) => void>();
  const live = { subscribe: (l: (type: string) => void) => (listeners.add(l), () => listeners.delete(l)) };
  const changed = (...types: string[]) => {
    for (const type of types) for (const listener of [...listeners]) listener(type);
  };
  let events: LiveEvent[] = [];
  let n = 0;
  const person = (id: string, username: string, isBot = false, isKnownAiBot = false) => ({ id, username, displayName: null, isBot, isKnownAiBot });
  const everyone = [person(OWNER, "leo"), person(TOM, "tom"), person(SELF, "archive-9", true), person(OTHER_BOT, "musique", true), person(GONE, "partie")];
  const say = async (authorId: string, channelId: string, more: { guildId?: string | null; ago?: number; replyToId?: string } = {}) => {
    const id = `4000000000000000${String(++n).padStart(2, "0")}`;
    await saveMessage(conn.db, { id, guildId: more.guildId === undefined ? SERVER : more.guildId, channelId, authorId, content: "ce que quelqu'un a dit", replyToId: more.replyToId ?? null, mentionedIds: [], createdAt: new Date(Date.now() - (more.ago ?? 0)) });
    return id;
  };
  const decided = (messageId: string, channelId: string, outcome: string, more: Partial<typeof schema.decisions.$inferInsert> = {}) =>
    conn.db.insert(schema.decisions).values({ messageId, channelId, channelName: "un salon", guildId: SERVER, authorId: TOM, outcome, ...more });
  const used = (task: "reply" | "triage", more: Partial<typeof schema.aiUsage.$inferInsert> = {}) => ({ runId: crypto.randomUUID(), task, provider: "openrouter", model: "m", costUsd: 0.25, durationMs: 1, status: "ok" as const, ...more });
  const asked = (minutesAgo: number, status: "pending" | "done", tool: string) => ({ tool, tier: "controlled" as const, params: {}, status, createdAt: new Date(Date.now() - minutesAgo * MIN) });
  const of = <K extends LiveEvent["kind"]>(kind: K) => events.filter((e): e is Extract<LiveEvent, { kind: K }> => e.kind === kind);
  /** Everything told once these tables changed. */
  const told = async (...types: string[]) => {
    changed(...types);
    await new Promise((done) => setTimeout(done, 700));
    return events;
  };
  let stop: () => void;
  const errors = vi.fn();

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 5 });
    await syncGuildMembers(conn.db, everyone);
    await conn.db.update(schema.members).set({ optedOutAt: new Date() }).where(eq(schema.members.id, GONE));
    await saveSetting(conn.db, "channelDirectory", DIRECTORY, null);
    await saveSetting(conn.db, "listenedChannelIds", [OPEN, SECRET], null);
    await writeBotState(conn.db, "jobs", { selfId: SELF, nextTickAt: new Date(Date.now() + MIN).toISOString(), tickMs: 5 * MIN, step: null });
    await conn.db.insert(schema.actionsLog).values(asked(5, "done", "createPoll"));
    stop = worldLive(conn.db, { live, secret: SECRET_KEY, onError: errors }).subscribe({ id: OTHER_BOT, isAdmin: false }, (more) => events.push(...more));
    await told();
  });
  beforeEach(() => {
    events = [];
  });
  afterAll(async () => {
    stop();
    expect(errors).not.toHaveBeenCalled();
    await conn.close();
    await drop();
  });

  it("tells who wrote where, once, and only that someone did in a private channel", async () => {
    const first = await say(TOM, OPEN);
    const second = await say(OTHER_BOT, OPEN, { replyToId: first });
    const hidden = await say(TOM, SECRET);
    const dm = await say(TOM, DM, { guildId: null });
    await say(SELF, OPEN);
    // Brought in by a catch-up.
    await say(TOM, OPEN, { ago: 60 * MIN });
    await told("messages");
    expect(of("message").map(({ id, room, memberId, name, replyTo }) => ({ id, room, memberId, name, replyTo }))).toEqual([
      { id: first, room: OPEN, memberId: TOM, name: null, replyTo: null },
      { id: second, room: OPEN, memberId: null, name: "musique", replyTo: first },
      { id: expect.stringMatching(/^p/) as string, room: expect.stringMatching(/^p/) as string, memberId: null, name: null, replyTo: null },
      // Not the DM: nothing is told of one before its decision (world-dms.test.ts).
    ]);
    const raw = JSON.stringify(events);
    for (const secret of [SECRET, hidden, dm, DM, "ce que quelqu'un a dit"]) expect(raw).not.toContain(secret);
    await told("messages");
    expect(of("message")).toHaveLength(3);
  });

  it("tells what it decided, with its reason and its call in a public channel only", async () => {
    const [open, hidden] = [await say(TOM, OPEN), await say(TOM, SECRET)];
    const runId = crypto.randomUUID();
    await conn.db.insert(schema.aiUsage).values([
      used("triage", { runId }),
      used("reply", { runId, provider: "gateway", model: "deepseek", costUsd: 0, passDebitUsd: 0.01, fallbackReason: "openrouter:x server_error", replyMessageIds: ["500000000000000001"] }),
    ]);
    const steps = [
      { tool: "searchWeb", summary: "", output: { ok: true } },
      { tool: "makeFile", summary: "", output: { ok: true, file: "liste.pdf" } },
      { tool: "renameMember", summary: "", output: { ok: true, pending: true } },
      { tool: "readPage", summary: "", output: { ok: false } },
      { tool: "sendReply", summary: "message envoyé" },
    ];
    await decided(open, OPEN, "replied", { runId, reason: "on lui parle", content: "ce que quelqu'un a dit", details: { steps, sent: "sa réponse" } });
    await decided(hidden, SECRET, "replied", { runId, reason: "on parle de lui", details: { steps } });
    await decided(hidden, SECRET, "reacted");
    await decided(open, OPEN, "ignored", { reason: "comme dans conseil-secret" });
    await decided(open, OPEN, "ignored", { authorId: GONE });
    await told("decisions", "ai_usage");
    const reply = { link: "gateway:deepseek", fallback: "error", costUsd: 0, passUsd: 0.01 };
    expect(of("decision")).toMatchObject([
      { message: open, room: OPEN, memberId: TOM, outcome: "replied", reason: "on lui parle", reply: { id: "500000000000000001", ...reply } },
      { memberId: null, outcome: "replied", reason: null, reply: { id: null, link: null, fallback: null, costUsd: 0, passUsd: 0.01 } },
      { memberId: null, outcome: "replied", reason: null },
      { message: open, outcome: "ignored", reason: null, reply: null },
    ]);
    expect(of("tool").map((t) => [t.tool, t.file, t.room])).toEqual([["searchWeb", null, OPEN], ["makeFile", "liste.pdf", OPEN]]);
    expect(of("call").map((c) => [c.task, c.link, c.fallback, c.passUsd])).toEqual([["triage", "openrouter:m", null, null], ["reply", "gateway:deepseek", "error", 0.01]]);
    const raw = JSON.stringify(events);
    for (const secret of [SECRET, "conseil-secret", hidden, DM, "sa réponse", "ce que quelqu'un a dit", "on parle de lui"]) expect(raw).not.toContain(secret);
    // The same private message has the same code in both.
    await told("messages");
    expect(of("message").map((m) => m.id)).toContain(of("decision")[1]?.message);
  });

  it("tells the newest of a burst, oldest first", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 250; i++) ids.push(await say(TOM, OPEN, { ago: -i }));
    await told("messages");
    expect(of("message").map((m) => m.id)).toEqual(ids.slice(-200));
  });

  it("tells an action once it is confirmed, even asked long before, and none done before they came", async () => {
    const [there, hidden] = [await say(TOM, OPEN), await say(TOM, SECRET)];
    await told("messages");
    events.length = 0;
    await conn.db.insert(schema.actionsLog).values([{ ...asked(9, "pending", "renameChannel"), sourceMessageId: there }, { ...asked(9, "pending", "lockChannel"), sourceMessageId: hidden }, asked(1, "pending", "setRole")]);
    await told("actions_log");
    expect(events).toEqual([]);
    await conn.db.update(schema.actionsLog).set({ status: "done" }).where(ne(schema.actionsLog.tool, "setRole"));
    const before = Date.now();
    await told("actions_log");
    expect(of("tool").map((t) => t.tool)).toEqual(["renameChannel"]);
    // Dated when it was done: the page leaves out what is older than its snapshot.
    expect(Date.parse(of("tool")[0]?.at ?? "")).toBeGreaterThanOrEqual(before);
    await told("actions_log");
    expect(events).toHaveLength(1);
  });

  it("says nothing of a thread: the site can't tell whether it is private", async () => {
    const id = await say(TOM, THREAD);
    await decided(id, THREAD, "replied", { reason: "on lui parle", details: { steps: [{ tool: "searchWeb", summary: "", output: { ok: true } }] } });
    await told("messages", "decisions");
    expect(events).toEqual([]);
  });

  it("welcomes in the public voice channels only", async () => {
    await decided("voice:a", VOICE, "replied");
    await decided("voice:b", SECRET_VOICE, "replied");
    await decided("voice:c", VOICE, "silent");
    await told("decisions");
    expect(events).toMatchObject([{ kind: "voice", memberId: TOM, channelId: VOICE }]);
  });

  it("tells what it learned and tidied, never the words nor a private origin", async () => {
    const [open, hidden, dm] = [await say(TOM, OPEN), await say(TOM, SECRET), await say(TOM, DM, { guildId: null })];
    const fact = (memberId: string, source: string) => ({ memberId, category: "tastes", content: "un fragment écrit", confidence: 0.9, nature: "fact" as const, sourceMessageIds: [source] });
    const rows = await conn.db.insert(schema.profileFacts).values([fact(TOM, open), fact(TOM, hidden), fact(TOM, dm), fact(GONE, open)]).returning({ id: schema.profileFacts.id });
    const op = (more: Partial<typeof schema.factOperations.$inferInsert>) => ({ memberId: TOM, factId: rows[0]?.id ?? null, op: "move", status: "done", reason: "mal rangé", run: "nightly", ...more });
    await conn.db.insert(schema.factOperations).values([op({ details: { from: "tastes", to: "humor" } }), op({ op: "delete", details: { before: "un fragment écrit" } }), op({ op: "merge", status: "planned" }), op({ memberId: GONE })]);
    await conn.db.insert(schema.relationships).values({ memberId: TOM });
    await conn.db.insert(schema.relationshipEvents).values({ memberId: TOM, affinityDelta: 0.5, trustDelta: -0.1, reason: "il a été gentil", sourceMessageId: hidden });
    await told("profile_facts", "fact_operations", "relationship_events");
    // Written in one go: in no order.
    expect(of("fragment").map((f) => [f.memberId, f.drawer, f.room]).sort()).toEqual([[TOM, "tastes", OPEN], [TOM, "tastes", null]].sort());
    expect(of("tidy").map((t) => [t.op, t.drawer, t.to])).toEqual([["move", "tastes", "humor"], ["delete", "tastes", null]]);
    // Its stone says why it went.
    expect(of("tidy").map((t) => t.grave?.reason)).toEqual([undefined, "mal rangé"]);
    expect(of("relation")).toMatchObject([{ memberId: TOM, affinity: 0.5, trust: -0.1 }]);
    const raw = JSON.stringify(events);
    for (const secret of [SECRET, hidden, "un fragment écrit", "il a été gentil", GONE]) expect(raw).not.toContain(secret);
  });

  it("leaves out a skill made for a private channel or that names one", async () => {
    const skill = (name: string, channelId: string | null = null) => ({ name, channelId, kind: "permanent" as const, rule: "une règle écrite", authorId: TOM });
    await conn.db.insert(schema.skills).values([skill("météo"), skill("caché", SECRET), skill("résumé de conseil-secret")]);
    await told("skills");
    expect(of("skill").map((s) => [s.name, s.memberId])).toEqual([["météo", TOM]]);
    // And the snapshot is to be read again.
    expect(of("world")).toHaveLength(1);
  });

  it("tells who comes and who leaves", async () => {
    const NEW = "100000000000000006";
    await syncGuildMembers(conn.db, [...everyone.filter((p) => p.id !== TOM), person(NEW, "nina")]);
    await told("members");
    expect(events).toMatchObject([{ kind: "member", memberId: NEW, name: "nina", isBot: false }, { kind: "left", memberId: TOM }]);
    await syncGuildMembers(conn.db, everyone);
    await told("members");
  });

  it("follows the bot's round, private channels by their code", async () => {
    const at = new Date().toISOString();
    const jobs = { selfId: SELF, nextTickAt: new Date(Date.now() + 4 * MIN).toISOString(), tickMs: 5 * MIN, step: "analyse", packet: { index: 1, of: 2, messages: 3, since: at }, reading: [OPEN, SECRET, THREAD].map((channelId) => ({ channelId, rule: "done", fromAt: at, toAt: at, count: 2 })), pass: { startedAt: at, reflection: null, steps: { vecteurs: { ms: 5, note: "" }, résumés: { ms: 5, note: "1 rapport relu" } } } };
    await writeBotState(conn.db, "jobs", jobs);
    await told("bot_state");
    expect(of("pass")).toMatchObject([{ next: jobs.nextTickAt, tickMs: 5 * MIN, step: "analyse", packet: { index: 1, of: 2 }, done: [{ step: "vecteurs", worked: false }, { step: "résumés", worked: true }] }]);
    expect(of("pass")[0]?.reading.map((r) => r.room)).toEqual([OPEN, expect.stringMatching(/^p/)]);
    expect(JSON.stringify(events)).not.toContain(SECRET);
    // Something else of its state changed: nothing to tell.
    await writeBotState(conn.db, "voice", { channelId: null });
    await told("bot_state");
    expect(of("pass")).toHaveLength(1);
  });

  it("stops telling about a channel the moment it is private", async () => {
    await told("messages");
    events = [];
    await saveSetting(conn.db, "channelDirectory", DIRECTORY.map((c) => (c.id === OPEN ? { ...c, isPublic: false } : c)), null);
    const id = await say(TOM, OPEN);
    await told("settings", "messages");
    expect(of("world")).toHaveLength(1);
    expect(of("message")).toMatchObject([{ memberId: null }]);
    expect(JSON.stringify(events)).not.toContain(OPEN);
    expect(JSON.stringify(events)).not.toContain(id);
    await saveSetting(conn.db, "channelDirectory", DIRECTORY, null);
  });

  describe("the messages that wait", () => {
    const site = () => createApp({ db: conn.db, auth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", live, game: { dir: null, secret: SECRET_KEY } });

    it("shows a public conversation whole and a private one's size", async () => {
      const response = await site().request("/api/jeu/attente", { headers: { "x-test-user": OWNER } });
      const raw = await response.text();
      const { conversations, pass } = worldWaiting.parse(JSON.parse(raw));
      expect(pass.step).toBe("analyse");
      const [open, hidden] = [conversations.filter((c) => c.room === OPEN), conversations.filter((c) => c.room.startsWith("p"))];
      expect(open.map((c) => c.count)).toEqual([1, open[1]?.messages.length]);
      expect(open[1]?.messages[0]).toMatchObject({ memberId: TOM, name: "tom", self: false, text: "ce que quelqu'un a dit" });
      expect(open[1]?.messages.some((m) => m.self)).toBe(true);
      expect(hidden).toHaveLength(1);
      expect(hidden[0]?.messages).toEqual([]);
      expect(hidden[0]?.count).toBeGreaterThan(1);
      expect(hidden[0]?.tokens).toBeGreaterThan(0);
      for (const secret of [SECRET, "conseil-secret"]) expect(raw).not.toContain(secret);
    });

    it("leaves out the channel being caught up, as « En attente » does", async () => {
      const rooms = async () => worldWaiting.parse(await (await site().request("/api/jeu/attente", { headers: { "x-test-user": OWNER } })).json()).conversations.map((c) => c.room);
      await writeBotState(conn.db, "catchup", { channelId: OPEN, phase: "analyse" });
      expect((await rooms()).filter((r) => !r.startsWith("d"))).toEqual([expect.stringMatching(/^p/)]);
      await writeBotState(conn.db, "catchup", { channelId: OPEN, phase: "fini" });
      expect(await rooms()).toContain(OPEN);
    });

    it("is worked out once for everyone, and again as soon as a right or the round changes", async () => {
      const app = site();
      const ask = async () => (await app.request("/api/jeu/attente", { headers: { "x-test-user": OWNER } })).text();
      const [first, meanwhile] = await Promise.all([ask(), ask()]);
      expect(meanwhile).toBe(first);
      expect(await ask()).toBe(first);
      changed("messages");
      expect(await ask()).toBe(first);
      let last = first;
      for (const type of ["settings", "bot_state"]) {
        changed(type);
        const next = await ask();
        expect(next).not.toBe(last);
        last = next;
      }
    });

    it.each(["/api/jeu/attente", "/api/jeu/direct"])("%s doesn't exist for anyone else, admins included", async (path) => {
      await conn.db.insert(schema.siteAdmins).values({ memberId: TOM, grantedBy: OWNER }).onConflictDoNothing();
      const answer = async (path: string, user: string) => {
        const response = await site().request(path, { headers: { "x-test-user": user } });
        return [response.status, await response.text()];
      };
      expect(await answer(path, TOM)).toEqual(await answer("/api/n-existe-pas", TOM));
    });

    it.each(["their session ends", "they leave the server"])("closes the stream when %s", async (how) => {
      let session: string | null = OWNER;
      const app = createApp({ db: conn.db, auth: { ...auth, discordId: () => Promise.resolve(session) }, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", live, game: { dir: null, secret: SECRET_KEY, heartbeatMs: 50 } });
      const listening = listeners.size;
      const response = await app.request("/api/jeu/direct");
      const reader = response.body?.getReader();
      let over = false;
      const reading = (async () => {
        while (!(await reader?.read())?.done);
        over = true;
      })();
      await new Promise((done) => setTimeout(done, 300));
      // Nothing changed: it stays open.
      expect(over).toBe(false);
      if (how === "their session ends") session = null;
      else await conn.db.update(schema.members).set({ inGuild: false }).where(eq(schema.members.id, OWNER));
      await vi.waitFor(() => {
        expect(over).toBe(true);
        expect(listeners.size).toBe(listening);
      });
      await reading;
      await conn.db.update(schema.members).set({ inGuild: true }).where(eq(schema.members.id, OWNER));
    });

    it("streams to someone let into the trial, until they are taken out", async () => {
      await saveTester(conn.db, TOM, "play", OWNER);
      const app = createApp({ db: conn.db, auth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", live, trial: { url: "http://game-essai:8091", secret: SECRET_KEY, heartbeatMs: 50 } });
      const listening = listeners.size;
      const response = await app.request("/api/jeu/direct", { headers: { "x-test-user": TOM } });
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      const reader = response.body?.getReader();
      let over = false;
      const reading = (async () => {
        while (!(await reader?.read())?.done);
        over = true;
      })();
      await new Promise((done) => setTimeout(done, 300));
      expect(over).toBe(false);
      await saveTester(conn.db, TOM, null, OWNER);
      await vi.waitFor(() => {
        expect(over).toBe(true);
        expect(listeners.size).toBe(listening);
      });
      await reading;
      expect((await app.request("/api/jeu/direct", { headers: { "x-test-user": TOM } })).status).toBe(404);
    });

    it("streams to the owner, the bot's round first, and rests when they leave", async () => {
      const app = site();
      const listening = listeners.size;
      const leave = new AbortController();
      const response = await app.request("/api/jeu/direct", { headers: { "x-test-user": OWNER }, signal: leave.signal });
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      expect(listeners.size).toBe(listening + 1);
      const reader = response.body?.getReader();
      let text = "";
      while (!text.includes('"kind":"pass"')) text += new TextDecoder().decode((await reader?.read())?.value as Uint8Array | undefined);
      await reader?.cancel();
      await vi.waitFor(() => {
        expect(listeners.size).toBe(listening);
      });
    });
  });
});
