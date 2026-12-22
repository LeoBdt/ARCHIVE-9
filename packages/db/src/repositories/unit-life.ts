import { METHOD_SCOPE, UNIT_NOTE_CHARS, UNIT_NOTE_ROOM, type MeetingPlanItem, type MeetingTurn, type UnitDay, type UnitId, type UnitNoteKind } from "@archive-9/core";
import { and, asc, desc, eq, inArray, lte, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { unitMeetings, unitNotes, unitTasks } from "../schema.ts";
import { recordEvent } from "./events.ts";

export type UnitTask = typeof unitTasks.$inferSelect;
export type UnitTaskInput = Omit<typeof unitTasks.$inferInsert, "id" | "createdAt" | "status" | "startedAt" | "endedAt" | "result">;
export type UnitNote = typeof unitNotes.$inferSelect;
export type UnitMeeting = typeof unitMeetings.$inferSelect;

export async function addUnitTask(db: Database, input: UnitTaskInput): Promise<UnitTask> {
  const [row] = await db.insert(unitTasks).values(input).returning();
  if (!row) throw new Error("unit task not saved");
  return row;
}

/** The task to run now, marked as running: members' orders before the plan, then the oldest. Null when none is due. */
export async function takeDueTask(db: Database, now = new Date()): Promise<UnitTask | null> {
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select({ id: unitTasks.id })
      .from(unitTasks)
      .where(and(eq(unitTasks.status, "waiting"), lte(unitTasks.dueAt, now)))
      .orderBy(sql`${unitTasks.origin} = 'order' desc`, asc(unitTasks.dueAt), asc(unitTasks.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [row] = await tx.update(unitTasks).set({ status: "running", startedAt: now }).where(eq(unitTasks.id, next.id)).returning();
    return row ?? null;
  });
}

export async function endUnitTask(db: Database, id: string, status: "done" | "failed" | "cancelled", result: string): Promise<void> {
  await db.update(unitTasks).set({ status, result, endedAt: sql`now()` }).where(eq(unitTasks.id, id));
}

/** What a restart cut short waits again. */
export async function resumeUnitTasks(db: Database): Promise<number> {
  const rows = await db.update(unitTasks).set({ status: "waiting", startedAt: null }).where(eq(unitTasks.status, "running")).returning({ id: unitTasks.id });
  return rows.length;
}

/** Tasks not finished yet, in the order they will run. */
export async function openUnitTasks(db: Database): Promise<UnitTask[]> {
  return db
    .select()
    .from(unitTasks)
    .where(inArray(unitTasks.status, ["waiting", "running"]))
    .orderBy(sql`${unitTasks.status} = 'running' desc`, sql`${unitTasks.origin} = 'order' desc`, asc(unitTasks.dueAt), asc(unitTasks.createdAt));
}

/** Finished tasks since a date, latest first. */
export async function endedUnitTasks(db: Database, since: Date): Promise<UnitTask[]> {
  return db
    .select()
    .from(unitTasks)
    .where(and(inArray(unitTasks.status, ["done", "failed", "cancelled"]), sql`${unitTasks.endedAt} >= ${since.toISOString()}`))
    .orderBy(desc(unitTasks.endedAt));
}

/** A unit's notes in force, oldest first; every unit's without one. */
export async function activeUnitNotes(db: Database, unit?: UnitId, kind?: UnitNoteKind): Promise<UnitNote[]> {
  return db
    .select()
    .from(unitNotes)
    .where(and(eq(unitNotes.status, "active"), unit ? eq(unitNotes.unit, unit) : undefined, kind ? eq(unitNotes.kind, kind) : undefined))
    .orderBy(asc(unitNotes.createdAt));
}

/** The methods waiting for an admin, oldest first; every unit's without one. */
export async function proposedUnitNotes(db: Database, unit?: UnitId): Promise<UnitNote[]> {
  return db
    .select()
    .from(unitNotes)
    .where(and(eq(unitNotes.status, "proposed"), unit ? eq(unitNotes.unit, unit) : undefined))
    .orderBy(asc(unitNotes.createdAt));
}

/**
 * True for a note a person took away, not the unit: a memory or a trait, or anything by whoever it
 * is about. Shown nowhere again. Taking away is what sets both dates at once.
 */
export const takenAway = sql<boolean>`coalesce(${unitNotes.status} = 'dropped' and ${unitNotes.decidedAt} = ${unitNotes.endedAt} and (${unitNotes.kind} <> 'method' or ${unitNotes.decidedBy} = ${unitNotes.memberId}), false)`;

/** One writer at a time per unit. */
const lockNotes = (tx: Pick<Database, "execute">, unit: UnitId) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('unit_notes'), ${unit})`);

/** Its method as a paragraph for its job's prompt; null when it has none. */
export async function unitMethod(db: Database, unit: UnitId): Promise<string | null> {
  const notes = await activeUnitNotes(db, unit, "method");
  return notes.length ? notes.map((n) => `- ${n.content}`).join("\n") : null;
}

export interface UnitNoteInput {
  unit: Exclude<UnitId, 9>;
  kind: UnitNoteKind;
  content: string;
  reason: string;
  memberId?: string | null;
  replaces?: string | null;
  meetingId?: string | null;
  before?: UnitDay | null;
}

/**
 * Saves a note. A method that reaches further than the unit's own words waits for an admin; the one
 * it replaces stays in force until then, and an earlier proposal to replace the same one goes. Refused, with why, when it is too long or doesn't fit.
 */
export async function writeUnitNote(db: Database, input: UnitNoteInput): Promise<{ ok: true; note: UnitNote } | { ok: false; reason: string }> {
  const content = input.content.trim();
  if (!content) return { ok: false, reason: "note vide" };
  if (content.length > UNIT_NOTE_CHARS) return { ok: false, reason: `note trop longue : ${String(UNIT_NOTE_CHARS)} caractères au plus` };
  const waits = input.kind === "method" && METHOD_SCOPE[input.unit].admin;
  return db.transaction(async (tx) => {
    // The room left is counted below.
    await lockNotes(tx, input.unit);
    const same = await tx.select().from(unitNotes).where(and(eq(unitNotes.unit, input.unit), eq(unitNotes.kind, input.kind), inArray(unitNotes.status, ["active", "proposed"])));
    if (same.some((n) => n.content.toLowerCase() === content.toLowerCase())) return { ok: false, reason: "déjà noté" };
    const old = input.replaces ? same.find((n) => n.id === input.replaces && n.status === "active") : undefined;
    if (input.replaces && !old) return { ok: false, reason: "la note à remplacer n'existe plus" };
    const outdated = old && waits ? same.filter((n) => n.status === "proposed" && n.replaces === old.id).map((n) => n.id) : [];
    const room = UNIT_NOTE_ROOM[input.kind];
    const used = same.filter((n) => n.id !== old?.id && !outdated.includes(n.id)).reduce((sum, n) => sum + n.content.length, 0);
    if (used + content.length > room) return { ok: false, reason: `plus de place (${String(used)} caractères sur ${String(room)}) : remplace ou retire une note` };
    const gone = old && !waits ? [old.id] : outdated;
    if (gone.length) await tx.update(unitNotes).set({ status: "dropped", endedAt: sql`now()` }).where(inArray(unitNotes.id, gone));
    const [note] = await tx
      .insert(unitNotes)
      .values({
        unit: input.unit,
        kind: input.kind,
        content,
        reason: input.reason,
        memberId: input.memberId ?? null,
        replaces: old?.id ?? null,
        meetingId: input.meetingId ?? null,
        before: input.before ?? null,
        status: waits ? "proposed" : "active",
      })
      .returning();
    if (!note) throw new Error("unit note not saved");
    if (input.kind === "method") {
      await recordEvent(tx, { kind: "unit_note", summary: waits ? "Méthode proposée, attend un admin" : "Méthode changée", data: { unit: input.unit, noteId: note.id, content, reason: input.reason, before: old?.content ?? null, status: note.status } });
    }
    return { ok: true, note };
  });
}

/** The unit drops one of its own notes. */
export async function dropUnitNote(db: Database, unit: UnitId, id: string): Promise<boolean> {
  const rows = await db
    .update(unitNotes)
    .set({ status: "dropped", endedAt: sql`now()` })
    .where(and(eq(unitNotes.id, id), eq(unitNotes.unit, unit), eq(unitNotes.status, "active")))
    .returning({ id: unitNotes.id });
  return rows.length > 0;
}

/** An admin accepts or refuses a proposed method, or takes any note in force away, as may whoever it is about. Null when it is already settled. */
export async function decideUnitNote(db: Database, id: string, verdict: "accept" | "refuse" | "remove", adminId: string): Promise<UnitNote | null> {
  return db.transaction(async (tx) => {
    const [found] = await tx.select({ unit: unitNotes.unit }).from(unitNotes).where(eq(unitNotes.id, id));
    if (!found) return null;
    await lockNotes(tx, found.unit);
    const [note] = await tx.select().from(unitNotes).where(eq(unitNotes.id, id)).for("update");
    if (note?.status !== (verdict === "remove" ? "active" : "proposed")) return null;
    if (note.replaces) {
      const others = (await tx.select().from(unitNotes).where(and(eq(unitNotes.unit, note.unit), eq(unitNotes.kind, note.kind)))).filter((n) => n.id !== id);
      if (verdict === "accept") {
        // The one it replaces, and whatever took that one's place since.
        const line = new Set([note.replaces]);
        for (let size = 0; size < line.size; ) {
          size = line.size;
          for (const n of others) if (n.replaces && line.has(n.replaces)) line.add(n.id);
        }
        await tx.update(unitNotes).set({ status: "dropped", endedAt: sql`now()` }).where(and(inArray(unitNotes.id, [...line]), eq(unitNotes.status, "active")));
      } else if (verdict === "remove" && note.memberId && (note.kind !== "method" || note.memberId === adminId)) {
        // What it said of them before goes too, not only its last version.
        const versions: string[] = [];
        for (let from: string | null = note.replaces; from; ) {
          const old = others.find((n) => n.id === from);
          if (old?.memberId === note.memberId) versions.push(old.id);
          from = old?.replaces ?? null;
        }
        if (versions.length) await tx.update(unitNotes).set({ decidedAt: sql`now()`, decidedBy: adminId, endedAt: sql`now()` }).where(and(inArray(unitNotes.id, versions), eq(unitNotes.status, "dropped")));
      }
    }
    const status = verdict === "accept" ? "active" : verdict === "refuse" ? "refused" : "dropped";
    const [row] = await tx
      .update(unitNotes)
      .set({ status, decidedAt: sql`now()`, decidedBy: adminId, ...(verdict === "accept" ? {} : { endedAt: sql`now()` }) })
      .where(eq(unitNotes.id, id))
      .returning();
    const what = note.kind === "method" ? "Méthode" : note.kind === "self" ? "Trait" : "Souvenir";
    const done = verdict === "accept" ? "acceptée" : verdict === "refuse" ? "refusée" : note.kind === "method" ? "retirée" : "retiré";
    const own = verdict === "remove" && note.memberId === adminId;
    // What someone took away isn't written again in the journal.
    const told = own || note.kind !== "method" ? {} : { content: note.content };
    await recordEvent(tx, { kind: "unit_note", summary: `${what} ${done} par ${own ? "la personne concernée" : "un admin"}`, memberId: adminId, data: { unit: note.unit, noteId: id, ...told, status } });
    return row ?? null;
  });
}

export async function openMeeting(db: Database, input: { calledBy: string | null; days: UnitDay[] }): Promise<UnitMeeting> {
  const [row] = await db.insert(unitMeetings).values(input).returning();
  if (!row) throw new Error("meeting not saved");
  return row;
}

/** Saved after each turn, so the site follows it live. */
export async function saveMeeting(db: Database, id: string, change: { turns?: MeetingTurn[]; plan?: MeetingPlanItem[]; status?: "running" | "done" | "stopped" }): Promise<void> {
  await db.update(unitMeetings).set({ ...change, ...(change.status && change.status !== "running" ? { endedAt: sql`now()` } : {}) }).where(eq(unitMeetings.id, id));
}

/** Meetings a restart cut short: closed as they are. */
export async function closeStaleMeetings(db: Database): Promise<number> {
  const rows = await db.update(unitMeetings).set({ status: "stopped", endedAt: sql`now()` }).where(eq(unitMeetings.status, "running")).returning({ id: unitMeetings.id });
  return rows.length;
}

/** Latest first. */
export async function listMeetings(db: Database, limit: number, before?: Date): Promise<UnitMeeting[]> {
  return db
    .select()
    .from(unitMeetings)
    .where(before ? sql`${unitMeetings.startedAt} < ${before.toISOString()}` : undefined)
    .orderBy(desc(unitMeetings.startedAt))
    .limit(limit);
}
