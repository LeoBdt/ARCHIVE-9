import { createDb, eraseDmHistory, forgetMember, saveMessage, saveSetting, schema, syncGuildMembers, writeBotState, type BotSettings } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { gravesOfDay } from "@archive-9/game-protocol/grave";
import type { LiveEvent } from "@archive-9/game-protocol/live";
import { worldSnapshot, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp, type AuthPort } from "./app.ts";
import { worldLive } from "./world-live.ts";

// The tools, the files, the voice rooms, the graves and the updates: what the game is told of them, and what it isn't.

const url = process.env.TEST_DATABASE_URL;
const [OWNER, TOM, GONE, OTHER_BOT] = ["100000000000000001", "100000000000000002", "100000000000000004", "100000000000000005"] as const;
const SERVER = "900000000000000001";
const [OPEN, SECRET, VOICE, SECRET_VOICE, DM, THREAD] = ["200000000000000001", "200000000000000002", "200000000000000003", "200000000000000004", "300000000000000001", "200000000000000009"] as const;
/** Said in a public channel, a private one, a DM, a thread. */
const [PUBLIC, HIDDEN, IN_DM, IN_THREAD] = ["400000000000000001", "400000000000000003", "400000000000000002", "400000000000000004"] as const;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const SAID = "aime les pizzas au chorizo";
const room = (id: string, name: string, more: Partial<BotSettings["channelDirectory"][number]> = {}) => ({ id, name, category: null, isPublic: true, ...more });
const DIRECTORY = [room(OPEN, "blabla"), room(SECRET, "🔒┃conseil-secret", { isPublic: false }), room(VOICE, "Vocal 1", { voice: true }), room(SECRET_VOICE, "Vocal caché", { voice: true, isPublic: false })];
const auth: AuthPort = { handler: () => Promise.resolve(new Response("auth")), discordId: (headers) => Promise.resolve(headers.get("x-test-user")) };
const day = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(at);

describe.skipIf(!url)("what furnishes the castle and the graveyard", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let world: WorldSnapshot;
  let raw: string;
  const listeners = new Set<(type: string) => void>();
  const live = { subscribe: (l: (type: string) => void) => (listeners.add(l), () => listeners.delete(l)) };
  const errors = vi.fn();
  const events: LiveEvent[] = [];
  let stop: () => void;
  const ask = (path: string, user: string = OWNER) =>
    createApp({ db: conn.db, auth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org", live, game: { dir: null, secret: "s".repeat(32) } }).request(path, { headers: { "x-test-user": user } });
  const read = async () => {
    raw = await (await ask("/api/jeu/monde")).text();
    world = worldSnapshot.parse(JSON.parse(raw));
  };
  const told = async (...types: string[]) => {
    events.length = 0;
    for (const type of types) for (const listener of [...listeners]) listener(type);
    await new Promise((done) => setTimeout(done, 700));
    return events;
  };
  const jobs = (late = 0) => writeBotState(conn.db, "jobs", { selfId: "100000000000000003", nextTickAt: new Date(Date.now() + MIN - late).toISOString(), tickMs: 5 * MIN, step: null });
  const rooms = (list: [string, string[]][], ageMs = 0) => writeBotState(conn.db, "voice_rooms", { at: new Date(Date.now() - ageMs).toISOString(), rooms: list.map(([channelId, members]) => ({ channelId, members })) });
  const say = async (id: string, channelId: string, guildId: string | null) => {
    await saveMessage(conn.db, { id, guildId, channelId, authorId: TOM, content: "ce que quelqu'un a dit", replyToId: null, mentionedIds: [], createdAt: new Date() });
    return id;
  };
  const fact = async (more: Partial<typeof schema.profileFacts.$inferInsert> = {}) => {
    const [row] = await conn.db.insert(schema.profileFacts).values({ memberId: TOM, category: "tastes", content: SAID, confidence: 0.9, nature: "fact", sourceMessageIds: [PUBLIC], ...more }).returning({ id: schema.profileFacts.id, ref: schema.profileFacts.ref });
    if (!row) throw new Error("not written");
    return row;
  };
  const op = async (more: Partial<typeof schema.factOperations.$inferInsert> = {}, of: Partial<typeof schema.profileFacts.$inferInsert> = {}) => {
    const { id, ref } = await fact(of);
    await conn.db.insert(schema.factOperations).values({ memberId: of.memberId ?? TOM, factId: id, op: "delete", status: "done", reason: "Dit deux fois.", run: "nightly", ...more });
    return ref;
  };
  const step = (tool: string, output: Record<string, unknown> = { ok: true }) => ({ tool, summary: "", output });
  const decided = (channelId: string, steps: ReturnType<typeof step>[], more: Partial<typeof schema.decisions.$inferInsert> = {}) =>
    conn.db.insert(schema.decisions).values({ messageId: "m1", channelId, channelName: "un salon", guildId: SERVER, authorId: TOM, outcome: "replied", details: { steps }, ...more });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 5 });
    const person = (id: string, username: string, isBot = false) => ({ id, username, displayName: null, isBot, isKnownAiBot: false });
    await syncGuildMembers(conn.db, [person(OWNER, "leo"), person(TOM, "tom"), person(OTHER_BOT, "musique", true), person(GONE, "partie")]);
    await conn.db.update(schema.members).set({ optedOutAt: new Date() }).where(eq(schema.members.id, GONE));
    await saveSetting(conn.db, "channelDirectory", DIRECTORY, null);
    await saveSetting(conn.db, "listenedChannelIds", [OPEN, SECRET], null);
    await say(PUBLIC, OPEN, SERVER);
    await say(HIDDEN, SECRET, SERVER);
    await say(IN_DM, DM, null);
    await say(IN_THREAD, THREAD, SERVER);
    await jobs();
    stop = worldLive(conn.db, { live, secret: "s".repeat(32), onError: errors }).subscribe({ id: TOM, isAdmin: false }, (more) => events.push(...more));
    await told();
  });
  afterAll(async () => {
    stop();
    expect(errors).not.toHaveBeenCalled();
    await conn.close();
    await drop();
  });

  it("counts the tools of the day in public channels, whatever was only asked for or failed left out", async () => {
    const before = new Date(Date.now() - 3 * DAY);
    await decided(OPEN, [step("searchWeb"), step("makeFile", { ok: true, file: "liste.pdf" }), step("setRole", { ok: true, pending: true }), step("readPage", { ok: false }), step("sendReply"), step("addReaction")]);
    await decided(OPEN, [step("searchWeb"), step("makeFile", { ok: true, file: "pour conseil-secret.pdf" })]);
    await decided(SECRET, [step("makeFile", { ok: true, file: "budget.pdf" })]);
    await decided(SECRET, [step("searchWeb"), step("lockChannel")]);
    await decided(THREAD, [step("searchWeb"), step("pollThread")]);
    await decided(DM, [step("makeFile", { ok: true, file: "lettre.pdf" }), step("searchArchives"), step("searchWeb")], { guildId: null });
    await decided(OPEN, [step("searchWeb"), step("searchWeb"), step("setReminder")], { createdAt: before });
    await decided(OPEN, [step("howIWork")], { authorId: GONE });
    const action = (tool: string, sourceMessageId: string, status: "done" | "pending") => ({ tool, tier: "controlled" as const, params: {}, status, sourceMessageId });
    await conn.db.insert(schema.actionsLog).values([action("createPoll", PUBLIC, "done"), action("renameChannel", PUBLIC, "pending"), action("pinMessage", IN_DM, "done"), action("banMember", HIDDEN, "done"), action("slowMode", IN_THREAD, "done"), action("moveChannel", "499999999999999999", "done")]);
    await read();
    expect(world.today.tools).toEqual([{ tool: "searchWeb", count: 2 }, { tool: "makeFile", count: 2 }, { tool: "addReaction", count: 1 }, { tool: "createPoll", count: 1 }, { tool: "setReminder", count: 0 }]);
    // The pigeon and the table of orders count the same searches.
    expect(world.today.webSearches).toBe(2);
    // A name that says a private channel stays out, its file counts.
    expect(world.today.files).toEqual({ count: 2, names: ["liste.pdf"] });
    for (const hidden of ["budget.pdf", "lettre.pdf", "conseil-secret"]) expect(raw).not.toContain(hidden);
  });

  it("puts in the voice rooms who the site lists, and says nothing of a private one", async () => {
    await rooms([[VOICE, [TOM, GONE, OTHER_BOT, "100000000000000099"]], [SECRET_VOICE, [OWNER]]]);
    await read();
    expect(world.voice.channels).toEqual([{ id: VOICE, name: "Vocal 1", category: null, members: [TOM] }]);
    for (const hidden of [SECRET_VOICE, "Vocal caché", GONE]) expect(raw).not.toContain(hidden);
    const seen = await told("bot_state");
    expect(seen.filter((e) => e.kind === "voiceRooms")).toMatchObject([{ rooms: [{ channelId: VOICE, members: [TOM] }] }]);
    expect(JSON.stringify(seen)).not.toContain(SECRET_VOICE);
    expect(JSON.stringify(seen)).not.toContain(OWNER);
    // Someone moves in the private one: nothing to tell.
    await rooms([[VOICE, [TOM]], [SECRET_VOICE, []]]);
    expect((await told("bot_state")).filter((e) => e.kind === "voiceRooms")).toEqual([]);
    await rooms([[VOICE, []]]);
    expect((await told("bot_state")).filter((e) => e.kind === "voiceRooms")).toMatchObject([{ rooms: [{ channelId: VOICE, members: [] }] }]);
  });

  it("stops saying who is in voice once the bot no longer does", async () => {
    await writeBotState(conn.db, "voice", { channelId: VOICE, people: 9 });
    await rooms([[VOICE, [TOM, GONE]]], 2 * MIN);
    await read();
    expect(world.voice.channels[0]?.members).toEqual([TOM]);
    // As many as the tent names: one more would tell of someone who left the archive.
    expect(world.voice.bot).toEqual({ channelId: VOICE, people: 1 });
    await told("bot_state");
    await rooms([[VOICE, [TOM]]], 4 * MIN);
    await read();
    expect(world.voice.channels[0]?.members).toEqual([]);
    expect((await told("bot_state")).filter((e) => e.kind === "voiceRooms")).toMatchObject([{ rooms: [{ channelId: VOICE, members: [] }] }]);
    await jobs(30 * MIN);
    await read();
    expect(world.bot.alive).toBe(false);
    expect(world.voice.bot).toBeNull();
    await jobs();
  });

  it("tells of each grave its date, its pass, whose it was and why, never what it said", async () => {
    await told("fact_operations");
    const old = new Date(Date.now() - 3 * DAY);
    const refs = {
      plain: await op({}),
      quoting: await op({ reason: `« ${SAID} » n'est plus vrai.`, details: { before: SAID } }),
      private: await op({ reason: "Il l'a démenti dans conseil-secret." }),
      spaced: await op({ reason: "Il l'a dit au Conseil secret." }),
      naming: await op({ reason: "Comme partie, il n'aime plus." }),
      hidden: await op({ reason: "Dit au conseil." }, { sourceMessageIds: [PUBLIC, HIDDEN] }),
      thread: await op({ reason: "Dit dans un fil." }, { sourceMessageIds: [IN_THREAD] }),
      lost: await op({ reason: "Sa source est partie." }, { sourceMessageIds: [PUBLIC, "499999999999999999"] }),
      unsourced: await op({ reason: "Écrit sur le site." }, { sourceMessageIds: [] }),
      dm: await op({ reason: "Il me l'a dit en privé." }, { sourceMessageIds: [IN_DM] }),
      old: await op({ run: "analysis", createdAt: old, decidedAt: old }),
      waiting: await op({ status: "planned" }),
      merge: await op({ op: "merge", details: { after: SAID, merged: [{ id: (await fact()).id, ref: "ABC234", content: "adore la pizza" }] } }),
      mergeDm: await op({ op: "merge", reason: "Il me l'a redit en privé.", details: { merged: [{ id: (await fact({ sourceMessageIds: [IN_DM] })).id, ref: "ABC235", content: "adore la pizza" }] } }),
      gone: await op({}, { memberId: GONE }),
      dismissed: await op({ status: "dismissed" }),
    };
    await read();
    const reason = Object.fromEntries(world.graves.newest.map((g) => [g.ref, g.reason]));
    expect(reason).toEqual({ [refs.plain]: "Dit deux fois.", [refs.quoting]: null, [refs.private]: null, [refs.spaced]: null, [refs.naming]: null, [refs.hidden]: null, [refs.thread]: null, [refs.lost]: null, [refs.unsourced]: null, [refs.mergeDm]: null, [refs.dm]: null, [refs.old]: "Dit deux fois.", [refs.waiting]: "Dit deux fois.", [refs.merge]: "Dit deux fois." });
    expect(world.graves.newest.find((g) => g.ref === refs.merge)).toMatchObject({ op: "merge", run: "nightly", memberId: TOM, drawer: "tastes", merged: ["ABC234"] });
    expect(world.graves).toMatchObject({ days: [{ day: day(old), count: 1 }, { day: day(new Date()), count: 10 }], merges: { done: 2, today: 2, waiting: 0 }, waiting: 1 });
    for (const hidden of [SAID, "adore la pizza", "en privé", "conseil-secret", GONE]) expect(raw).not.toContain(hidden);

    // The same of the day's page in the register, and of the stream.
    const page = await (await ask(`/api/jeu/cimetiere/${day(new Date())}`)).text();
    expect(gravesOfDay.parse(JSON.parse(page)).graves.map((g) => g.ref).sort()).toEqual([refs.plain, refs.quoting, refs.private, refs.spaced, refs.naming, refs.hidden, refs.thread, refs.lost, refs.unsourced, refs.dm].sort());
    const stream = await told("fact_operations");
    expect(stream.flatMap((e) => (e.kind === "tidy" && e.grave ? [[e.grave.ref, e.grave.reason]] : [])).sort()).toEqual([[refs.plain, "Dit deux fois."], [refs.quoting, null], [refs.private, null], [refs.dm, null], [refs.spaced, null], [refs.naming, null], [refs.hidden, null], [refs.thread, null], [refs.lost, null], [refs.unsourced, null], [refs.mergeDm, null], [refs.merge, "Dit deux fois."]].sort());
    for (const text of [page, JSON.stringify(stream)]) for (const hidden of [SAID, "adore la pizza", "en privé", "conseil-secret", GONE]) expect(text).not.toContain(hidden);
  });

  it("keeps the reason of a grave to itself once the DM it came from is erased", async () => {
    await saveMessage(conn.db, { id: "400000000000000010", guildId: null, channelId: "300000000000000002", authorId: OWNER, content: "je pars en mars", replyToId: null, mentionedIds: [], createdAt: new Date() });
    const from = { memberId: OWNER, content: "part en mars", sourceMessageIds: ["400000000000000010"] };
    const refs = [await op({ reason: "Il part plus tôt." }, from), await op({ reason: "Il part plus tôt.", status: "planned" }, from)];
    const reasons = async () => {
      await read();
      const page = gravesOfDay.parse(await (await ask(`/api/jeu/cimetiere/${day(new Date())}`)).json());
      return [...world.graves.newest, ...page.graves].filter((g) => refs.includes(g.ref)).map((g) => g.reason);
    };
    expect(await reasons()).toEqual([null, null, null]);
    expect(await eraseDmHistory(conn.db, OWNER)).toEqual({ messages: 1, facts: 2 });
    expect(await reasons()).toEqual([null, null, null]);
  });

  it("opens the register to who may play only, on a real day", async () => {
    expect((await ask(`/api/jeu/cimetiere/${day(new Date())}`, TOM)).status).toBe(404);
    for (const wrong of ["hier", "0000-01-01", "2014-12-31"]) expect((await ask(`/api/jeu/cimetiere/${wrong}`)).status).toBe(404);
  });

  it("dates its milestones and its birth", async () => {
    await saveSetting(conn.db, "liveScreen", { ...(await liveScreen()), milestones: { facts: 2, bigFacts: 4, relations: 1, skills: 1, replies: 7, versions: 1 } }, null);
    const at = new Date(Date.now() - 10 * DAY);
    await conn.db.insert(schema.releases).values({ kind: "core", label: "Mirys", sha: "a".repeat(40), createdAt: at });
    await conn.db.insert(schema.selfStateVersions).values({ label: 1, source: "initial", createdAt: at, state: { mood: "curieux", opinions: [], runningJokes: [], notes: "", resolutions: [] } });
    await read();
    expect(world.milestones.find((m) => m.kind === "versions")).toEqual({ kind: "versions", value: 1, at: at.toISOString(), big: false });
    expect(world.milestones.filter((m) => m.kind === "facts").map((m) => [m.value, m.big]).slice(0, 2)).toEqual([[2, false], [4, true]]);
    expect(world.repliesMilestone).toBe(7);
    // DMs erased since don't move the day it was reached.
    const facts = () => world.milestones.filter((m) => m.kind === "facts");
    const before = facts();
    await saveMessage(conn.db, { id: "400000000000000011", guildId: null, channelId: "300000000000000003", authorId: TOM, content: "x", replyToId: null, mentionedIds: [], createdAt: new Date() });
    await fact({ sourceMessageIds: ["400000000000000011"], createdAt: at });
    await read();
    const reached = facts();
    expect(reached).not.toEqual(before);
    await conn.db.delete(schema.messages).where(eq(schema.messages.id, IN_DM));
    await eraseDmHistory(conn.db, TOM);
    await read();
    expect(facts()).toEqual(reached);
    expect(world.bot.bornAt).toBe(at.toISOString());
  });
  const liveScreen = async () => (await import("@archive-9/db").then((d) => d.readSettings(conn.db))).liveScreen;

  it("counts what each person wrote in public, the only figure of theirs it gives", async () => {
    await read();
    expect(world.people.find((p) => p.id === TOM)).toMatchObject({ messages: 1, today: 1 });
  });

  it("forgets where someone was in voice when they leave the archive", async () => {
    await rooms([[VOICE, [OWNER, TOM]]]);
    await forgetMember(conn.db, TOM);
    const [kept] = await conn.db.select().from(schema.botState).where(eq(schema.botState.key, "voice_rooms"));
    expect(kept?.value).toMatchObject({ rooms: [{ channelId: VOICE, members: [OWNER] }] });
  });

  it("tells where an update stands, to a page that comes late too", async () => {
    const sha = "0a1b2c3d".padEnd(40, "0");
    await conn.db.insert(schema.deploySteps).values({ sha, step: "pulled" });
    expect(await told("deploy_steps")).toMatchObject([{ kind: "deploy", step: "pulled", version: expect.stringMatching(/^\p{Lu}/u) as string }]);
    expect(await told("deploy_steps")).toEqual([]);
    await conn.db.insert(schema.deploySteps).values({ sha, step: "up" });
    const late: LiveEvent[] = [];
    const leave = worldLive(conn.db, { live, secret: "s".repeat(32), onError: errors }).subscribe({ id: TOM, isAdmin: false }, (more) => late.push(...more));
    await vi.waitFor(() => {
      expect(late).toMatchObject([{ kind: "pass" }, { kind: "deploy", step: "up" }]);
    });
    leave();
  });
});
