import { parseSearchQuery } from "@archive-9/core";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Database } from "../client.ts";
import { profileFacts } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { createCategory, listCategories } from "./categories.ts";
import { applyPlannedOperation, deleteFact, dossierFacts, factByRef, factOperationLog, mergeFacts, recordFactOperation, rewriteFact, sourceFates } from "./fragments.ts";
import { applyAnalysis, correctOwnFact, forgetOwnFacts, type AnalysisWrite } from "./learning.ts";
import { messagesFrom, saveMessage } from "./messages.ts";
import { upsertMember } from "./members.ts";
import { searchArchives } from "./search.ts";

const url = process.env.TEST_DATABASE_URL;
const TOM = "100000000000000001";
const LEA = "100000000000000002";

describe.skipIf(!url)("fragments", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let db: Database;
  const fact = (content: string, over: Partial<AnalysisWrite["facts"][number]> = {}): AnalysisWrite["facts"][number] => ({
    memberId: TOM,
    category: "other",
    nature: "fact",
    confidence: 0.8,
    content,
    sourceMessageIds: ["m1"],
    reportedBy: null,
    replacesRef: null,
    ...over,
  });
  const learn = (facts: AnalysisWrite["facts"]) => applyAnalysis(db, { facts, retractions: [], relationships: [], analysedIds: [], at: new Date() });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    await upsertMember(db, { id: TOM, username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    await upsertMember(db, { id: LEA, username: "lea", displayName: "Léa", isBot: false, isKnownAiBot: false });
    await saveMessage(db, { id: "m1", guildId: "g", channelId: "c", authorId: TOM, content: "je fais mes pâtes moi-même", replyToId: null, mentionedIds: [], createdAt: new Date() });
    await learn([fact("Fait ses pâtes lui-même."), fact("Joue à Valorant le soir.", { category: "games" }), fact("A une moto rouge."), fact("Répare sa moto le dimanche."), fact("Rêve d'une moto japonaise.")]);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("numbers fragments, merges a near duplicate into the one it repeats", async () => {
    await learn([fact("Fait ses pâtes lui-même !", { sourceMessageIds: ["m1"] })]);
    const facts = await dossierFacts(db, TOM);
    expect(facts.map((f) => f.number)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(facts.map((f) => f.ref)).size).toBe(5);
  });

  it("keeps the number and the reference through a correction and a rewrite", async () => {
    const [first] = await dossierFacts(db, TOM);
    const corrected = await correctOwnFact(db, TOM, first?.id ?? "", "Fait ses pâtes et sa pizza.", "plus précis", "site");
    const rewritten = await rewriteFact(db, corrected?.newId ?? "", "Fait ses pâtes et sa pizza maison.");
    const after = (await dossierFacts(db, TOM)).find((f) => f.id === rewritten);
    expect(after).toMatchObject({ number: 1, ref: first?.ref, content: "Fait ses pâtes et sa pizza maison." });
    const history = await factByRef(db, first?.ref ?? "");
    expect(history?.versions).toHaveLength(3);
    expect(history?.current).toBe(true);
  });

  it("merges and deletes; identifiers never move, a merged one says where it went", async () => {
    const facts = await dossierFacts(db, TOM);
    const [, valo, moto, repair] = facts;
    const op = { memberId: TOM, op: "merge" as const, status: "done" as const, reason: "même info", details: { merged: [{ id: repair?.id ?? "", ref: repair?.ref ?? "", content: "" }] }, run: "nightly" as const };
    const merged = await mergeFacts(db, moto?.id ?? "", [repair?.id ?? ""], "A une moto rouge qu'il répare le dimanche.", "archive-9", op);
    expect(merged).not.toBeNull();
    expect(await deleteFact(db, valo?.id ?? "", "archive-9", { memberId: TOM, op: "delete", status: "done", reason: "bruit", details: {}, run: "nightly" })).toBe(true);
    const left = await dossierFacts(db, TOM);
    expect(left.map((f) => f.ref)).toEqual([facts[0]?.ref, moto?.ref, facts[4]?.ref]);
    // The merge and its Journal line are one write; the absorbed one points to the kept one.
    const absorbed = await factByRef(db, repair?.ref ?? "");
    expect(absorbed).toMatchObject({ current: false, deletedBy: "archive-9", mergedInto: moto?.ref });
    const ops = await factOperationLog(db);
    expect(ops.filter((o) => o.memberId === TOM).map((o) => [o.op, o.factId, o.ref])).toEqual([
      ["delete", valo?.id, valo?.ref],
      ["merge", merged, moto?.ref],
    ]);
    // Searching an absorbed identifier finds where it went.
    const found = await searchArchives(db, parseSearchQuery(`#${repair?.ref ?? ""}`), { id: TOM, isAdmin: false }, { publicChannelIds: [] });
    expect(found.fragments.map((f) => f.ref)).toEqual([moto?.ref]);
    await learn([fact("Vit à Lyon.", { category: "identity" })]);
    expect((await dossierFacts(db, TOM)).at(-1)).toMatchObject({ number: 6 });
  });

  it("tells what became of the fragments drawn from a message: removed, merged or corrected", async () => {
    const from = (id: string) => ({ memberId: LEA, sourceMessageIds: [id] });
    await learn([fact("A cassé le .env du serveur.", from("s1")), fact("Aime le jazz.", from("s2")), fact("Écoute du jazz manouche.", from("s3")), fact("Vit à Brest.", from("s4")), fact("Fait du vélo.", from("s5"))]);
    const all = await dossierFacts(db, LEA);
    const by = (c: string) => all.find((f) => f.content === c);
    const [env, jazz, manouche, brest] = [by("A cassé le .env du serveur."), by("Aime le jazz."), by("Écoute du jazz manouche."), by("Vit à Brest.")];
    await forgetOwnFacts(db, LEA, [env?.id ?? ""], "c'est faux", "discord");
    await mergeFacts(db, jazz?.id ?? "", [manouche?.id ?? ""], "Aime le jazz, surtout manouche.", "archive-9");
    await correctOwnFact(db, LEA, brest?.id ?? "", "Vit à Rennes.", "j'ai déménagé", "site");

    const fates = await sourceFates(db, ["s1", "s2", "s3", "s4", "s5", "nothing"]);
    expect(fates.get("s1")).toEqual([expect.objectContaining({ ref: env?.ref, how: "removed", content: "A cassé le .env du serveur.", deletedBy: LEA, reason: "c'est faux" })]);
    // The kept one lives on: its own message has nothing to say, the absorbed one points to it.
    expect(fates.has("s2")).toBe(false);
    expect(fates.get("s3")).toEqual([expect.objectContaining({ ref: manouche?.ref, how: "merged", mergedInto: jazz?.ref, mergedContent: "Aime le jazz, surtout manouche." })]);
    expect(fates.get("s4")).toEqual([expect.objectContaining({ ref: brest?.ref, how: "corrected", content: "Vit à Brest.", newContent: "Vit à Rennes.", reason: "j'ai déménagé" })]);
    expect(fates.has("s5")).toBe(false);
    expect(fates.has("nothing")).toBe(false);
  });

  it("never draws again an identifier a fragment already had, even a dead one", async () => {
    const dead = await db.execute<{ ref: string }>(sql`select ref from profile_facts where deleted_at is not null limit 1`);
    const ref = dead[0]?.ref ?? "";
    const [row] = await db.insert(profileFacts).values({ ref, memberId: TOM, category: "other", nature: "fact", confidence: 0.5, content: "Nouveau." }).returning();
    expect(row?.ref).not.toBe(ref);
    // A new version keeps it, as before.
    expect(await rewriteFact(db, row?.id ?? "", "Nouveau, mieux dit.")).not.toBeNull();
    expect((await dossierFacts(db, TOM)).filter((f) => f.ref === row?.ref)).toHaveLength(1);
    await deleteFact(db, (await dossierFacts(db, TOM)).find((f) => f.ref === row?.ref)?.id ?? "", "archive-9");
  });

  it("applies a planned merge on the current versions, even after a rewrite", async () => {
    await learn([fact("Aime le rap français.", { category: "tastes" }), fact("Va voir des concerts le samedi.", { category: "tastes" })]);
    const facts = await dossierFacts(db, TOM);
    const [keep, other] = facts.slice(-2);
    const id = await recordFactOperation(db, { memberId: TOM, factId: keep?.id ?? null, op: "merge", status: "planned", reason: "même goût", details: { after: "Écoute surtout du rap français.", merged: [{ id: other?.id ?? "", ref: other?.ref ?? "", content: other?.content ?? "" }] }, run: "nightly" });
    await rewriteFact(db, keep?.id ?? "", "Aime beaucoup le rap français.");
    await rewriteFact(db, other?.id ?? "", "Écoute surtout du rap FR, en voiture.");
    expect(await applyPlannedOperation(db, id, "admin")).toBe("applied");
    const after = await dossierFacts(db, TOM);
    expect(after.find((f) => f.ref === keep?.ref)?.content).toBe("Écoute surtout du rap français.");
    expect(after.some((f) => f.ref === other?.ref)).toBe(false);
    expect(await factByRef(db, other?.ref ?? "")).toMatchObject({ mergedInto: keep?.ref });
  });

  it("takes a fragment back from the analysis by identifier, in the Journal, and follows a version made in the same batch", async () => {
    await learn([fact("Joue au padel.", { category: "games" })]);
    const padel = (await dossierFacts(db, TOM)).find((f) => f.content === "Joue au padel.");
    // Two updates of the same fragment in one batch: the second one replaces the first one's version.
    await learn([fact("Joue au padel le mardi.", { replacesRef: padel?.ref ?? null }), fact("Joue au padel le mardi et le jeudi.", { replacesRef: padel?.ref ?? null })]);
    const now = (await dossierFacts(db, TOM)).filter((f) => f.ref === padel?.ref);
    expect(now.map((f) => f.content)).toEqual(["Joue au padel le mardi et le jeudi."]);
    // A fragment named on the wrong person is left alone.
    await applyAnalysis(db, { facts: [], retractions: [{ ref: padel?.ref ?? "", memberId: LEA, reason: "x" }], relationships: [], analysedIds: [], at: new Date() });
    expect((await factByRef(db, padel?.ref ?? ""))?.current).toBe(true);
    await applyAnalysis(db, { facts: [], retractions: [{ ref: padel?.ref ?? "", memberId: TOM, reason: "il a arrêté" }], relationships: [], analysedIds: [], at: new Date() });
    expect(await factByRef(db, padel?.ref ?? "")).toMatchObject({ current: false, deletedBy: "analysis" });
    const [line] = await factOperationLog(db, { limit: 1 });
    expect(line).toMatchObject({ op: "delete", run: "analysis", reason: "il a arrêté", ref: padel?.ref, details: { before: "Joue au padel le mardi et le jeudi." } });
  });

  it("applies a planned deletion only while the fragment is still there", async () => {
    const [, , last] = await dossierFacts(db, TOM);
    const id = await recordFactOperation(db, { memberId: TOM, factId: last?.id ?? null, op: "delete", status: "planned", reason: "test", details: {}, run: "nightly" });
    expect(await applyPlannedOperation(db, id, "admin")).toBe("applied");
    const again = await recordFactOperation(db, { memberId: TOM, factId: last?.id ?? null, op: "delete", status: "planned", reason: "test", details: {}, run: "nightly" });
    expect(await applyPlannedOperation(db, again, "admin")).toBe("failed");
  });

  it("opens a personal drawer that only this dossier sees", async () => {
    await learn([fact("Collectionne les vinyles.", { memberId: LEA }), fact("Écoute du jazz.", { memberId: LEA }), fact("Va à des concerts.", { memberId: LEA })]);
    const ids = (await dossierFacts(db, LEA)).map((f) => f.id);
    const made = await createCategory(db, { label: "Musique", reason: "trois fragments", factIds: ids, memberId: LEA });
    expect(made.ok).toBe(true);
    expect((await listCategories(db, LEA)).some((c) => c.label === "Musique" && c.memberId === LEA)).toBe(true);
    expect((await listCategories(db, TOM)).some((c) => c.label === "Musique")).toBe(false);
    expect((await dossierFacts(db, LEA)).every((f) => f.category.startsWith("musique~"))).toBe(true);
  });

  it("finds fragments by words, close spelling, person and identifier", async () => {
    const viewer = { id: LEA, isAdmin: false };
    const options = { publicChannelIds: ["c"] };
    const byWord = await searchArchives(db, parseSearchQuery("pates"), viewer, options);
    expect(byWord.fragments[0]?.content).toContain("pâtes");
    expect(byWord.messages[0]?.id).toBe("m1");
    expect((await searchArchives(db, parseSearchQuery("vinyle"), viewer, options)).fragments[0]?.memberName).toBe("Léa");
    const [first] = await dossierFacts(db, TOM);
    expect((await searchArchives(db, parseSearchQuery(`#${first?.ref ?? ""}`), viewer, options)).fragments).toHaveLength(1);
    expect((await searchArchives(db, parseSearchQuery("@personne pizza"), viewer, options)).fragments).toEqual([]);
    expect((await searchArchives(db, parseSearchQuery("pates"), viewer, { publicChannelIds: [] })).messages).toEqual([]);
    // One channel only, even a private one its caller has checked.
    expect((await searchArchives(db, parseSearchQuery("pates"), viewer, { publicChannelIds: [], channelId: "c" })).messages.map((m) => m.id)).toEqual(["m1"]);
    expect((await searchArchives(db, parseSearchQuery("pates"), viewer, { publicChannelIds: ["c"], channelId: "autre" })).messages).toEqual([]);
    const hit = (await searchArchives(db, parseSearchQuery("pates"), viewer, { publicChannelIds: [], channelId: "c" })).messages[0];
    await saveMessage(db, { id: "m2", guildId: "g", channelId: "c", authorId: LEA, content: "moi aussi", replyToId: null, mentionedIds: [], createdAt: new Date(Date.now() + 1_000) });
    expect((await messagesFrom(db, "c", "self", new Date(hit?.createdAt ?? 0), 5)).map((m) => m.id)).toEqual(["m1", "m2"]);
  });
});
