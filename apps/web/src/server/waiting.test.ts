import { createDb, saveMessage, schema, syncGuildMembers, writeBotState } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { waitingView } from "./waiting.ts";

const url = process.env.TEST_DATABASE_URL;
const [TOM, MAX] = ["100000000000000001", "100000000000000002"];
const [PUBLIC, STAFF, DM] = ["300000000000000001", "300000000000000002", "300000000000000003"];

describe.skipIf(!url)("the conversations of « En attente »", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    await syncGuildMembers(conn.db, [TOM, MAX].map((id, i) => ({ id, username: ["tom", "max"][i] ?? "", displayName: null, isBot: false, isKnownAiBot: false })));
    const say = (id: string, channelId: string, guildId: string | null) => saveMessage(conn.db, { id, guildId, channelId, authorId: TOM, content: "salut", replyToId: null, mentionedIds: [], createdAt: new Date() });
    await say("400000000000000001", PUBLIC, "g");
    await say("400000000000000002", STAFF, "g");
    await say("400000000000000003", DM, null);
    const at = new Date().toISOString();
    await writeBotState(conn.db, "jobs", { selfId: "999", nextTickAt: at, tickMs: 60_000, step: null, stepSince: null, analysisRetryAt: null, reflectionRetryAt: null, cooling: [] });
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  const read = (id: string, isAdmin = false) =>
    waitingView(conn.db, { viewer: { id, isAdmin }, open: new Set([PUBLIC]), channelNames: new Map([[PUBLIC, "général"], [STAFF, "staff"]]), reflectionHours: { midday: 13, evening: 22 }, timezone: "Europe/Paris", analysisCapUsd: 1 });

  it("gives no ID nor name of a conversation the viewer may not read", async () => {
    const view = await read(MAX);
    expect(view.conversations.map((c) => [c.where, c.hidden, c.count]).sort()).toEqual([["#général", false, 1], ["Message privé", true, 1], ["Salon privé", true, 1]]);
    const raw = JSON.stringify(view.conversations);
    for (const secret of [STAFF, DM, "400000000000000002", "400000000000000003", "staff"]) expect(raw).not.toContain(secret);
    // Still one key each, the same at the next reading.
    const ids = view.conversations.map((c) => c.id);
    expect(new Set(ids).size).toBe(3);
    expect((await read(MAX)).conversations.map((c) => c.id)).toEqual(ids);
  });

  it("names a private channel being caught up, or where it sits in voice, only to who may see it", async () => {
    const at = new Date().toISOString();
    const count = { asked: 1, total: 1, analysed: 0, facts: 0, costUsd: 0, capUsd: 1 };
    const publish = async (channelId: string, channel: string) => {
      await writeBotState(conn.db, "catchup", { channelId, channel, requesterId: MAX, via: "site", startedAt: at, phase: "archivage", finishedAt: null, ...count });
      await writeBotState(conn.db, "voice", { channelId, channel, speaking: false, waiting: [{ memberId: TOM, since: at }] });
    };
    await publish(STAFF, "staff");
    const { catchup, voice } = await read(MAX);
    expect(catchup).toMatchObject({ channel: null, total: 1 });
    expect(voice).toMatchObject({ channel: "Salon privé", waiting: [{ name: "quelqu'un", avatar: null, since: at }] });
    for (const secret of ["staff", STAFF, TOM]) expect(JSON.stringify({ catchup, voice })).not.toContain(secret);
    // An admin, and who is in there.
    expect(await read(MAX, true)).toMatchObject({ catchup: { channel: "staff" }, voice: { channel: "staff", waiting: [{ memberId: TOM, name: "tom" }] } });
    expect((await read(TOM)).voice).toMatchObject({ channel: "staff", waiting: [{ memberId: TOM }] });
    await publish(PUBLIC, "général");
    expect(await read(MAX)).toMatchObject({ catchup: { channel: "général" }, voice: { channel: "général", waiting: [{ memberId: TOM }] } });
    await conn.db.delete(schema.botState).where(inArray(schema.botState.key, ["catchup", "voice"]));
  });

  it("hides someone else's DM from an admin, and nothing from its author", async () => {
    const admin = await read(MAX, true);
    expect(admin.conversations.filter((c) => c.hidden).map((c) => c.where)).toEqual(["Message privé"]);
    expect(JSON.stringify(admin.conversations)).not.toContain(DM);
    expect((await read(TOM)).conversations.find((c) => c.where === "Message privé")).toMatchObject({ hidden: false, messages: [{ content: "salut" }] });
  });
});
