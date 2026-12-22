import { UNIT_NOTE_CHARS } from "@archive-9/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { botEvents, members, profileFacts, unitNotes } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { recordEvent } from "./events.ts";
import { FORGOTTEN, forgetMember } from "./profiles.ts";
import { activeUnitNotes, addUnitTask, closeStaleMeetings, decideUnitNote, endedUnitTasks, endUnitTask, listMeetings, openMeeting, openUnitTasks, proposedUnitNotes, resumeUnitTasks, saveMeeting, takeDueTask, takenAway, unitMethod, writeUnitNote } from "./unit-life.ts";

const base = process.env.TEST_DATABASE_URL;

describe.skipIf(!base)("the units' tasks, notes and meetings", () => {
  let test: Awaited<ReturnType<typeof createTestDatabase>>;
  let conn: ReturnType<typeof createDb>;
  beforeAll(async () => {
    test = await createTestDatabase(base ?? "");
    conn = createDb(test.url);
    await conn.db.insert(members).values([{ id: "1", username: "louna", displayName: "Louna" }]);
  });
  afterAll(async () => {
    await conn.close();
    await test.drop();
  });

  it("runs members' orders before the plan, one taker per task, and waits again after a restart", async () => {
    const { db } = conn;
    const early = new Date(Date.now() - 60_000);
    await addUnitTask(db, { unit: 3, kind: "tidy_dossier", target: { memberId: "2" }, origin: "meeting", dueAt: early });
    const order = await addUnitTask(db, { unit: 3, kind: "tidy_dossier", target: { memberId: "1" }, origin: "order", askedBy: "1" });
    await addUnitTask(db, { unit: 5, kind: "web_search", target: { about: "la météo" }, origin: "meeting", dueAt: new Date(Date.now() + 3_600_000) });
    const now = new Date(Date.now() + 1_000);
    expect((await takeDueTask(db, now))?.id).toBe(order.id);
    expect(await resumeUnitTasks(db)).toBe(1);
    const taken = await Promise.all([takeDueTask(db, now), takeDueTask(db, now)]);
    expect(new Set(taken.map((t) => t?.id)).size).toBe(2);
    expect(await takeDueTask(db, now)).toBeNull();
    await endUnitTask(db, order.id, "done", "3 changements");
    expect((await openUnitTasks(db)).map((t) => t.status)).toEqual(["running", "waiting"]);
  });

  it("makes a method that reaches the memory wait for an admin, and keeps the old one meanwhile", async () => {
    const { db } = conn;
    const free = await writeUnitNote(db, { unit: 8, kind: "method", content: "Donne la cause avant le remède.", reason: "on me l'a demandé" });
    expect(free).toMatchObject({ ok: true, note: { status: "active" } });
    const first = await writeUnitNote(db, { unit: 3, kind: "method", content: "Garde les dates.", reason: "trop de dates perdues" });
    if (!first.ok) throw new Error(first.reason);
    expect(first.note.status).toBe("proposed");
    expect(await unitMethod(db, 3)).toBeNull();
    await decideUnitNote(db, first.note.id, "accept", "1");
    expect(await unitMethod(db, 3)).toBe("- Garde les dates.");
    const second = await writeUnitNote(db, { unit: 3, kind: "method", content: "Garde les dates et les lieux.", reason: "mieux", replaces: first.note.id });
    if (!second.ok) throw new Error(second.reason);
    expect(await unitMethod(db, 3)).toBe("- Garde les dates.");
    await decideUnitNote(db, second.note.id, "accept", "1");
    expect(await unitMethod(db, 3)).toBe("- Garde les dates et les lieux.");
    expect(await decideUnitNote(db, second.note.id, "accept", "1")).toBeNull();
  });

  const saved = async (input: Parameters<typeof writeUnitNote>[1]) => {
    const written = await writeUnitNote(conn.db, input);
    if (!written.ok) throw new Error(written.reason);
    return written.note;
  };
  const status = async (id: string) => (await conn.db.select({ status: unitNotes.status }).from(unitNotes).where(eq(unitNotes.id, id)))[0]?.status;

  it("keeps one proposal, then one method, for each one replaced", async () => {
    const { db } = conn;
    const rule = await saved({ unit: 2, kind: "method", content: "Garder les blagues.", reason: "r" });
    await decideUnitNote(db, rule.id, "accept", "1");
    const first = await saved({ unit: 2, kind: "method", content: "Garder les blagues drôles.", reason: "r", replaces: rule.id });
    const second = await saved({ unit: 2, kind: "method", content: "Garder les blagues répétées.", reason: "r", replaces: rule.id });
    expect((await proposedUnitNotes(db, 2)).map((n) => n.id)).toEqual([second.id]);
    expect(await status(first.id)).toBe("dropped");
    expect(await unitMethod(db, 2)).toBe("- Garder les blagues.");

    // Two that waited together from before: the last one accepted is the one in force, even once the first was replaced in turn.
    await db.update(unitNotes).set({ status: "proposed", endedAt: null }).where(eq(unitNotes.id, first.id));
    await decideUnitNote(db, first.id, "accept", "1");
    const third = await saved({ unit: 2, kind: "method", content: "Garder les blagues très drôles.", reason: "r", replaces: first.id });
    await decideUnitNote(db, third.id, "accept", "1");
    await decideUnitNote(db, second.id, "accept", "1");
    expect(await unitMethod(db, 2)).toBe("- Garder les blagues répétées.");
  });

  it("writes nothing of a memory taken away, and takes its earlier versions with it", async () => {
    const { db } = conn;
    const old = await saved({ unit: 6, kind: "memory", content: "Louna imprime tout.", reason: "r", memberId: "1" });
    const now = await saved({ unit: 6, kind: "memory", content: "Louna imprime trop.", reason: "r", memberId: "1", replaces: old.id });
    const gone = () => db.select({ id: unitNotes.id }).from(unitNotes).where(takenAway);
    expect(await gone()).toEqual([]);
    await decideUnitNote(db, now.id, "remove", "1");
    expect(new Set((await gone()).map((n) => n.id))).toEqual(new Set([old.id, now.id]));
    const rule = await saved({ unit: 6, kind: "method", content: "Aérer les pages.", reason: "r" });
    await decideUnitNote(db, rule.id, "remove", "9");
    expect(await gone()).toHaveLength(2);
    const events = (await db.select().from(botEvents).where(eq(botEvents.kind, "unit_note"))).map((e) => e.data);
    expect(events.find((d) => d.noteId === now.id)).toEqual({ unit: 6, noteId: now.id, status: "dropped" });
    expect(events.find((d) => d.noteId === rule.id && d.status === "dropped")).toMatchObject({ content: "Aérer les pages." });
  });

  it("refuses a note that is too long, already there, or that doesn't fit", async () => {
    const { db } = conn;
    const write = (content: string) => writeUnitNote(db, { unit: 5, kind: "method", content, reason: "essai" });
    expect(await write("x".repeat(UNIT_NOTE_CHARS + 1))).toMatchObject({ ok: false });
    for (const c of ["a", "b", "c"]) expect(await write(c.repeat(UNIT_NOTE_CHARS))).toMatchObject({ ok: true });
    expect(await write("A".repeat(UNIT_NOTE_CHARS))).toMatchObject({ ok: false, reason: "déjà noté" });
    expect(await write("une de plus")).toMatchObject({ ok: false });
  });

  it("forgets someone everywhere", async () => {
    const { db } = conn;
    await writeUnitNote(db, { unit: 4, kind: "memory", content: "Louna aime les portraits de profil.", reason: "elle l'a dit", memberId: "1" });
    await writeUnitNote(db, { unit: 4, kind: "memory", content: "Le dimanche est calme.", reason: "trois fois" });
    // A rule that only names or quotes them where it says why stays, without those words.
    await db.insert(profileFacts).values({ memberId: "1", category: "tastes", content: "aime le café très serré", confidence: 0.9, nature: "fact" });
    const figures = [{ label: "rapports", value: 2 }];
    const rule = await saved({ unit: 7, kind: "method", content: "Parler moins fort.", reason: "Corrigé : « aime le café  très serré ».", before: { unit: 7, figures, signals: ["Louna est arrivée.", "Rien d'autre."] } });
    await db.update(unitNotes).set({ decidedBy: "1" }).where(eq(unitNotes.id, rule.id));
    const plan = await addUnitTask(db, { unit: 8, kind: "health_check", target: {}, origin: "meeting", why: "Louna attend.", dueAt: new Date(Date.now() + 3_600_000) });
    const past = await addUnitTask(db, { unit: 8, kind: "health_check", target: {}, origin: "meeting", why: "Un doute." });
    await endUnitTask(db, past.id, "done", "Louna peut revenir.");
    const order = await addUnitTask(db, { unit: 3, kind: "tidy_dossier", target: { memberId: "1" }, origin: "order", askedBy: "2" });
    await recordEvent(db, { kind: "unit_order", summary: "Ordre : ranger un dossier", memberId: "2", data: { unit: 3, taskId: order.id, targetId: "1" } });
    await recordEvent(db, { kind: "unit_order", summary: "Ordre : ranger un dossier", memberId: "2", data: { unit: 3, targetId: "1" } });
    await recordEvent(db, { kind: "unit_order", summary: "Ordre : ranger un dossier", memberId: "2", data: { unit: 3, targetId: "2" } });
    const meeting = await openMeeting(db, { calledBy: "1", days: [{ unit: 3, figures: [], signals: ["Le dossier de Louna est rangé.", "Rien d'autre."] }] });
    const at = new Date().toISOString();
    await saveMeeting(db, meeting.id, { turns: [{ unit: 3, text: "J'ai rangé Louna.", at }, { unit: 9, text: "Merci.", at }] });
    expect(await closeStaleMeetings(db)).toBe(1);
    await forgetMember(db, "1");
    expect((await activeUnitNotes(db, 4)).map((n) => n.content)).toEqual(["Le dimanche est calme."]);
    const [kept] = await listMeetings(db, 1);
    expect(kept).toMatchObject({ calledBy: FORGOTTEN, status: "stopped", turns: [{ text: "Merci." }], days: [{ signals: ["Rien d'autre."] }] });
    expect((await openUnitTasks(db)).every((t) => t.target.memberId !== "1")).toBe(true);
    expect((await activeUnitNotes(db, 7))[0]).toMatchObject({ content: "Parler moins fort.", reason: null, decidedBy: FORGOTTEN, before: { figures, signals: ["Rien d'autre."] } });
    expect((await openUnitTasks(db)).find((t) => t.id === plan.id)).toMatchObject({ why: null });
    expect((await endedUnitTasks(db, new Date(0))).find((t) => t.id === past.id)).toMatchObject({ why: "Un doute.", result: null });
    const events = await db.select().from(botEvents);
    expect(events.filter((e) => e.kind === "unit_order").map((e) => e.data)).toEqual([{ unit: 3, targetId: "2" }]);
    expect(events.filter((e) => e.kind === "unit_note").map((e) => e.data).find((d) => d.noteId === rule.id)).toMatchObject({ content: "Parler moins fort.", reason: null });
    const rest = JSON.stringify([await db.select().from(unitNotes), await openUnitTasks(db), await endedUnitTasks(db, new Date(0)), kept, events.map((e) => e.data)]);
    expect(rest).not.toMatch(/louna|café/i);
  });
});
