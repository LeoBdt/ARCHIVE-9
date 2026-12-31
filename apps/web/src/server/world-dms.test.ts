import { createDb, eraseDmHistory, saveMessage, saveSetting, schema, setDmPrivate, syncGuildMembers, writeBotState } from "@archive-9/db";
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
    const call = { runId, provider: "openrouter", model: "m", costUsd: 0.25, durationMs: 1, status: "ok" as const };
    await conn.db.insert(schema.aiUsage).values([{ ...call, task: "triage" }, ...(outcome === "replied" ? [{ ...call, task: "reply" as const, fallbackReason: "openrouter:x server_error", replyMessageIds: ["500000000000000001"] }] : [])]);
    await conn.db.insert(schema.decisions).values({ runId, messageId, channelId, guildId: null, authorId, outcome, reason: "il lui parle", createdAt: new Date(Date.now() - ago), details: { steps: [{ tool: "makeFile", summary: "", output: { ok: true, file: "liste.pdf" } }], ...details } });
  };
  const told = async () => {
    for (const type of ["messages", "decisions", "bot_state"]) for (const listener of [...listeners]) listener(type);
    await new Promise((done) => setTimeout(done, 700));
  };
  const events = (who: Who) => (got.get(who) ?? []).filter((e) => e.kind !== "pass");
  const letters = (who: Who) => events(who).flatMap((e) => (e.kind === "message" ? [e] : []));
  const huts = (who: Who) => hutsNow(conn.db, VIEWERS[who], secret);
  /** So long ago that what comes next is another conversation. */
  const longAgo = () => conn.db.update(schema.decisions).set({ createdAt: new Date(Date.now() - 40 * MIN) });
  const jobs = (reading: { channelId: string; fromAt: string; toAt: string }[] = []) => writeBotState(conn.db, "jobs", { selfId: SELF, nextTickAt: new Date(Date.now() + MIN).toISOString(), tickMs: 5 * MIN, step: reading.length ? "analyse" : null, reading: reading.map((x) => ({ ...x, rule: "done", count: 1 })) });
  const kinds = (who: Who) => events(who).map((e) => e.kind).sort();

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 5 });
    await syncGuildMembers(conn.db, [person(OWNER, "leo"), person(TOM, "tom"), person(SELF, "archive-9", true), person(ZOE, "zoe"), person(NINA, "nina"), person(PAUL, "paul")]);
    await setDmPrivate(conn.db, ZOE, true);
    await saveSetting(conn.db, "channelDirectory", [], null);
    await jobs();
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
    expect(decision).toMatchObject({ memberId: reads ? ZOE : null, reason: reads ? "il lui parle" : null, outcome: "replied", reply: { id: reads ? "500000000000000001" : null, costUsd: 0.25, passUsd: null } });
    // The Journal's list doesn't name the model of what it hides, nor why another answered.
    const [link, fallback] = reads ? ["openrouter:m", "error"] : [null, null];
    expect(decision).toMatchObject({ reply: { link, fallback } });
    if (!reads) for (const hidden of [id, ZOE, "zoe", ZOE_DM, "liste.pdf", "500000000000000001"]) expect(JSON.stringify(events(who))).not.toContain(hidden);
  });

  it("tells nothing of a DM the Journal leaves out: a message not decided yet, or left alone while the bot is paused", async () => {
    await say(TOM, TOM_DM);
    await conn.db.insert(schema.decisions).values({ messageId: await say(PAUL, PAUL_DM), channelId: PAUL_DM, guildId: null, authorId: PAUL, outcome: "ignored", reason: "paused" });
    await told();
    for (const who of WHO) {
      expect(events(who)).toEqual([]);
      expect(await huts(who)).toEqual([]);
    }
  });

  it("sends no letter again when the messages are erased", async () => {
    await answered(TOM, TOM_DM, await say(TOM, TOM_DM));
    await told();
    expect(letters("member")).toHaveLength(1);
    await eraseDmHistory(conn.db, TOM);
    await told();
    for (const who of WHO) expect(letters(who)).toHaveLength(1);
  });

  it("gives each conversation under way a hut, whose it is only to who may read it", async () => {
    await answered(TOM, TOM_DM, newId(), "replied", {}, 9 * MIN);
    await answered(TOM, TOM_DM, newId(), "replied", {}, 2 * MIN);
    await answered(ZOE, ZOE_DM, newId(), "replied", { private: true }, 5 * MIN);
    // Over: silent for more than 15 minutes.
    await answered(PAUL, PAUL_DM, newId(), "replied", {}, 16 * MIN);
    const inside = async (who: Who) => (await huts(who)).map((h) => h.memberId);
    expect(await inside("owner")).toEqual([TOM, null]);
    expect(await inside("tom")).toEqual([TOM, null]);
    expect(await inside("zoe")).toEqual([null, ZOE]);
    expect(await inside("member")).toEqual([null, null]);
    const raw = JSON.stringify(await huts("member"));
    for (const hidden of [TOM, ZOE, TOM_DM, ZOE_DM, "tom", "zoe"]) expect(raw).not.toContain(hidden);
  });

  it("keeps three huts, for those that began first", async () => {
    for (const [who, dm, began] of [[TOM, TOM_DM, 12], [PAUL, PAUL_DM, 9], [NINA, NINA_DM, 7], [ZOE, ZOE_DM, 4]] as const) await answered(who, dm, newId(), "replied", {}, began * MIN);
    // Whoever spoke last doesn't take the hut of another.
    await answered(PAUL, PAUL_DM, newId());
    expect((await huts("owner")).map((h) => h.memberId)).toEqual([TOM, PAUL, NINA]);
  });

  describe("the code a conversation goes by", () => {
    it("isn't the same for who may read it and for the others, and is in the stream what it is on the hut", async () => {
      await answered(TOM, TOM_DM, newId());
      await answered(TOM, TOM_DM, newId());
      await told();
      const rooms = new Map<Who, string | undefined>();
      for (const who of WHO) {
        const [hut] = await huts(who);
        rooms.set(who, hut?.room);
        expect(new Set(letters(who).map((e) => e.room))).toEqual(new Set([hut?.room]));
      }
      expect(rooms.get("owner")).toBe(rooms.get("tom"));
      expect(rooms.get("member")).toBe(rooms.get("zoe"));
      expect(rooms.get("member")).not.toBe(rooms.get("owner"));
    });

    it("is another one for the next conversation", async () => {
      for (const who of ["member", "owner"] as const) {
        await answered(TOM, TOM_DM, newId());
        const [first] = await huts(who);
        await longAgo();
        await answered(TOM, TOM_DM, newId());
        const [next] = await huts(who);
        expect(first?.room).toMatch(/^d/);
        expect(next?.room).toMatch(/^d/);
        expect(next?.room).not.toBe(first?.room);
        await conn.db.delete(schema.decisions);
      }
    });

    it("says nothing to who knew it once its member has made their DMs private", async () => {
      await answered(PAUL, PAUL_DM, newId());
      const [open] = await huts("owner");
      expect(open?.memberId).toBe(PAUL);
      await setDmPrivate(conn.db, PAUL, true);
      const [closed] = await huts("owner");
      expect(closed?.memberId).toBeNull();
      expect(closed?.room).not.toBe(open?.room);
      // And what they say from then on is another conversation still.
      await answered(PAUL, PAUL_DM, newId(), "replied", { private: true });
      await told();
      const after = letters("owner").at(-1)?.room;
      expect(after).toMatch(/^d/);
      expect([open?.room, closed?.room]).not.toContain(after);
      await conn.db.update(schema.members).set({ dmPrivateAt: null }).where(eq(schema.members.id, PAUL));
    });

    it("is one of its own in the waiting room and the round, and changes there too", async () => {
      const wait = async (who: Who) => worldWaiting.parse(JSON.parse(await worldWaitingRoom(conn.db, { secret }).read(VIEWERS[who]))).conversations.map((c) => c.room);
      const at = new Date(Date.now() - MIN);
      const first = await say(TOM, TOM_DM, MIN);
      await conn.db.update(schema.messages).set({ createdAt: at }).where(eq(schema.messages.id, first));
      await answered(TOM, TOM_DM, first);
      await jobs([{ channelId: TOM_DM, fromAt: at.toISOString(), toAt: at.toISOString() }]);
      await told();
      const reading = (who: Who) => (got.get(who) ?? []).flatMap((e) => (e.kind === "pass" ? e.reading.map((x) => x.room) : [])).at(-1);
      const before = await wait("member");
      for (const who of WHO) {
        expect(await wait(who)).toEqual(before);
        // The pile the round reads is found.
        expect(reading(who)).toBe(before[0]);
        expect((await huts(who)).map((h) => h.room)).not.toContain(before[0]);
        // Nor does its first message give the letter away.
        if (who !== "tom") expect(await worldWaitingRoom(conn.db, { secret }).read(VIEWERS[who])).not.toContain(letters(who).at(-1)?.id);
      }
      await conn.db.delete(schema.messages);
      await say(TOM, TOM_DM);
      expect(await wait("member")).not.toEqual(before);
      await jobs();
    });
  });

  it("shows the messages that wait to their author alone, as « En attente » does, and never after a switch to private", async () => {
    const id = await say(TOM, TOM_DM, MIN);
    // Each a moment ago: what is written in the very millisecond of the reading isn't waiting yet.
    await say(SELF, TOM_DM, 3_000);
    // Kept from before she made them private.
    await say(ZOE, ZOE_DM, 2_000);
    // The bot wrote first: nobody can say whose it is.
    await say(SELF, PAUL_DM, 1_000);
    const room = worldWaitingRoom(conn.db, { secret });
    const read = async (who: Who) => worldWaiting.parse(JSON.parse(await room.read(VIEWERS[who]))).conversations.map((c) => [c.count, c.messages.length]);
    expect(await read("owner")).toEqual([[2, 0], [1, 0], [1, 0]]);
    expect(await read("tom")).toEqual([[2, 2], [1, 0], [1, 0]]);
    expect(await read("zoe")).toEqual([[2, 0], [1, 1], [1, 0]]);
    expect(await read("member")).toEqual([[2, 0], [1, 0], [1, 0]]);
    for (const who of ["member", "owner"] as const) {
      const raw = await room.read(VIEWERS[who]);
      for (const hidden of [SAID, id, TOM, ZOE, TOM_DM, ZOE_DM, "tom", "zoe"]) expect(raw).not.toContain(hidden);
    }
    // The reading is kept a few seconds: the switch counts at once.
    await setDmPrivate(conn.db, TOM, true);
    expect(await room.read(VIEWERS.owner)).not.toContain(SAID);
    await conn.db.update(schema.members).set({ dmPrivateAt: null }).where(eq(schema.members.id, TOM));
  });
});
