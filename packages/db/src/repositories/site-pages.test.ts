import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { members, profileFacts } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { addFeedback } from "./feedback.ts";
import { factCounts } from "./journal.ts";
import { eraseDmHistory } from "./fragments.ts";
import { applyAnalysis, correctOwnFact, type AnalysisWrite } from "./learning.ts";
import { ensureServerProfile, upsertMember } from "./members.ts";
import { saveMessage } from "./messages.ts";
import { saveSelfState } from "./self-state.ts";
import { setFieldHidden, setFieldValues, siteCard } from "./profile-fields.ts";
import { affinityHistory, dossier, dossierPast, dossierStats, listDossiers, memoryOverview, relationsOverview } from "./site-pages.ts";

const url = process.env.TEST_DATABASE_URL;
const DAY = 24 * 60 * 60_000;

describe("affinityHistory", () => {
  it("rebuilds past days from the current value", () => {
    const now = Date.UTC(2026, 10, 22, 12);
    const events = [{ affinityDelta: 3, createdAt: new Date(now - 1000) }, { affinityDelta: -1, createdAt: new Date(now - 2 * DAY - 1000) }];
    expect(affinityHistory(10, events, 4, now)).toEqual([8, 7, 7, 10]);
  });
});

describe.skipIf(!url)("site pages", () => {
  let conn: ReturnType<typeof createDb>;
  let db: ReturnType<typeof createDb>["db"];
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    await upsertMember(db, { id: "100000000000000001", username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    await upsertMember(db, { id: "100000000000000001", username: "tom", displayName: "Tomtom", isBot: false, isKnownAiBot: false });
    await upsertMember(db, { id: "100000000000000002", username: "music", displayName: null, isBot: true, isKnownAiBot: false });
    await saveMessage(db, { id: "m1", guildId: "g", channelId: "c", authorId: "100000000000000001", content: "je joue à CS2", replyToId: null, mentionedIds: [], createdAt: new Date() });
    const write: AnalysisWrite = {
      facts: [{ memberId: "100000000000000001", category: "games", nature: "fact", confidence: 0.9, content: "Joue à CS2.", sourceMessageIds: ["m1"], reportedBy: null, replacesRef: null }],
      retractions: [],
      relationships: [{ memberId: "100000000000000001", affinityDelta: 0.4, trustDelta: 0.1, reason: "sympa", sourceMessageId: "m1", feeling: "complice", howTheyTreatMe: null }],
      analysedIds: ["m1"],
      at: new Date(),
    };
    await applyAnalysis(db, write);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("counts a dossier's fragments for the evening tidy", async () => {
    expect((await factCounts(db, ["100000000000000001"])).get("100000000000000001")).toMatchObject({ facts: 1, changed: true });
  });

  it("doesn't say when someone erased their DMs, nor that one said again what was known", async () => {
    const ANA = "100000000000000009";
    await upsertMember(db, { id: ANA, username: "ana", displayName: "Ana", isBot: false, isKnownAiBot: false });
    await saveMessage(db, { id: "dm1", guildId: null, channelId: "dm-ana", authorId: ANA, content: "je déménage", replyToId: null, mentionedIds: [], createdAt: new Date() });
    const at = new Date(Date.now() - 5 * DAY);
    const fact = { memberId: ANA, category: "games", nature: "fact" as const, confidence: 0.9, createdAt: at, updatedAt: at };
    const [, open] = await db.insert(profileFacts).values([{ ...fact, content: "Déménage.", sourceMessageIds: ["dm1"] }, { ...fact, content: "Aime le thé.", sourceMessageIds: ["m1"] }]).returning({ id: profileFacts.id });
    const changedAt = async () => new Date((await listDossiers(db, "ana"))[0]?.changedAt ?? 0).getTime();
    expect(await changedAt()).toBe(at.getTime());
    await db.update(profileFacts).set({ updatedAt: new Date() }).where(eq(profileFacts.id, open?.id ?? ""));
    expect(await changedAt()).toBe(at.getTime());
    expect((await eraseDmHistory(db, ANA)).facts).toBe(1);
    expect(await changedAt()).toBe(at.getTime());
    // Any other removal is a change.
    await db.update(profileFacts).set({ deletedAt: new Date(), deletedBy: ANA }).where(eq(profileFacts.id, open?.id ?? ""));
    expect(await changedAt()).toBeGreaterThan(at.getTime());
    await db.delete(members).where(eq(members.id, ANA));
  });

  it("lists dossiers, findable by a former name, without utility bots", async () => {
    expect((await listDossiers(db)).map((d) => d.name)).toEqual(["Tomtom"]);
    expect((await listDossiers(db, "tom"))[0]).toMatchObject({ facts: 1, messages: 1 });
    expect(await listDossiers(db, "personne")).toEqual([]);
  });

  it("shows a dossier with its sources, aliases and relationship", async () => {
    const d = await dossier(db, "100000000000000001");
    expect(d).toMatchObject({ name: "Tomtom", aliases: ["tom", "Tom"], relationship: { affinity: 0.4, feeling: "complice" } });
    expect(d?.facts[0]).toMatchObject({ content: "Joue à CS2.", source: "https://discord.com/channels/g/c/m1", sources: 1, corrected: null });
    expect(d?.events).toMatchObject([{ reason: "sympa" }]);
    expect(d?.affinityHistory).toHaveLength(30);
    expect(await dossier(db, "100000000000000002")).toBeUndefined();
  });

  it("opens the server's own dossier, kept out of the people's list", async () => {
    await ensureServerProfile(db, "900000000000000001", "Le Royaume");
    expect((await listDossiers(db)).map((d) => d.name)).toEqual(["Tomtom"]);
    expect(await dossier(db, "900000000000000001")).toMatchObject({ name: "Le Royaume", isServer: true, relationship: null });
  });

  it("lists relations with this week's moves", async () => {
    const r = await relationsOverview(db);
    expect(r.people[0]).toMatchObject({ name: "Tomtom", affinity: 0.4, week: 0.4 });
    expect(r.moves[0]).toMatchObject({ reason: "sympa" });
  });

  it("shows the self state history and pending feedback", async () => {
    await saveSelfState(db, { mood: "calme", opinions: [], runningJokes: [], notes: "", resolutions: ["piquer moins"] }, "reflection", null);
    await addFeedback(db, "100000000000000001", "trop agressif", null);
    const m = await memoryOverview(db);
    expect(m.history[0]?.state.resolutions).toEqual(["piquer moins"]);
    expect(m.pending).toMatchObject([{ author: "Tomtom", content: "trop agressif" }]);
  });

  it("keeps what a correction replaced, under the same reference", async () => {
    const before = await dossier(db, "100000000000000001");
    const fact = before?.facts[0];
    await correctOwnFact(db, "100000000000000001", fact?.id ?? "", "Joue à CS2 et à Valorant.", "j'ai repris valo", "site");
    const after = await dossier(db, "100000000000000001");
    expect(after?.facts[0]).toMatchObject({ ref: fact?.ref, content: "Joue à CS2 et à Valorant.", corrected: { reason: "j'ai repris valo", before: "Joue à CS2." } });
  });

  it("keeps the older version for the dossier at a date", async () => {
    const past = await dossierPast(db, "100000000000000001");
    expect(past).toEqual([expect.objectContaining({ content: "Joue à CS2.", category: "games" })]);
    expect(past[0]?.endedAt.getTime()).toBeGreaterThan(past[0]?.createdAt.getTime() ?? Infinity);
  });

  it("draws the activity and the people around from the messages", async () => {
    const tom = "100000000000000001";
    await upsertMember(db, { id: "100000000000000003", username: "lea", displayName: "Léa", isBot: false, isKnownAiBot: false });
    await saveMessage(db, { id: "m2", guildId: "g", channelId: "c", authorId: "100000000000000003", content: "pareil", replyToId: "m1", mentionedIds: [tom], createdAt: new Date() });
    await saveMessage(db, { id: "m3", guildId: "g", channelId: "secret", authorId: tom, content: "chut", replyToId: null, mentionedIds: [], createdAt: new Date() });
    await saveMessage(db, { id: "m4", guildId: null, channelId: "dm", authorId: tom, content: "en privé", replyToId: null, mentionedIds: [], createdAt: new Date() });
    const stats = await dossierStats(db, tom, { timezone: "Europe/Paris", publicChannels: new Set(["c"]), channelNames: new Map([["c", "jeux"], ["secret", "admins"]]) });
    // Guild messages only: the DM stays out, the private channel has no name.
    expect(stats.heatTotal).toBe(2);
    expect(stats.channels).toEqual([{ name: "jeux", n: 1 }, { name: null, n: 1 }]);
    expect(stats.weeks.reduce((n, w) => n + w.n, 0)).toBe(2);
    expect(stats.lastChannel).toBeNull();
    // Léa replied and mentioned him: two exchanges.
    expect(stats.peers).toEqual([{ id: "100000000000000003", name: "Léa", avatar: null, n: 2 }]);
  });

  it("gives the card with its history, hidden values only to its person and admins", async () => {
    const tom = "100000000000000001";
    const ref = (await dossier(db, tom))?.facts[0]?.ref ?? "";
    await setFieldValues(db, [{ memberId: tom, key: "main_game", value: "CS2", refs: [ref] }], { run: "analysis", why: "x" });
    await setFieldValues(db, [{ memberId: tom, key: "main_game", value: "CS2 et Valorant", setBy: tom, reason: "j'ai repris valo" }], { run: "site", why: "j'ai repris valo" });
    const line = (await siteCard(db, tom, false)).find((l) => l.key === "main_game");
    expect(line?.values.map((v) => [v.value, v.by])).toEqual([["CS2", null], ["CS2 et Valorant", "Tomtom"]]);
    expect(line?.values[0]?.refs).toEqual([{ ref, now: ref }]);
    await setFieldHidden(db, tom, "main_game", true, tom, "");
    expect((await siteCard(db, tom, false)).find((l) => l.key === "main_game")).toMatchObject({ hidden: true, values: [] });
    expect((await siteCard(db, tom, true)).find((l) => l.key === "main_game")?.values).toHaveLength(2);
  });
});
