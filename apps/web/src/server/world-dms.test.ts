import { createDb, saveMessage, saveSetting, schema, setDmPrivate, syncGuildMembers, writeBotState } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { worldWaiting, type LiveEvent } from "@archive-9/game-protocol/live";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hutsNow } from "./world-dms.ts";
import { worldLive, worldWaitingRoom } from "./world-live.ts";

const url = process.env.TEST_DATABASE_URL;
const [OWNER, TOM, SELF, ZOE, NINA, PAUL] = ["100000000000000001", "100000000000000002", "100000000000000003", "100000000000000004", "100000000000000005", "100000000000000006"] as const;
/** The DM of each. Zoé made hers private. */
const [TOM_DM, ZOE_DM, PAUL_DM, NINA_DM] = ["300000000000000001", "300000000000000002", "300000000000000003", "300000000000000004"] as const;
const secret = "s".repeat(32);
const MIN = 60_000;
/** The site's owner is an admin of it. */
const VIEWERS = { owner: { id: OWNER, isAdmin: true }, member: { id: NINA, isAdmin: false }, tom: { id: TOM, isAdmin: false }, zoe: { id: ZOE, isAdmin: false } };
type Who = keyof typeof VIEWERS;
const WHO = Object.keys(VIEWERS) as Who[];
const SAID = "ce qui est dit en privé";

describe.skipIf(!url)("the DMs, as each player is told", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const listeners = new Set<(type: string) => void>();
  const live = { subscribe: (l: (type: string) => void) => (listeners.add(l), () => listeners.delete(l)) };
  const errors = vi.fn();
  const got = new Map<Who, LiveEvent[]>();
  const stops: (() => void)[] = [];
  let n = 0;
  const person = (id: string, username: string, isBot = false) => ({ id, username, displayName: null, isBot, isKnownAiBot: false });
  const newId = () => `4000000000000000${String(++n).padStart(2, "0")}`;
  const say = async (authorId: string, channelId: string, ago = 0) => {
    const id = newId();
    await saveMessage(conn.db, { id, guildId: null, channelId, authorId, content: SAID, replyToId: null, mentionedIds: [], createdAt: new Date(Date.now() - ago) });
    return id;
  };
  const answered = async (authorId: string, channelId: string, messageId: string, outcome = "replied", details: typeof schema.decisions.$inferInsert.details = {}, ago = 0) => {
    const runId = crypto.randomUUID();
    if (outcome === "replied") await conn.db.insert(schema.aiUsage).values({ runId, task: "reply", provider: "openrouter", model: "m", costUsd: 0.25, durationMs: 1, status: "ok", replyMessageIds: ["500000000000000001"] });
    await conn.db.insert(schema.decisions).values({ runId, messageId, channelId, guildId: null, authorId, outcome, reason: "il lui parle", createdAt: new Date(Date.now() - ago), details: { steps: [{ tool: "makeFile", summary: "", output: { ok: true, file: "liste.pdf" } }], ...details } });
  };
  const told = async () => {
    for (const type of ["messages", "decisions"]) for (const listener of [...listeners]) listener(type);
    await new Promise((done) => setTimeout(done, 700));
  };
  const events = (who: Who) => (got.get(who) ?? []).filter((e) => e.kind !== "pass");
  const kinds = (who: Who) => events(who).map((e) => e.kind).sort();

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 5 });
    await syncGuildMembers(conn.db, [person(OWNER, "leo"), person(TOM, "tom"), person(SELF, "archive-9", true), person(ZOE, "zoe"), person(NINA, "nina"), person(PAUL, "paul")]);
    await setDmPrivate(conn.db, ZOE, true);
    await saveSetting(conn.db, "channelDirectory", [], null);
    await writeBotState(conn.db, "jobs", { selfId: SELF, nextTickAt: new Date(Date.now() + MIN).toISOString(), tickMs: 5 * MIN, step: null });
    const happening = worldLive(conn.db, { live, secret, onError: errors });
    for (const who of WHO) stops.push(happening.subscribe(VIEWERS[who], (more) => got.set(who, [...(got.get(who) ?? []), ...more])));
    await told();
  });
  beforeEach(async () => {
    await told();
    await conn.db.delete(schema.messages);
    await conn.db.delete(schema.decisions);
    got.clear();
  });
  afterAll(async () => {
    for (const stop of stops) stop();
    expect(errors).not.toHaveBeenCalled();
    await conn.close();
    await drop();
  });

  it.each<[Who, boolean]>([["owner", true], ["tom", true], ["member", false], ["zoe", false]])("an open DM's letter, for %s: read = %s", async (who, reads) => {
    const id = await say(TOM, TOM_DM);
    await answered(TOM, TOM_DM, id, "reacted");
    await told();
    const raw = JSON.stringify(events(who));
    // Its text is never in the stream, nor the channel.
    for (const never of [SAID, TOM_DM]) expect(raw).not.toContain(never);
    const [message, decision] = [events(who).find((e) => e.kind === "message"), events(who).find((e) => e.kind === "decision")];
    expect(message?.room).toMatch(/^d[0-9a-f]{16}$/);
    expect(decision?.room).toBe(message?.room);
    expect(decision?.message).toBe(message?.id);
    if (reads) {
      expect(kinds(who)).toEqual(["decision", "message", "tool"]);
      expect(message).toMatchObject({ id, memberId: TOM });
      expect(decision).toMatchObject({ memberId: TOM, outcome: "reacted", reason: "il lui parle" });
      return;
    }
    expect(kinds(who)).toEqual(["decision", "message"]);
    expect(message).toMatchObject({ memberId: null, name: null, replyTo: null });
    // « Réponse envoyée en MP », says the Journal of a reaction too.
    expect(decision).toMatchObject({ memberId: null, outcome: "replied", reason: null });
    for (const hidden of [id, TOM, "tom", "liste.pdf"]) expect(raw).not.toContain(hidden);
  });

  it.each<[Who, boolean]>([["zoe", true], ["owner", false], ["member", false], ["tom", false]])("a DM made private, of which only the decision is kept, for %s: read = %s", async (who, reads) => {
    const id = newId();
    await answered(ZOE, ZOE_DM, id, "replied", { private: true });
    await told();
    const [message, decision] = [events(who).find((e) => e.kind === "message"), events(who).find((e) => e.kind === "decision")];
    // The letter goes out all the same, and its decision finds it.
    expect(decision?.message).toBe(message?.id);
    expect(message).toMatchObject({ memberId: reads ? ZOE : null, name: null });
    expect(decision).toMatchObject({ memberId: reads ? ZOE : null, reason: reads ? "il lui parle" : null, outcome: "replied", reply: { id: reads ? "500000000000000001" : null } });
    if (!reads) for (const hidden of [id, ZOE, "zoe", ZOE_DM, "liste.pdf", "500000000000000001"]) expect(JSON.stringify(events(who))).not.toContain(hidden);
  });

  it("gives each conversation under way a hut, whose it is only to who may read it", async () => {
    await say(TOM, TOM_DM, 9 * MIN);
    await say(SELF, TOM_DM, 2 * MIN);
    await answered(ZOE, ZOE_DM, newId(), "replied", { private: true }, 5 * MIN);
    // Over: silent for more than 15 minutes.
    await say(PAUL, PAUL_DM, 16 * MIN);
    const inside = async (who: Who) => (await hutsNow(conn.db, VIEWERS[who], secret)).map((h) => h.memberId);
    expect(await inside("owner")).toEqual([TOM, null]);
    expect(await inside("tom")).toEqual([TOM, null]);
    expect(await inside("zoe")).toEqual([null, ZOE]);
    expect(await inside("member")).toEqual([null, null]);
    const raw = JSON.stringify(await hutsNow(conn.db, VIEWERS.member, secret));
    for (const hidden of [TOM, ZOE, TOM_DM, ZOE_DM, "tom", "zoe"]) expect(raw).not.toContain(hidden);
  });

  it("keeps three huts, for those that began first", async () => {
    for (const [who, dm, began] of [[TOM, TOM_DM, 12], [PAUL, PAUL_DM, 9], [NINA, NINA_DM, 7], [ZOE, ZOE_DM, 4]] as const) await say(who, dm, began * MIN);
    // Whoever spoke last doesn't take the hut of another.
    await say(PAUL, PAUL_DM);
    expect((await hutsNow(conn.db, { id: OWNER, isAdmin: true }, secret)).map((h) => h.memberId)).toEqual([TOM, PAUL, NINA]);
  });

  it("closes to the others the moment its member makes it private", async () => {
    await say(PAUL, PAUL_DM);
    const owner = async () => (await hutsNow(conn.db, VIEWERS.owner, secret)).map((h) => h.memberId);
    expect(await owner()).toEqual([PAUL]);
    await setDmPrivate(conn.db, PAUL, true);
    expect(await owner()).toEqual([null]);
    await conn.db.update(schema.members).set({ dmPrivateAt: null }).where(eq(schema.members.id, PAUL));
  });

  it("shows the messages that wait to who may read them, their number to the rest", async () => {
    const id = await say(TOM, TOM_DM, MIN);
    await say(SELF, TOM_DM);
    // Kept from before she made them private.
    await say(ZOE, ZOE_DM);
    // The bot wrote first: nobody can say whose it is.
    await say(SELF, PAUL_DM);
    const room = worldWaitingRoom(conn.db, { secret });
    const read = async (who: Who) => worldWaiting.parse(JSON.parse(await room.read(VIEWERS[who]))).conversations.map((c) => [c.count, c.messages.length]);
    expect(await read("owner")).toEqual([[2, 2], [1, 0], [1, 0]]);
    expect(await read("tom")).toEqual([[2, 2], [1, 0], [1, 0]]);
    expect(await read("zoe")).toEqual([[2, 0], [1, 1], [1, 0]]);
    expect(await read("member")).toEqual([[2, 0], [1, 0], [1, 0]]);
    const raw = await room.read(VIEWERS.member);
    for (const hidden of [SAID, id, TOM, ZOE, TOM_DM, ZOE_DM, "tom", "zoe"]) expect(raw).not.toContain(hidden);
  });
});
