import { UNIT_NOTE_CHARS } from "@archive-9/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { members } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { forgetMember } from "./profiles.ts";
import { activeUnitNotes, addUnitTask, closeStaleMeetings, decideUnitNote, endUnitTask, listMeetings, openMeeting, openUnitTasks, resumeUnitTasks, saveMeeting, takeDueTask, unitMethod, writeUnitNote } from "./unit-life.ts";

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
    const meeting = await openMeeting(db, { channelId: "9", threadId: null, calledBy: null, days: [{ unit: 3, figures: [], signals: ["Le dossier de Louna est rangé.", "Rien d'autre."] }] });
    const at = new Date().toISOString();
    await saveMeeting(db, meeting.id, { turns: [{ unit: 3, text: "J'ai rangé Louna.", messageId: null, at }, { unit: 9, text: "Merci.", messageId: null, at }] });
    expect(await closeStaleMeetings(db)).toBe(1);
    await forgetMember(db, "1");
    expect((await activeUnitNotes(db, 4)).map((n) => n.content)).toEqual(["Le dimanche est calme."]);
    const [kept] = await listMeetings(db, 1);
    expect(kept).toMatchObject({ status: "stopped", turns: [{ text: "Merci." }], days: [{ signals: ["Rien d'autre."] }] });
    expect((await openUnitTasks(db)).every((t) => t.target.memberId !== "1")).toBe(true);
  });
});
