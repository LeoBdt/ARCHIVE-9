import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { aiExchanges, aiUsage, botEvents, decisions, profileFacts, relationships } from "../schema.ts";
import { eq } from "drizzle-orm";
import { createTestDatabase } from "../test-utils.ts";
import { exchangesFor, recordAiUsage, runForMessage } from "./ai-usage.ts";
import { budgetSpent, listEvents, noteBudgetReached } from "./events.ts";
import { addFollowUps, dueFollowUps, expireFollowUps, markFollowUpsAsked, memberFollowUps } from "./follow-ups.ts";
import { getMember, optedOutIds, upsertMember } from "./members.ts";
import { deleteMessages, lastMessageAt, liveliestChannel, pendingInChannel, recentMessages, saveMessage, setMessageReactions, updateMessageContent } from "./messages.ts";
import { readTesterDates, readTesters, readTrialLog, saveAllTrials, saveTester } from "./settings.ts";
import { forgetMember, optBackIn, profileOverview } from "./profiles.ts";
import { memberContexts, recordInteraction } from "./relationships.ts";
import { currentSelfState } from "./self-state.ts";
import { loadSettings, saveSetting, settingHistory } from "./settings.ts";

const url = process.env.TEST_DATABASE_URL;
const SELF = "900000000000000000";

describe.skipIf(!url)("repositories", () => {
  let conn: ReturnType<typeof createDb>;
  let db: ReturnType<typeof createDb>["db"];
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    for (const [id, name, isBot] of [[SELF, "ARCHIVE-9", true], ["1", "tom", false], ["2", "lea", false]] as const) {
      await upsertMember(db, { id, username: name, displayName: null, isBot, isKnownAiBot: false });
    }
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("seeds settings once and saves changes", async () => {
    const first = await loadSettings(db, { listenedChannelIds: ["c1"] });
    expect(first).toMatchObject({ paused: false, spontaneity: 1, listenedChannelIds: ["c1"] });
    await saveSetting(db, "paused", true, "1");
    const second = await loadSettings(db, { listenedChannelIds: ["other"] });
    expect(second).toMatchObject({ paused: true, listenedChannelIds: ["c1"] });
  });

  it("keeps every real change of a setting, and only those", async () => {
    await saveSetting(db, "spontaneity", 2, "1");
    await saveSetting(db, "spontaneity", 2, "1");
    await saveSetting(db, "statusAt", new Date().toISOString(), null);
    const history = await settingHistory(db);
    expect(history.filter((h) => h.key === "spontaneity")).toMatchObject([{ before: 1, after: 2, changedBy: "1" }]);
    expect(history.some((h) => h.key === "status_at")).toBe(false);
  });

  it("tracks nickname changes", async () => {
    await upsertMember(db, { id: "1", username: "tom", displayName: "Tomtom", isBot: false, isKnownAiBot: false });
    await upsertMember(db, { id: "1", username: "tom", displayName: "Tomtom", isBot: false, isKnownAiBot: false });
    const member = await getMember(db, "1");
    expect(member?.nameHistory.map((entry) => entry.name)).toEqual(["tom", "Tomtom"]);
  });

  it("keeps a bot recognised as an AI agent, under its new name", async () => {
    const bot = { id: "1574150367325855856", username: "cumslayer", isBot: true };
    await upsertMember(db, { ...bot, displayName: "cum slayer", isKnownAiBot: true });
    await upsertMember(db, { ...bot, displayName: "Nouveau nom", isKnownAiBot: false });
    expect(await getMember(db, bot.id)).toMatchObject({ isKnownAiBot: true, displayName: "Nouveau nom" });
  });

  it("keeps what a unit says out of the analysis, and finds where people talk", async () => {
    await upsertMember(db, { id: "u1", username: "lou", displayName: "Lou", isBot: false, isKnownAiBot: false });
    await upsertMember(db, { id: "u3", username: "ARCHIVE-3", displayName: null, isBot: true, isKnownAiBot: false });
    const at = (min: number) => new Date(Date.UTC(2025, 5, 1, 10, min));
    const base = { guildId: "g", replyToId: null, mentionedIds: [] };
    await saveMessage(db, { ...base, id: "t1", channelId: "team-a", authorId: "u1", content: "yo", createdAt: at(0) });
    await saveMessage(db, { ...base, id: "t2", channelId: "team-b", authorId: "u1", content: "yo", createdAt: at(1) });
    await saveMessage(db, { ...base, id: "t3", channelId: "team-a", authorId: "u3", content: "Ménage fait.", createdAt: at(2), analysedAt: at(2) });
    expect(await pendingInChannel(db, "team-a")).toBe(1);
    // A bot's message doesn't count as life.
    expect(await liveliestChannel(db, ["team-a", "team-b"])).toBe("team-b");
    expect(await liveliestChannel(db, ["nowhere"])).toBeNull();
    expect(await liveliestChannel(db, [])).toBeNull();
    await deleteMessages(db, ["t1", "t2", "t3"]);
  });

  it("stores, edits, reacts and deletes messages", async () => {
    const at = (min: number) => new Date(Date.UTC(2026, 0, 1, 10, min));
    await saveMessage(db, { id: "m1", guildId: "g", channelId: "c1", authorId: "1", content: "salut", replyToId: null, mentionedIds: [], createdAt: at(0) });
    await saveMessage(db, { id: "m1", guildId: "g", channelId: "c1", authorId: "1", content: "doublon", replyToId: null, mentionedIds: [], createdAt: at(0) });
    await saveMessage(db, { id: "m2", guildId: "g", channelId: "c1", authorId: SELF, content: "yo", replyToId: "m1", mentionedIds: [], createdAt: at(1) });
    await saveMessage(db, { id: "m3", guildId: "g", channelId: "c1", authorId: "2", content: "temp", replyToId: null, mentionedIds: [], createdAt: at(2) });
    await updateMessageContent(db, "m1", "salut à tous", at(5));
    await setMessageReactions(db, "m1", { "😂": 3 });
    await deleteMessages(db, ["m3"]);
    await deleteMessages(db, []);

    const recent = await recentMessages(db, "c1", SELF, 10);
    expect(recent.map((m) => [m.id, m.content, m.isSelf])).toEqual([
      ["m1", "salut à tous", false],
      ["m2", "yo", true],
    ]);
    expect(recent[0]?.authorName).toBe("Tomtom");
    expect(recent[1]).toMatchObject({ replyToAuthorName: "Tomtom", replyToIsSelf: false });
    expect(await lastMessageAt(db, "c1", SELF)).toEqual(at(1));
    expect(await lastMessageAt(db, "c2", SELF)).toBeNull();
  });

  it("records interactions and returns participant context", async () => {
    await recordInteraction(db, "2");
    await recordInteraction(db, "2");
    const contexts = await memberContexts(db, ["1", "2"]);
    expect(contexts.get("1")).toMatchObject({ introduced: false, affinity: null });
    expect(contexts.get("2")).toMatchObject({ introduced: true, affinity: 0, trust: 25 });
    expect((await memberContexts(db, [])).size).toBe(0);
  });

  it("creates the initial self state once", async () => {
    const initial = { mood: "neuf", opinions: [], runningJokes: [], notes: "" };
    expect(await currentSelfState(db, initial)).toEqual(initial);
    expect(await currentSelfState(db, { ...initial, mood: "autre" })).toEqual(initial);
  });

  it("finds the run behind a bot message", async () => {
    const runId = randomUUID();
    const base = { runId, provider: "groq", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 5, status: "ok" as const, error: null };
    await recordAiUsage(db, [{ ...base, task: "triage" }, { ...base, task: "reply", replyMessageIds: ["m2"] }]);
    await recordAiUsage(db, []);
    expect((await runForMessage(db, "m2")).map((row) => row.task)).toEqual(["triage", "reply"]);
    expect(await runForMessage(db, "nope")).toEqual([]);
  });

  it("keeps what the model received and gave back beside its call", async () => {
    const runId = randomUUID();
    const base = { runId, task: "reply" as const, provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 5, status: "ok" as const, error: null };
    const steps = [{ text: null, reasoning: "je réfléchis", toolCalls: [{ tool: "sendReply", input: { content: "salut" } }], toolResults: [{ tool: "sendReply", output: { sent: true } }] }];
    await recordAiUsage(db, [{ ...base, exchange: { request: { messages: [{ role: "user", content: "yo" }] }, steps, errorBody: null } }, { ...base, exchange: null }]);
    const calls = await db.select({ id: aiUsage.id }).from(aiUsage).where(eq(aiUsage.runId, runId));
    const exchanges = await exchangesFor(db, calls.map((c) => c.id));
    expect(exchanges).toHaveLength(1);
    expect(exchanges[0]).toMatchObject({ request: { messages: [{ role: "user", content: "yo" }] }, steps });
  });

  it("notes a spent budget once a day", async () => {
    await noteBudgetReached(db, "vision", 0.3, 0.25);
    await noteBudgetReached(db, "vision", 0.4, 0.25);
    expect(await budgetSpent(db, "web", 1)).toBe(false);
    expect((await listEvents(db, { kinds: ["budget"] })).map((e) => e.data)).toEqual([{ task: "vision", spent: 0.3, cap: 0.25 }]);
  });

  it("keeps three follow-ups per person, brings them up once due, privately only in DMs", async () => {
    const day = 86_400_000;
    const past = new Date(Date.now() - day);
    await addFollowUps(db, [
      { memberId: "2", about: "son permis", dueAt: past, sourceMessageId: null, private: false },
      { memberId: "2", about: "son permis", dueAt: past, sourceMessageId: null, private: false },
      { memberId: "2", about: "son concert", dueAt: new Date(Date.now() + day), sourceMessageId: null, private: false },
      { memberId: "2", about: "son rendez-vous", dueAt: past, sourceMessageId: null, private: true },
      { memberId: "2", about: "sa LAN", dueAt: past, sourceMessageId: null, private: false },
    ]);
    expect((await memberFollowUps(db, "2", true)).filter((f) => f.status === "open").map((f) => f.about).sort()).toEqual(["sa LAN", "son concert", "son rendez-vous"]);
    expect((await dueFollowUps(db, "2", false)).map((f) => f.about)).toEqual(["sa LAN"]);
    const inDm = await dueFollowUps(db, "2", true);
    expect(inDm.map((f) => f.about).sort()).toEqual(["sa LAN", "son rendez-vous"]);
    await markFollowUpsAsked(db, [inDm[0]?.id ?? ""], "r1");
    expect(await dueFollowUps(db, "2", true)).toHaveLength(1);
    expect(await expireFollowUps(db, new Date(Date.now() + 30 * day))).toBe(2);
  });

  it("journals a deleted message a fragment came from", async () => {
    await saveMessage(db, { id: "src1", guildId: "g", channelId: "c1", authorId: "2", content: "je joue à Valorant", replyToId: null, mentionedIds: [], createdAt: new Date() });
    await db.insert(profileFacts).values({ memberId: "2", category: "tastes", content: "Joue à Valorant.", confidence: 0.9, nature: "fact", sourceMessageIds: ["src1"] });
    await deleteMessages(db, ["src1"]);
    const [event] = await listEvents(db, { kinds: ["fragment_source_deleted"] });
    expect(event).toMatchObject({ memberId: "2", private: false, data: { messageId: "src1", fragments: [{ content: "Joue à Valorant." }] } });
    await db.delete(profileFacts);
  });

  it("forgets a member entirely", async () => {
    await db.insert(profileFacts).values([
      { memberId: "1", category: "tastes", content: "aime le café", confidence: 0.9, nature: "fact" },
      { memberId: "2", category: "anecdotes", content: "Tom dit que Léa ronfle", confidence: 0.5, nature: "reported", reportedBy: "1" },
    ]);
    await db.insert(relationships).values({ memberId: "1" }).onConflictDoNothing();
    await db.insert(decisions).values({ messageId: "d1", channelId: "c1", authorId: "1", outcome: "ignored", content: "un secret" });
    await db.insert(botEvents).values({ kind: "command", memberId: "1", summary: "Commande /mondossier", data: { name: "/mondossier" } });
    const call = { task: "analysis" as const, provider: "p", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 1, status: "ok" as const, error: null };
    await recordAiUsage(db, [
      { ...call, runId: randomUUID(), exchange: { request: { messages: ["[21:00] Tomtom: mon code de porte est 1234"] }, steps: [], errorBody: null } },
      { ...call, runId: randomUUID(), exchange: { request: { messages: ["[21:00] Léa: salut"] }, steps: [], errorBody: null } },
    ]);
    expect((await profileOverview(db, "1")).factCount).toBe(1);

    for (const id of ["1", "2"]) await saveTester(db, id, "play", "1");
    await saveAllTrials(db, "off", [], "1");
    await forgetMember(db, "1");
    expect(await readTesters(db)).toEqual({ "2": "play" });
    expect(await readTesterDates(db)).toEqual({ "2": { since: expect.any(String) as string, by: null } });
    expect(await readTrialLog(db)).toMatchObject([{ all: "off", by: null }, { member: "2", by: null }]);
    const overview = await profileOverview(db, "1");
    expect(overview).toMatchObject({ factCount: 0, messageCount: 0, summary: null, relationship: null });
    expect(overview.member?.optedOutAt).not.toBeNull();
    // The journal keeps no trace of them, only that someone used /oublie-moi.
    expect(await db.select().from(decisions)).toEqual([]);
    // What the models read about them goes; the rest of the raw exchanges stays.
    const left = JSON.stringify(await db.select().from(aiExchanges));
    expect(left).not.toContain("1234");
    expect(left).toContain("Léa: salut");
    const events = await listEvents(db);
    expect(events.find((e) => e.kind === "command")).toMatchObject({ memberId: null, data: {} });
    expect(events.find((e) => e.kind === "access")).toMatchObject({ memberId: null, summary: "Quelqu'un a utilisé /oublie-moi : son dossier est effacé." });
    expect((await profileOverview(db, "2")).factCount).toBe(0);
    expect(await optedOutIds(db, ["1", "2"])).toEqual(new Set(["1"]));
    expect(await optedOutIds(db, [])).toEqual(new Set());

    await optBackIn(db, "1");
    expect(await optedOutIds(db, ["1"])).toEqual(new Set());
  });
});
