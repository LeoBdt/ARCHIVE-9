import { createDb, saveMessage, saveSetting, schema, syncGuildMembers, writeBotState, type BotSettings } from "@archive-9/db";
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
const [OPEN, SECRET, VOICE, SECRET_VOICE, DM] = ["200000000000000001", "200000000000000002", "200000000000000003", "200000000000000004", "300000000000000001"] as const;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const SAID = "aime les pizzas au chorizo";
const room = (id: string, name: string, more: Partial<BotSettings["channelDirectory"][number]> = {}) => ({ id, name, category: null, isPublic: true, ...more });
const DIRECTORY = [room(OPEN, "blabla"), room(SECRET, "conseil-secret", { isPublic: false }), room(VOICE, "Vocal 1", { voice: true }), room(SECRET_VOICE, "Vocal caché", { voice: true, isPublic: false })];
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
  const rooms = (list: [string, string[]][]) => writeBotState(conn.db, "voice_rooms", list.map(([channelId, members]) => ({ channelId, members })));
  const say = async (id: string, channelId: string, guildId: string | null) => {
    await saveMessage(conn.db, { id, guildId, channelId, authorId: TOM, content: "ce que quelqu'un a dit", replyToId: null, mentionedIds: [], createdAt: new Date() });
    return id;
  };
  const fact = async (more: Partial<typeof schema.profileFacts.$inferInsert> = {}) => {
    const [row] = await conn.db.insert(schema.profileFacts).values({ memberId: TOM, category: "tastes", content: SAID, confidence: 0.9, nature: "fact", ...more }).returning({ id: schema.profileFacts.id, ref: schema.profileFacts.ref });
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

  it("counts the tools of the day, whatever was only asked for or failed left out, and nothing done in DM", async () => {
    const before = new Date(Date.now() - 3 * DAY);
    await decided(OPEN, [step("searchWeb"), step("makeFile", { ok: true, file: "liste.pdf" }), step("setRole", { ok: true, pending: true }), step("readPage", { ok: false }), step("sendReply"), step("addReaction")]);
    await decided(OPEN, [step("searchWeb"), step("makeFile", { ok: true, file: "pour conseil-secret.pdf" })]);
    await decided(SECRET, [step("makeFile", { ok: true, file: "budget.pdf" })]);
    await decided(DM, [step("makeFile", { ok: true, file: "lettre.pdf" }), step("searchArchives")], { guildId: null });
    await decided(OPEN, [step("searchWeb"), step("searchWeb"), step("setReminder")], { createdAt: before });
    await decided(OPEN, [step("howIWork")], { authorId: GONE });
    const action = (tool: string, sourceMessageId: string, status: "done" | "pending") => ({ tool, tier: "controlled" as const, params: {}, status, sourceMessageId });
    await conn.db.insert(schema.actionsLog).values([action("createPoll", await say("400000000000000001", OPEN, SERVER), "done"), action("renameChannel", "400000000000000001", "pending"), action("pinMessage", await say("400000000000000002", DM, null), "done")]);
    await read();
    expect(world.today.tools).toEqual([{ tool: "searchWeb", count: 2 }, { tool: "makeFile", count: 3 }, { tool: "addReaction", count: 1 }, { tool: "createPoll", count: 1 }, { tool: "setReminder", count: 0 }]);
    // One made in a private channel counts, without its name.
    expect(world.today.files).toEqual({ count: 3, names: ["liste.pdf"] });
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

  it("empties the voice rooms of a bot that stopped", async () => {
    await rooms([[VOICE, [TOM]]]);
    await jobs(30 * MIN);
    await read();
    expect(world.bot.alive).toBe(false);
    expect(world.voice.channels[0]?.members).toEqual([]);
    await jobs();
    await read();
    expect(world.bot.alive).toBe(true);
    expect(world.voice.channels[0]?.members).toEqual([TOM]);
  });

  it("tells of each grave its date, its pass, whose it was and why, never what it said", async () => {
    await told("fact_operations");
    const old = new Date(Date.now() - 3 * DAY);
    const refs = {
      plain: await op({}),
      quoting: await op({ reason: `« ${SAID} » n'est plus vrai.`, details: { before: SAID } }),
      private: await op({ reason: "Il l'a démenti dans conseil-secret." }),
      dm: await op({ reason: "Il me l'a dit en privé." }, { sourceMessageIds: ["400000000000000002"] }),
      old: await op({ run: "analysis", createdAt: old, decidedAt: old }),
      waiting: await op({ status: "planned" }),
      merge: await op({ op: "merge", details: { after: SAID, merged: [{ id: "x", ref: "ABC234", content: "adore la pizza" }] } }),
      gone: await op({}, { memberId: GONE }),
      dismissed: await op({ status: "dismissed" }),
    };
    await read();
    const reason = Object.fromEntries(world.graves.newest.map((g) => [g.ref, g.reason]));
    expect(reason).toEqual({ [refs.plain]: "Dit deux fois.", [refs.quoting]: null, [refs.private]: null, [refs.dm]: null, [refs.old]: "Dit deux fois.", [refs.waiting]: "Dit deux fois.", [refs.merge]: "Dit deux fois." });
    expect(world.graves.newest.find((g) => g.ref === refs.merge)).toMatchObject({ op: "merge", run: "nightly", memberId: TOM, drawer: "tastes", merged: ["ABC234"] });
    expect(world.graves).toMatchObject({ days: [{ day: day(old), count: 1 }, { day: day(new Date()), count: 4 }], merges: { done: 1, today: 1, waiting: 0 }, waiting: 1 });
    for (const hidden of [SAID, "adore la pizza", "en privé", "conseil-secret", GONE]) expect(raw).not.toContain(hidden);

    // The same of the day's page in the register, and of the stream.
    const page = await (await ask(`/api/jeu/cimetiere/${day(new Date())}`)).text();
    expect(gravesOfDay.parse(JSON.parse(page)).graves.map((g) => g.ref).sort()).toEqual([refs.plain, refs.quoting, refs.private, refs.dm].sort());
    const stream = await told("fact_operations");
    expect(stream.flatMap((e) => (e.kind === "tidy" && e.grave ? [[e.grave.ref, e.grave.reason]] : [])).sort()).toEqual([[refs.plain, "Dit deux fois."], [refs.quoting, null], [refs.private, null], [refs.dm, null], [refs.merge, "Dit deux fois."]].sort());
    for (const text of [page, JSON.stringify(stream)]) for (const hidden of [SAID, "adore la pizza", "en privé", "conseil-secret", GONE]) expect(text).not.toContain(hidden);
  });

  it("opens the register to who may play only, on a real day", async () => {
    expect((await ask(`/api/jeu/cimetiere/${day(new Date())}`, TOM)).status).toBe(404);
    expect((await ask("/api/jeu/cimetiere/hier")).status).toBe(404);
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
    expect(world.bot.bornAt).toBe(at.toISOString());
  });
  const liveScreen = async () => (await import("@archive-9/db").then((d) => d.readSettings(conn.db))).liveScreen;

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
