import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, notify, withAdvisoryLock } from "../client.ts";
import { relationshipEvents, relationships } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { aiCostSince, recordAiUsage } from "./ai-usage.ts";
import {
  applyAnalysis,
  currentFacts,
  deleteSummary,
  factsSince,
  participantProfiles,
  relationshipEventsSince,
  correctOwnFact,
  editOwnFact,
  forgetOwnFacts,
  recentCorrections,
  saveSummary,
  markSummaryChecked,
  summariesToCheck,
  summaryUnderCheck,
  type AnalysisWrite,
} from "./learning.ts";
import { addFeedback, addPreference, listPreferences, markFeedbackReviewed, pendingFeedback, preferencesFor, removePreference } from "./feedback.ts";
import { ensureMember, ensureServerProfile, getMember, memberDirectory, upsertMember } from "./members.ts";
import {
  contextBefore,
  existingMessageIds,
  insertMessages,
  markAnalysed,
  messagesSince,
  pendingMessages,
  pendingStats,
  purgeMessages,
  recentWithMember,
} from "./messages.ts";
import { forgetMember, profileOverview } from "./profiles.ts";
import { currentSelfState, lastReflectionAt, saveSelfState } from "./self-state.ts";

const url = process.env.TEST_DATABASE_URL;
const SELF = "900000000000000000";
const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 10, 0) + minutes * 60_000);
const message = (id: string, authorId: string, minute: number, channelId = "c1") => ({
  id,
  guildId: "g",
  channelId,
  authorId,
  content: `message ${id}`,
  replyToId: null,
  mentionedIds: [],
  createdAt: at(minute),
});

describe.skipIf(!url)("learning repositories", () => {
  let conn: ReturnType<typeof createDb>;
  let db: ReturnType<typeof createDb>["db"];
  let drop: () => Promise<void>;

  const write = (over: Partial<AnalysisWrite>): AnalysisWrite => ({ facts: [], retractions: [], relationships: [], analysedIds: [], at: at(0), ...over });
  const fact = (over: Partial<AnalysisWrite["facts"][number]> = {}): AnalysisWrite["facts"][number] => ({
    memberId: "1",
    category: "games",
    nature: "fact",
    confidence: 0.9,
    content: "Joue à Valorant.",
    sourceMessageIds: ["m1"],
    reportedBy: null,
    replacesRef: null,
    ...over,
  });
  const relation = (over: Partial<AnalysisWrite["relationships"][number]> = {}): AnalysisWrite["relationships"][number] => ({
    memberId: "1",
    affinityDelta: 5,
    trustDelta: -5,
    reason: "test",
    sourceMessageId: null,
    feeling: null,
    howTheyTreatMe: null,
    ...over,
  });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 3 });
    db = conn.db;
    for (const [id, name, isBot] of [[SELF, "ARCHIVE-9", true], ["1", "tom", false], ["2", "lea", false], ["3", "max", false], ["5", "ugo", false]] as const) {
      await upsertMember(db, { id, username: name, displayName: null, isBot, isKnownAiBot: false });
    }
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("inserts only new messages and finds pending ones", async () => {
    const inserted = await insertMessages(db, [message("m1", "1", 0), message("m2", "2", 1), message("m3", SELF, 2), message("m4", "1", 3, "c2")]);
    expect(inserted.sort()).toEqual(["m1", "m2", "m3", "m4"]);
    expect(await insertMessages(db, [message("m1", "1", 0), { ...message("m5", "2", 20), reactions: { "😂": 2 } }])).toEqual(["m5"]);
    expect(await existingMessageIds(db, ["m1", "nope"])).toEqual(new Set(["m1"]));

    const pending = await pendingMessages(db, SELF, at(10), 100);
    expect(pending.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(pending[2]).toMatchObject({ isSelf: true, channelId: "c1" });
    expect((await messagesSince(db, SELF, at(15), 10))[0]?.reactions).toEqual({ "😂": 2 });

    const stats = await pendingStats(db, SELF);
    expect(stats).toEqual({ oldestAt: at(0), maxPerMember: 2 });
  });

  it("returns analysed context before a conversation", async () => {
    await markAnalysed(db, ["m1", "m2"]);
    const context = await contextBefore(db, SELF, "c1", { since: at(-10), before: at(2) }, 5);
    expect(context.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(await contextBefore(db, SELF, "c1", { since: at(1), before: at(2) }, 5)).toHaveLength(1);
  });

  it("writes facts, corrections and retractions, then marks messages", async () => {
    expect(await applyAnalysis(db, write({ facts: [fact(), fact({ memberId: "2", content: "Ronfle.", nature: "reported", reportedBy: "1" })] }))).toEqual(
      expect.arrayContaining(["1", "2"]),
    );
    const [old] = await currentFacts(db, "1", 10);
    expect(old?.content).toBe("Joue à Valorant.");

    const touched = await applyAnalysis(db, write({ facts: [fact({ content: "Joue à CS2.", replacesRef: old?.ref ?? null })], analysedIds: ["m3"] }));
    expect(touched).toEqual(["1"]);
    expect((await currentFacts(db, "1", 10)).map((f) => f.content)).toEqual(["Joue à CS2."]);
    expect((await pendingMessages(db, SELF, at(10), 10)).map((m) => m.id)).toEqual(["m4"]);

    const [lea] = await currentFacts(db, "2", 10);
    expect(lea?.reportedByName).toBe("tom");
    expect(await applyAnalysis(db, write({ retractions: [{ ref: lea?.ref ?? "", memberId: "1", reason: "pas son dossier" }] }))).toEqual([]);
    expect(await applyAnalysis(db, write({ retractions: [{ ref: lea?.ref ?? "", memberId: "2", reason: "elle dément" }] }))).toEqual(["2"]);
    expect(await currentFacts(db, "2", 10)).toEqual([]);

    const learned = await factsSince(db, at(-60), 10);
    expect(learned.map((f) => [f.memberName, f.content])).toEqual([["tom", "Joue à CS2."]]);
  });

  it("caps relationship changes per day and keeps feelings", async () => {
    await applyAnalysis(db, write({ relationships: [relation({ affinityDelta: 9, feeling: "complice" })] }));
    await applyAnalysis(db, write({ relationships: [relation({ howTheyTreatMe: "gentil" })], at: at(60) }));
    await applyAnalysis(db, write({ relationships: [relation()], at: at(120) }));
    await applyAnalysis(db, write({ relationships: [relation()], at: at(180) }));
    await applyAnalysis(db, write({ relationships: [relation({ affinityDelta: 0, trustDelta: 0 })], at: at(200) }));

    const profiles = await participantProfiles(db, ["1", "3", "unknown"], 5);
    const tom = profiles.find((p) => p.id === "1");
    // Each change is at most a 0.5 step, and a day moves by 1 at most.
    expect(tom).toMatchObject({ affinity: 1, trust: 24, feeling: "complice", facts: [{ content: "Joue à CS2." }] });
    expect(profiles.find((p) => p.id === "3")).toMatchObject({ affinity: null, facts: [] });
    expect(profiles).toHaveLength(2);
    const [row] = await db.select().from(relationships);
    expect(row).toMatchObject({ howTheyTreatMe: "gentil", introducedAt: null });
    expect(await db.select().from(relationshipEvents)).toHaveLength(2);

    // A day later the budget is back.
    await applyAnalysis(db, write({ relationships: [relation()], at: at(24 * 60 + 1) }));
    expect((await participantProfiles(db, ["1"], 5))[0]?.affinity).toBe(1.5);
    expect((await relationshipEventsSince(db, at(0), 10))[0]).toMatchObject({ memberName: "tom", affinityDelta: 0.5 });
  });

  it("lets a member take facts off their own profile only, and remembers why", async () => {
    await applyAnalysis(db, write({ facts: [fact({ memberId: "1", content: "A inventé un faux opt-out." }), fact({ memberId: "2", content: "Fait des crêpes." })] }));
    await saveSummary(db, { memberId: "1", summary: "Invente des opt-out.", tagline: null, factCount: 1, model: "m" });
    const mine = (await currentFacts(db, "1", 50)).find((f) => f.content === "A inventé un faux opt-out.");
    const hers = (await currentFacts(db, "2", 50)).find((f) => f.content === "Fait des crêpes.");

    expect(await forgetOwnFacts(db, "1", [mine?.id ?? "", hers?.id ?? ""], "c'était un test", "discord")).toEqual(["A inventé un faux opt-out."]);
    expect((await currentFacts(db, "1", 50)).some((f) => f.id === mine?.id)).toBe(false);
    expect((await currentFacts(db, "2", 50)).some((f) => f.id === hers?.id)).toBe(true);

    expect((await recentCorrections(db, ["1"])).get("1")).toEqual([{ content: "A inventé un faux opt-out.", newContent: null, reason: "c'était un test" }]);
    expect((await participantProfiles(db, ["1"], 5))[0]?.removed).toHaveLength(1);
    expect(await summariesToCheck(db)).toEqual(["1"]);
    // What the model rereads: the summary and the removal, said once even if the fragment is gone too.
    expect(await summaryUnderCheck(db, "1")).toEqual({ summary: "Invente des opt-out.", tagline: null, changes: ["Retiré : « A inventé un faux opt-out. » (raison : c'était un test)"] });
    await saveSummary(db, { memberId: "1", summary: "Joue à CS2.", tagline: null, factCount: 1, model: "m" });
    expect(await summariesToCheck(db)).toEqual([]);
  });

  it("asks no more once the model reread a summary and kept it, until something else changes", async () => {
    await applyAnalysis(db, write({ facts: [fact({ memberId: "5", content: "Collectionne les cailloux." }), fact({ memberId: "5", content: "Joue au tarot." })] }));
    await saveSummary(db, { memberId: "5", summary: "Joue au tarot.", tagline: "Je le crains au tarot.", factCount: 2, model: "m" });
    const stone = "Collectionne les cailloux.";
    const tarot = "Joue au tarot.";
    const facts = await currentFacts(db, "5", 50);
    await forgetOwnFacts(db, "5", [facts.find((f) => f.content === stone)?.id ?? ""], "faux", "site");
    expect(await summariesToCheck(db)).toContain("5");
    await markSummaryChecked(db, "5");
    expect(await summariesToCheck(db)).not.toContain("5");
    expect((await summaryUnderCheck(db, "5"))?.changes).toEqual([]);
    await correctOwnFact(db, "5", facts.find((f) => f.content === tarot)?.id ?? "", "Joue à la belote.", "je joue à la belote", "discord");
    expect(await summariesToCheck(db)).toContain("5");
    expect((await summaryUnderCheck(db, "5"))?.changes).toEqual(["Corrigé : « Joue au tarot. » devient « Joue à la belote. » (raison : je joue à la belote)"]);
  });

  it("lets a member rewrite one of their facts, keeping the old one in the history", async () => {
    await applyAnalysis(db, write({ facts: [fact({ memberId: "3", category: "identity", content: "En licence d'info." })] }));
    const old = (await currentFacts(db, "3", 50)).find((f) => f.content === "En licence d'info.");
    expect(await correctOwnFact(db, "2", old?.id ?? "", "Volé.", "", "site")).toBeNull();
    expect(await correctOwnFact(db, "3", old?.id ?? "", "En master d'info.", "je suis en master", "site")).toMatchObject({ before: "En licence d'info.", after: "En master d'info." });
    const now = await currentFacts(db, "3", 50);
    expect(now.find((f) => f.content === "En master d'info.")).toMatchObject({ category: "identity", nature: "fact" });
    expect(now.some((f) => f.id === old?.id)).toBe(false);
    expect((await recentCorrections(db, ["3"])).get("3")?.[0]).toEqual({ content: "En licence d'info.", newContent: "En master d'info.", reason: "je suis en master" });
  });

  it("lets a member file one of their facts elsewhere or as a joke", async () => {
    await applyAnalysis(db, write({ facts: [fact({ memberId: "3", category: "identity", content: "Est le meilleur joueur du serveur." })] }));
    const old = (await currentFacts(db, "3", 50)).find((f) => f.content === "Est le meilleur joueur du serveur.");
    expect(await editOwnFact(db, "2", old?.id ?? "", { nature: "probable_joke" })).toBeNull();
    expect(await editOwnFact(db, "3", old?.id ?? "", { category: "games" })).toMatchObject({ drawer: "games", nature: "fact" });
    expect((await currentFacts(db, "3", 50)).find((f) => f.id === old?.id)).toMatchObject({ category: "games" });
    expect(await editOwnFact(db, "3", old?.id ?? "", { nature: "probable_joke" })).toMatchObject({ drawer: "games", nature: "probable_joke" });
    const now = (await currentFacts(db, "3", 50)).find((f) => f.content === "Est le meilleur joueur du serveur.");
    expect(now).toMatchObject({ category: "games", nature: "probable_joke" });
    expect(now?.id).not.toBe(old?.id);
    expect((await recentCorrections(db, ["3"])).get("3")?.[0]).toMatchObject({ reason: "rangé en blague probable" });
  });

  it("keeps feedback until a reflection weighs it, five a day per member", async () => {
    for (let i = 0; i < 5; i++) expect(await addFeedback(db, "3", `trop agressif ${String(i)}`, null)).toBe(true);
    expect(await addFeedback(db, "3", "encore", null)).toBe(false);
    const pending = await pendingFeedback(db);
    expect(pending.map((f) => f.authorName)).toEqual(["max", "max", "max", "max", "max"]);
    await markFeedbackReviewed(db, pending.map((f) => f.id));
    expect(await pendingFeedback(db)).toEqual([]);
  });

  it("keeps each member's preferences to themselves", async () => {
    expect(await addPreference(db, "3", "Vouvoie-moi.")).toBe(true);
    expect(await addPreference(db, "3", "vouvoie-moi.")).toBe(false);
    const [pref] = await listPreferences(db, "3");
    expect(await removePreference(db, "2", pref?.id ?? "")).toBe(false);
    expect((await preferencesFor(db, ["3", "2"])).get("3")).toEqual(["Vouvoie-moi."]);
    expect(await removePreference(db, "3", pref?.id ?? "")).toBe(true);
    expect(await preferencesFor(db, ["3"])).toEqual(new Map());
  });

  it("keeps a profile row for the server", async () => {
    await ensureServerProfile(db, "500", "Royaume");
    await ensureServerProfile(db, "500", "Le Royaume");
    expect(await getMember(db, "500")).toMatchObject({ username: "Le Royaume", isServer: true, isBot: false });
    expect((await participantProfiles(db, ["500"], 5))[0]).toMatchObject({ isServer: true, name: "Le Royaume" });
  });

  it("lists the members ARCHIVE-9 may talk about, with their names", async () => {
    await upsertMember(db, { id: "6", username: "music", displayName: null, isBot: true, isKnownAiBot: false });
    await upsertMember(db, { id: "7", username: "jp", displayName: "Jean Pascal", isBot: true, isKnownAiBot: true });
    const directory = await memberDirectory(db);
    const ids = directory.map((m) => m.id);
    expect(ids).toContain("7");
    expect(ids).not.toContain("6");
    expect(ids).not.toContain("500");
    expect(directory.find((m) => m.id === "7")).toMatchObject({ name: "Jean Pascal", names: ["Jean Pascal", "jp"] });
  });

  it("never writes about opted-out members", async () => {
    await ensureMember(db, { id: "4", username: "zoe", displayName: null, isBot: false, isKnownAiBot: false });
    await forgetMember(db, "4");
    const touched = await applyAnalysis(db, write({ facts: [fact({ memberId: "4" }), fact({ memberId: "3", reportedBy: "4" })], relationships: [relation({ memberId: "4" })] }));
    expect(touched).toEqual([]);
    expect(await participantProfiles(db, ["4"], 5)).toEqual([]);
    await ensureMember(db, { id: "4", username: "other", displayName: null, isBot: false, isKnownAiBot: false });
    expect((await getMember(db, "4"))?.username).toBe("zoe");
  });

  it("remembers what a member said elsewhere, with ARCHIVE-9's replies", async () => {
    const recent = new Date(Date.now() - 60_000);
    await insertMessages(db, [
      { ...message("s1", "3", 0, "dm-3"), guildId: null, createdAt: recent },
      { ...message("s2", SELF, 0, "dm-3"), guildId: null, replyToId: "s1", createdAt: new Date(recent.getTime() + 1_000) },
      { ...message("s3", "2", 0, "c9"), createdAt: recent },
      { ...message("s4", "3", 0, "c9"), createdAt: new Date(recent.getTime() + 2_000) },
    ]);
    const memory = await recentWithMember(db, SELF, "3", { since: new Date(Date.now() - 3_600_000), excludeIds: ["s4"], limit: 10 });
    expect(memory.map((m) => [m.id, m.guildId])).toEqual([["s1", null], ["s2", null]]);
    expect(await recentWithMember(db, SELF, "3", { since: new Date(), excludeIds: [], limit: 10 })).toEqual([]);

    await forgetMember(db, "3");
    expect(await existingMessageIds(db, ["s1", "s2", "s3", "s4"])).toEqual(new Set(["s3"]));
  });

  it("saves and deletes summaries", async () => {
    await saveSummary(db, { memberId: "1", summary: "Joueur.", tagline: "Il vise.", factCount: 1, model: "m" });
    await saveSummary(db, { memberId: "1", summary: "Joueur de CS2.", tagline: null, factCount: 1, model: "m" });
    expect(await profileOverview(db, "1")).toMatchObject({ summary: "Joueur de CS2.", tagline: null });
    await deleteSummary(db, "1");
    expect((await profileOverview(db, "1")).summary).toBeNull();
  });

  it("versions the self state", async () => {
    const initial = { mood: "neuf", opinions: [], runningJokes: [], notes: "" };
    await currentSelfState(db, initial);
    expect(await lastReflectionAt(db)).toBeNull();
    const saved = await saveSelfState(db, { ...initial, mood: "amusé" }, "reflection", null);
    expect(saved).toEqual({ version: 2, label: 1.5 });
    expect(await currentSelfState(db, initial)).toMatchObject({ mood: "amusé" });
    expect((await saveSelfState(db, initial, "midday", null)).label).toBe(2);
    expect(await lastReflectionAt(db)).toBeInstanceOf(Date);
  });

  it("sums AI costs, purges old messages, notifies and locks", async () => {
    const base = { runId: randomUUID(), provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, durationMs: 1, status: "ok" as const, error: null };
    await recordAiUsage(db, [{ ...base, task: "analysis", costUsd: 0.002 }, { ...base, task: "analysis", costUsd: null }, { ...base, task: "reply", costUsd: 1 }]);
    expect(await aiCostSince(db, ["analysis"], at(0))).toBeCloseTo(0.002);
    expect(await aiCostSince(db, ["reflection"], at(0))).toBe(0);

    // m1 is the source of a fragment: it stays.
    expect(await purgeMessages(db, at(2))).toBe(1);
    expect(await existingMessageIds(db, ["m1", "m3"])).toEqual(new Set(["m1", "m3"]));

    await notify(db, { type: "test" });

    const outer = await withAdvisoryLock(conn.client, 42, async () => {
      const inner = await withAdvisoryLock(conn.client, 42, () => Promise.resolve("inner"));
      return inner.acquired;
    });
    expect(outer).toEqual({ acquired: true, value: false });
    expect(await withAdvisoryLock(conn.client, 42, () => Promise.resolve(1))).toEqual({ acquired: true, value: 1 });
  });
});
