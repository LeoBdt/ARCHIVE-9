import { desc, eq, gte, isNull, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { aiUsage, decisions, factOperations, members, messages, selfStateVersions, siteAdmins } from "../schema.ts";
import { errorJournal } from "./site-pages.ts";

/** Its own health since `since`: calls by task, errors grouped, last runs, what waits. */
export async function healthReport(db: Database, since: Date) {
  const [byTask, lastOk, [reflection], [tidy], [pending], outcomes, errors] = await Promise.all([
    db
      .select({
        task: aiUsage.task,
        calls: sql<number>`count(*)::int`,
        errors: sql<number>`count(*) filter (where ${aiUsage.status} <> 'ok')::int`,
        fallbacks: sql<number>`count(*) filter (where ${aiUsage.status} = 'ok' and ${aiUsage.fallbackReason} is not null)::int`,
        costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float`,
        medianMs: sql<number | null>`(percentile_cont(0.5) within group (order by ${aiUsage.durationMs}) filter (where ${aiUsage.status} = 'ok'))::int`,
      })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, since))
      .groupBy(aiUsage.task),
    db
      .select({ task: aiUsage.task, at: sql<Date>`max(${aiUsage.createdAt})` })
      .from(aiUsage)
      .where(eq(aiUsage.status, "ok"))
      .groupBy(aiUsage.task),
    db.select({ at: selfStateVersions.createdAt, source: selfStateVersions.source }).from(selfStateVersions).orderBy(desc(selfStateVersions.version)).limit(1),
    db.select({ at: sql<Date | null>`max(${factOperations.createdAt})` }).from(factOperations).where(eq(factOperations.run, "nightly")),
    db.select({ count: sql<number>`count(*)::int` }).from(messages).where(isNull(messages.analysedAt)),
    db
      .select({ outcome: decisions.outcome, count: sql<number>`count(*)::int` })
      .from(decisions)
      .where(gte(decisions.createdAt, since))
      .groupBy(decisions.outcome),
    errorJournal(db),
  ]);
  return {
    byTask,
    lastOk: Object.fromEntries(lastOk.map((r) => [r.task, new Date(r.at)])),
    lastReflection: reflection ?? null,
    lastTidy: tidy?.at ? new Date(tidy.at) : null,
    pendingMessages: pending?.count ?? 0,
    decisions: Object.fromEntries(outcomes.map((o) => [o.outcome, o.count])),
    errors: errors
      .filter((g) => g.to >= since)
      .slice(0, 10)
      .map((g) => ({ task: g.task, model: g.model, error: g.error, count: g.attempts.length, from: g.from, to: g.to, recovered: g.next !== null })),
  };
}

export type HealthReport = Awaited<ReturnType<typeof healthReport>>;

/** What it decided for a message, and every AI call of that run, latest decision first. */
export async function decisionTrail(db: Database, messageId: string) {
  const [decision] = await db
    .select({
      runId: decisions.runId,
      channelId: decisions.channelId,
      channelName: decisions.channelName,
      guildId: decisions.guildId,
      authorId: decisions.authorId,
      authorName: sql<string | null>`coalesce(${members.displayName}, ${members.username})`,
      outcome: decisions.outcome,
      reason: decisions.reason,
      addressed: decisions.addressed,
      interest: decisions.interest,
      details: decisions.details,
      createdAt: decisions.createdAt,
    })
    .from(decisions)
    .leftJoin(members, eq(members.id, decisions.authorId))
    .where(eq(decisions.messageId, messageId))
    .orderBy(desc(decisions.createdAt))
    .limit(1);
  if (!decision) return null;
  const calls = decision.runId
    ? await db
        .select({ task: aiUsage.task, model: aiUsage.model, status: aiUsage.status, error: aiUsage.error, fallbackReason: aiUsage.fallbackReason, durationMs: aiUsage.durationMs, createdAt: aiUsage.createdAt })
        .from(aiUsage)
        .where(eq(aiUsage.runId, decision.runId))
        .orderBy(aiUsage.createdAt)
    : [];
  return { ...decision, calls };
}

/** Site admins: the owner, and whoever the owner granted it to on the site. */
export async function isSiteAdmin(db: Database, memberId: string, ownerId: string | null): Promise<boolean> {
  if (ownerId && memberId === ownerId) return true;
  const [row] = await db.select({ id: siteAdmins.memberId }).from(siteAdmins).where(eq(siteAdmins.memberId, memberId)).limit(1);
  return row !== undefined;
}
