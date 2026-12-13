import { FOLLOW_UP_LIMITS } from "@archive-9/core";
import { and, asc, desc, eq, gt, inArray, lt, lte, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { followUps } from "../schema.ts";

const DAY_MS = 24 * 60 * 60_000;

export interface FollowUpInput {
  memberId: string;
  about: string;
  dueAt: Date;
  sourceMessageId: string | null;
  private: boolean;
}

/** Notes follow-ups; past the cap, the oldest open one of that person goes. */
export async function addFollowUps(db: Database, notes: FollowUpInput[]): Promise<number> {
  let added = 0;
  for (const note of notes) {
    await db.transaction(async (tx) => {
      const open = await tx
        .select({ id: followUps.id, about: followUps.about })
        .from(followUps)
        .where(and(eq(followUps.memberId, note.memberId), eq(followUps.status, "open")))
        .orderBy(asc(followUps.createdAt))
        .for("update");
      if (open.some((o) => o.about.toLowerCase() === note.about.toLowerCase())) return;
      const over = open.length - FOLLOW_UP_LIMITS.openPerMember + 1;
      if (over > 0) await tx.update(followUps).set({ status: "dismissed" }).where(inArray(followUps.id, open.slice(0, over).map((o) => o.id)));
      await tx.insert(followUps).values({ ...note, expiresAt: new Date(note.dueAt.getTime() + FOLLOW_UP_LIMITS.keptDays * DAY_MS) });
      added++;
    });
  }
  return added;
}

/** What to ask this person about now. A DM follow-up only comes up in DMs. */
export async function dueFollowUps(db: Database, memberId: string, inDm: boolean, now = new Date()) {
  return db
    .select({ id: followUps.id, about: followUps.about, dueAt: followUps.dueAt })
    .from(followUps)
    .where(
      and(
        eq(followUps.memberId, memberId),
        eq(followUps.status, "open"),
        lte(followUps.dueAt, now),
        gt(followUps.expiresAt, now),
        inDm ? undefined : eq(followUps.private, false),
      ),
    )
    .orderBy(asc(followUps.dueAt))
    .limit(FOLLOW_UP_LIMITS.openPerMember);
}

/** It brought them up in this reply. */
export async function markFollowUpsAsked(db: Database, ids: string[], replyId: string | null): Promise<void> {
  if (ids.length === 0) return;
  await db.update(followUps).set({ status: "asked", askedIn: replyId, askedAt: sql`now()` }).where(and(inArray(followUps.id, ids), eq(followUps.status, "open")));
}

export async function expireFollowUps(db: Database, now = new Date()): Promise<number> {
  const rows = await db.update(followUps).set({ status: "expired" }).where(and(eq(followUps.status, "open"), lt(followUps.expiresAt, now))).returning({ id: followUps.id });
  return rows.length;
}

/** A person's follow-ups, latest first, for their dossier. */
export async function memberFollowUps(db: Database, memberId: string, withPrivate: boolean) {
  return db
    .select()
    .from(followUps)
    .where(and(eq(followUps.memberId, memberId), withPrivate ? undefined : eq(followUps.private, false)))
    .orderBy(desc(followUps.createdAt))
    .limit(50);
}

/** The person or an admin drops one from the site. */
export async function dismissFollowUp(db: Database, id: string, memberId: string | null): Promise<boolean> {
  const rows = await db
    .update(followUps)
    .set({ status: "dismissed" })
    .where(and(eq(followUps.id, id), eq(followUps.status, "open"), memberId ? eq(followUps.memberId, memberId) : undefined))
    .returning({ id: followUps.id });
  return rows.length > 0;
}
