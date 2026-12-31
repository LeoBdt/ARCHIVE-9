import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { gamePortraits, members } from "../schema.ts";

// Profile pictures shown to the model for a character of the game. The site writes the request, the bot answers it:
// only the bot has the models' key.

export type Portrait = typeof gamePortraits.$inferSelect;

const DAY_MS = 86_400_000;
const PENDING = ["waiting", "asking"];
const ANSWERED = ["ok", "redo"];
/** Over before a model had the picture: no answer either, but it doesn't count as one of the day's. */
const UNSENT = ["unsent", "cap"];
/** Nobody waits for these any more. */
const late = sql`case when ${gamePortraits.status} = 'waiting' then 'unsent' else 'down' end`;
const ago = (ms: number) => new Date(Date.now() - ms);

/** What was last said of that picture. Past `waitMs`, a request without an answer counts as unanswered. */
export async function portraitOf(db: Database, memberId: string, avatar: string, waitMs: number): Promise<Portrait | null> {
  const [last] = await db
    .select()
    .from(gamePortraits)
    .where(and(eq(gamePortraits.memberId, memberId), eq(gamePortraits.avatar, avatar)))
    .orderBy(desc(gamePortraits.askedAt))
    .limit(1);
  if (!last) return null;
  return PENDING.includes(last.status) && last.askedAt < ago(waitMs) ? { ...last, status: "down" } : last;
}

/**
 * Someone agreed to show the picture they have now. A picture already answered isn't shown twice.
 * "gone": it isn't theirs any more. "forgotten": they asked to be, the page was still open. "many": enough for today.
 */
export async function askPortrait(db: Database, ask: { memberId: string; avatar: string; code: unknown }, limits: { waitMs: number; perDay: number }): Promise<"asked" | "gone" | "forgotten" | "many"> {
  return db.transaction(async (tx) => {
    // An erasure under way is waited for, and then holds (forgetMember).
    const [theirs] = await tx
      .select({ avatar: members.avatar, optedOutAt: members.optedOutAt })
      .from(members)
      .where(eq(members.id, ask.memberId))
      .for("share");
    if (theirs?.optedOutAt) return "forgotten";
    if (theirs?.avatar !== ask.avatar) return "gone";
    const mine = eq(gamePortraits.memberId, ask.memberId);
    await tx.update(gamePortraits).set({ status: late }).where(and(mine, inArray(gamePortraits.status, PENDING), lt(gamePortraits.askedAt, ago(limits.waitMs))));
    const kept = await tx.select({ avatar: gamePortraits.avatar, status: gamePortraits.status, askedAt: gamePortraits.askedAt }).from(gamePortraits).where(mine);
    if (kept.some((p) => p.avatar === ask.avatar && ANSWERED.includes(p.status))) return "asked";
    if (kept.filter((p) => !UNSENT.includes(p.status) && p.askedAt > ago(DAY_MS)).length >= limits.perDay) return "many";
    // Clicked twice: one request.
    await tx.insert(gamePortraits).values(ask).onConflictDoNothing();
    return "asked";
  });
}

/** What the pictures cost over 24 h. */
export async function portraitsCost(db: Database): Promise<number> {
  const [row] = await db.select({ usd: sql<number>`coalesce(sum(${gamePortraits.costUsd}), 0)::float` }).from(gamePortraits).where(gt(gamePortraits.askedAt, ago(DAY_MS)));
  return row?.usd ?? 0;
}

/** The next one to answer, for one worker only. One that waited too long is never sent: nobody is there to read it. */
export async function takePortrait(db: Database, waitMs: number): Promise<Portrait | null> {
  await db.update(gamePortraits).set({ status: late }).where(and(inArray(gamePortraits.status, PENDING), lt(gamePortraits.askedAt, ago(waitMs))));
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select({ portrait: gamePortraits })
      .from(gamePortraits)
      .innerJoin(members, and(eq(members.id, gamePortraits.memberId), isNull(members.optedOutAt)))
      .where(eq(gamePortraits.status, "waiting"))
      .orderBy(gamePortraits.askedAt)
      .limit(1)
      .for("update", { of: gamePortraits, skipLocked: true });
    if (!next) return null;
    await tx.update(gamePortraits).set({ status: "asking" }).where(eq(gamePortraits.id, next.portrait.id));
    return next.portrait;
  });
}

/** Still there to be answered: erased meanwhile, or nobody waiting any more, nothing leaves. */
export async function portraitStands(db: Database, id: string, waitMs: number): Promise<boolean> {
  const [row] = await db
    .select({ id: gamePortraits.id })
    .from(gamePortraits)
    .innerJoin(members, and(eq(members.id, gamePortraits.memberId), isNull(members.optedOutAt)))
    .where(and(eq(gamePortraits.id, id), eq(gamePortraits.status, "asking"), gt(gamePortraits.askedAt, ago(waitMs))));
  return row !== undefined;
}

/** Nothing is written for someone erased meanwhile: their row is gone. */
export async function answerPortrait(db: Database, id: string, answer: Pick<Portrait, "status"> & Partial<Pick<Portrait, "look" | "subject" | "says" | "costUsd">>): Promise<void> {
  await db.update(gamePortraits).set(answer).where(eq(gamePortraits.id, id));
}

/** Past a day, only each member's last one is kept. */
export async function dropOldPortraits(db: Database): Promise<void> {
  await db.delete(gamePortraits).where(
    and(lt(gamePortraits.askedAt, ago(DAY_MS)), sql`exists (select from ${gamePortraits} later where later.member_id = ${gamePortraits}.member_id and later.asked_at > ${gamePortraits}.asked_at)`),
  );
}
