import { and, asc, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { Database } from "../client.ts";
import {
  aiUsage,
  type DecisionDetails,
  tokenPassSnapshots,
  botEvents,
  decisions,
  factCategories,
  factCorrections,
  factOperations,
  feedback,
  members,
  messages,
  profileFacts,
  selfStateVersions,
  settingChanges,
  siteRequests,
} from "../schema.ts";
import { closedFacts, closedOperations, type Closed } from "./private-dms.ts";

const nameOf = (m: { displayName: AnyPgColumn; username: AnyPgColumn }) => sql<string | null>`coalesce(${m.displayName}, ${m.username})`;

/** The start and end of a day (YYYY-MM-DD) in this timezone. */
export async function dayBounds(db: Database, day: string, timezone: string): Promise<{ from: Date; to: Date }> {
  const rows = await db.execute<{ from: string; to: string }>(
    sql`select (${day}::date::timestamp at time zone ${timezone}) as "from", ((${day}::date + 1)::timestamp at time zone ${timezone}) as "to"`,
  );
  const row = rows[0];
  if (!row) throw new Error("no bounds");
  return { from: new Date(row.from), to: new Date(row.to) };
}

/** Today in this timezone, and the first day anything was kept. */
export async function journalSpan(db: Database, timezone: string): Promise<{ today: string; first: string }> {
  const rows = await db.execute<{ today: string; first: string | null }>(sql`
    select to_char(now() at time zone ${timezone}, 'YYYY-MM-DD') as today,
           to_char(least((select min(created_at) from ai_usage), (select min(created_at) from bot_events), (select min(created_at) from setting_changes)) at time zone ${timezone}, 'YYYY-MM-DD') as first`);
  const row = rows[0];
  return { today: row?.today ?? "", first: row?.first ?? row?.today ?? "" };
}

/** How many things happened each day of a span: runs of model calls, events and setting changes. */
export async function journalCounts(db: Database, timezone: string, from: Date, to: Date): Promise<Record<string, number>> {
  const day = (column: string) => sql.raw(`to_char(${column} at time zone '${timezone.replaceAll("'", "")}', 'YYYY-MM-DD')`);
  // A raw query doesn't serialise dates: they go in as text.
  const start = sql`${from.toISOString()}::timestamptz`;
  const end = sql`${to.toISOString()}::timestamptz`;
  const rows = await db.execute<{ day: string; n: number }>(sql`
    select day, sum(n)::int as n from (
      select ${day("created_at")} as day, count(distinct run_id) as n from ai_usage where created_at >= ${start} and created_at < ${end} and task <> 'embedding' group by 1
      union all
      select ${day("created_at")}, count(*) from bot_events where created_at >= ${start} and created_at < ${end} and kind not in ('status', 'error') group by 1
      union all
      select ${day("created_at")}, count(*) from setting_changes where created_at >= ${start} and created_at < ${end} group by 1
      union all
      select ${day("created_at")}, count(*) from fact_corrections where created_at >= ${start} and created_at < ${end} group by 1
      union all
      select ${day("decided_at")}, count(*) from fact_operations where decided_at >= ${start} and decided_at < ${end} and status in ('applied', 'dismissed') and decided_by <> 'expired' group by 1
      union all
      select ${day("created_at")}, count(*) from fact_operations where created_at >= ${start} and created_at < ${end} and op in ('field_set', 'field_hide') and details -> 'field' ? 'by' group by 1
    ) t group by day`);
  return Object.fromEntries(rows.map((r) => [r.day, r.n]));
}

/** A DM only its member may read: said while private or erased since (both marked), or by someone whose DMs are private now. */
export const dmClosed = sql<boolean>`(${decisions.guildId} is null and (${decisions.details}->>'private' is not distinct from 'true'
  or exists (select 1 from members p where p.id = ${decisions.authorId} and p.dm_private_at is not null)))`;

/** Everything the journal shows for one span of time, raw: the site puts it together, and hides what is in `closed`. */
export async function journalRows(db: Database, from: Date, to: Date) {
  const inSpan = (column: Parameters<typeof gte>[0]) => and(gte(column, from), lt(column, to));
  const usageQuery = db
    .select({
      id: aiUsage.id,
      runId: aiUsage.runId,
      task: aiUsage.task,
      provider: aiUsage.provider,
      model: aiUsage.model,
      servedModel: aiUsage.servedModel,
      upstreamProvider: aiUsage.upstreamProvider,
      fallbackReason: aiUsage.fallbackReason,
      inputTokens: aiUsage.inputTokens,
      cachedInputTokens: aiUsage.cachedInputTokens,
      outputTokens: aiUsage.outputTokens,
      reasoningTokens: aiUsage.reasoningTokens,
      costUsd: aiUsage.costUsd,
      costSource: aiUsage.costSource,
      passUsd: aiUsage.passUsd,
      passDebitUsd: aiUsage.passDebitUsd,
      passExact: aiUsage.passExact,
      durationMs: aiUsage.durationMs,
      status: aiUsage.status,
      error: aiUsage.error,
      detail: aiUsage.detail,
      replyMessageIds: aiUsage.replyMessageIds,
      version: aiUsage.version,
      createdAt: aiUsage.createdAt,
    })
    .from(aiUsage)
    .where(inSpan(aiUsage.createdAt))
    .orderBy(asc(aiUsage.createdAt));
  // The span's runs, worked out by Postgres once (an init plan): the run_id index then finds their decisions.
  const spanRuns = sql`any(array(select ${aiUsage.runId} from ${aiUsage} where ${aiUsage.createdAt} >= ${from.toISOString()}::timestamptz and ${aiUsage.createdAt} < ${to.toISOString()}::timestamptz))`;
  const author = alias(members, "author");
  const asked = alias(messages, "asked");
  const subject = alias(members, "subject");
  const by = alias(members, "by");
  // Nothing here waits for anything else: every query goes at once.
  const [usage, decisionRows, events, settings, operations, facts, corrections, [versions, verdicts], removed, passReadings] = await Promise.all([
    usageQuery,
    db
      .select({
        id: decisions.id,
        runId: decisions.runId,
        messageId: decisions.messageId,
        channelId: decisions.channelId,
        channelName: decisions.channelName,
        guildId: decisions.guildId,
        authorId: decisions.authorId,
        authorName: nameOf(author),
        authorAvatar: author.avatar,
        outcome: decisions.outcome,
        reason: decisions.reason,
        addressed: decisions.addressed,
        interest: decisions.interest,
        content: decisions.content,
        // Without what the journal never shows: the triage's transcript (most of the weight), the people, memory and skills.
        // A DM is private from the day its member said so, the ones before included.
        details: sql<DecisionDetails | null>`case when ${dmClosed} then coalesce(nullif(${decisions.details}, 'null'), '{}') || '{"private": true}' else ${decisions.details} end - 'people' - 'memory' - 'skills' #- '{triage,transcript}'`,
        askedAt: asked.createdAt,
        createdAt: decisions.createdAt,
      })
      .from(decisions)
      .leftJoin(author, eq(author.id, decisions.authorId))
      .leftJoin(asked, eq(asked.id, decisions.messageId))
      .where(or(sql`${decisions.runId} = ${spanRuns}`, and(inSpan(decisions.createdAt), sql`${decisions.runId} is null and ${decisions.outcome} <> 'ignored'`))),
    db
      .select({
        id: botEvents.id,
        kind: botEvents.kind,
        memberId: botEvents.memberId,
        memberName: nameOf(subject),
        summary: botEvents.summary,
        data: botEvents.data,
        adminOnly: botEvents.adminOnly,
        private: botEvents.private,
        createdAt: botEvents.createdAt,
      })
      .from(botEvents)
      .leftJoin(subject, eq(subject.id, botEvents.memberId))
      .where(inSpan(botEvents.createdAt)),
    db
      .select({ id: settingChanges.id, key: settingChanges.key, before: settingChanges.before, after: settingChanges.after, changedBy: settingChanges.changedBy, byName: nameOf(by), createdAt: settingChanges.createdAt })
      .from(settingChanges)
      .leftJoin(by, eq(by.id, settingChanges.changedBy))
      .where(inSpan(settingChanges.createdAt)),
    db
      .select({
        id: factOperations.id,
        memberId: factOperations.memberId,
        memberName: nameOf(subject),
        factId: factOperations.factId,
        ref: sql<string | null>`(select f.ref from profile_facts f where f.id = ${factOperations.factId})`,
        content: sql<string | null>`(select f.content from profile_facts f where f.id = ${factOperations.factId})`,
        op: factOperations.op,
        status: factOperations.status,
        reason: factOperations.reason,
        details: factOperations.details,
        run: factOperations.run,
        createdAt: factOperations.createdAt,
        decidedAt: factOperations.decidedAt,
        decidedBy: factOperations.decidedBy,
        decidedByName: nameOf(by),
        // Planned earlier, applied or dismissed in this span: only the decision belongs here.
        createdInSpan: sql<boolean>`${factOperations.createdAt} >= ${from.toISOString()}::timestamptz`,
        decidedInSpan: sql<boolean>`coalesce(${factOperations.decidedAt} >= ${from.toISOString()}::timestamptz and ${factOperations.decidedAt} < ${to.toISOString()}::timestamptz, false)`,
      })
      .from(factOperations)
      .innerJoin(subject, eq(subject.id, factOperations.memberId))
      .leftJoin(by, eq(by.id, factOperations.decidedBy))
      .where(and(or(inSpan(factOperations.createdAt), inSpan(factOperations.decidedAt)), sql`${subject.optedOutAt} is null`)),
    db
      .select({
        id: profileFacts.id,
        ref: profileFacts.ref,
        memberId: profileFacts.memberId,
        memberName: nameOf(subject),
        drawer: sql<string>`coalesce(${factCategories.label}, ${profileFacts.category})`,
        content: profileFacts.content,
        confidence: profileFacts.confidence,
        nature: profileFacts.nature,
        sourceMessageIds: profileFacts.sourceMessageIds,
        reportedBy: profileFacts.reportedBy,
        createdAt: profileFacts.createdAt,
        // A merge, a rewrite or a new nature writes a new version: not something learned.
        replaces: sql<boolean>`exists (select 1 from profile_facts p where p.superseded_by = ${profileFacts.id})`,
      })
      .from(profileFacts)
      .innerJoin(subject, eq(subject.id, profileFacts.memberId))
      .leftJoin(factCategories, eq(factCategories.key, profileFacts.category))
      .where(and(inSpan(profileFacts.createdAt), sql`${subject.optedOutAt} is null`, sql`not exists (select 1 from fact_corrections c where c.fact_id = ${profileFacts.id} and c.new_content is not null)`)),
    db
      .select({
        id: factCorrections.id,
        factId: factCorrections.factId,
        ref: sql<string | null>`(select f.ref from profile_facts f where f.id = ${factCorrections.factId})`,
        memberId: factCorrections.memberId,
        memberName: nameOf(subject),
        content: factCorrections.content,
        newContent: factCorrections.newContent,
        reason: factCorrections.reason,
        source: factCorrections.source,
        by: factCorrections.by,
        byName: nameOf(by),
        createdAt: factCorrections.createdAt,
      })
      .from(factCorrections)
      .innerJoin(subject, eq(subject.id, factCorrections.memberId))
      .leftJoin(by, eq(by.id, factCorrections.by))
      .where(and(inSpan(factCorrections.createdAt), sql`${subject.optedOutAt} is null`)),
    db
      .select({
        version: selfStateVersions.version,
        label: selfStateVersions.label,
        state: selfStateVersions.state,
        source: selfStateVersions.source,
        createdBy: selfStateVersions.createdBy,
        details: selfStateVersions.details,
        createdAt: selfStateVersions.createdAt,
        previous: sql<{ label: number; state: unknown } | null>`(select json_build_object('label', p.label, 'state', p.state) from self_state_versions p where p.version < self_state_versions.version order by p.version desc limit 1)`,
      })
      .from(selfStateVersions)
      .where(inSpan(selfStateVersions.createdAt))
      .orderBy(asc(selfStateVersions.version))
      .then(async (versions) => {
        const labels = versions.map((v) => v.label);
        const verdicts = labels.length
          ? await db
              .select({ label: feedback.reviewedLabel, who: nameOf(author), content: feedback.content, verdict: feedback.verdict, why: feedback.verdictReason })
              .from(feedback)
              .leftJoin(author, eq(author.id, feedback.authorId))
              .where(inArray(feedback.reviewedLabel, labels))
          : [];
        return [versions, verdicts] as const;
      }),
    // Fragments taken away in the span by their own person, without a correction: what an analysis retracted.
    db
      .select({ id: profileFacts.id, ref: profileFacts.ref, memberId: profileFacts.memberId, memberName: nameOf(members), content: profileFacts.content, deletedAt: profileFacts.deletedAt })
      .from(profileFacts)
      .innerJoin(members, eq(members.id, profileFacts.memberId))
      .where(
        and(
          inSpan(profileFacts.deletedAt),
          sql`${profileFacts.deletedBy} = ${profileFacts.memberId}`,
          isNull(members.optedOutAt),
          sql`not exists (select 1 from fact_corrections c where c.fact_id = ${profileFacts.id})`,
        ),
      ),
    // The Token Pass's readings around the span (a window opened up to 5 h before it): which window each pass call fell in.
    db
      .select({ takenAt: tokenPassSnapshots.takenAt, startedAt: tokenPassSnapshots.windowStartedAt, endsAt: tokenPassSnapshots.windowEndsAt, usedUsd: tokenPassSnapshots.windowUsedUsd, limitUsd: tokenPassSnapshots.windowLimitUsd })
      .from(tokenPassSnapshots)
      .where(and(gte(tokenPassSnapshots.takenAt, new Date(from.getTime() - 5 * 60 * 60_000)), lt(tokenPassSnapshots.takenAt, new Date(to.getTime() + 10 * 60_000))))
      .orderBy(asc(tokenPassSnapshots.takenAt)),
  ]);
  // What was read in a DM that is closed now, by row; the fragments an event quotes, by fragment.
  const quoted = events.flatMap((e) => (e.kind === "fragment_source_deleted" && Array.isArray(e.data.fragments) ? (e.data.fragments as { id: string }[]).map((f) => f.id) : []));
  const [shutFacts, shutOperations] = await Promise.all([
    closedFacts(db, { ids: [...facts, ...removed].map((f) => f.id).concat(quoted, corrections.flatMap((c) => c.factId ?? [])) }),
    closedOperations(db, operations),
  ]);
  const closed: Closed = new Map([...shutFacts, ...shutOperations, ...corrections.flatMap((c) => {
    const owners = c.factId === null ? [""] : shutFacts.get(c.factId);
    return owners ? [[c.id, owners] as const] : [];
  })]);
  return { closed, usage, decisions: decisionRows, events, settings, operations, facts, corrections, versions, verdicts, removed, passReadings };
}

/** Messages of bots left without an answer since then: ARCHIVE-9 had already answered bots too many times in a row there. */
export async function blockedBots(db: Database, since: Date) {
  return db
    .select({ id: decisions.id, channelId: decisions.channelId, guildId: decisions.guildId, authorId: decisions.authorId, authorName: nameOf(members), details: decisions.details, createdAt: decisions.createdAt })
    .from(decisions)
    .leftJoin(members, eq(members.id, decisions.authorId))
    .where(and(eq(decisions.outcome, "ignored"), gte(decisions.createdAt, since), eq(decisions.reason, "bot_loop")));
}

export type JournalRows = Awaited<ReturnType<typeof journalRows>>;

/** The last change of a setting before this one, to say since when it had that value. */
export async function settingBefore(db: Database, key: string, before: Date) {
  const by = alias(members, "by");
  const [row] = await db
    .select({ after: settingChanges.after, byName: nameOf(by), createdAt: settingChanges.createdAt })
    .from(settingChanges)
    .leftJoin(by, eq(by.id, settingChanges.changedBy))
    .where(and(eq(settingChanges.key, key), lt(settingChanges.createdAt, before)))
    .orderBy(desc(settingChanges.createdAt))
    .limit(1);
  return row ?? null;
}

/** Names and pictures of these members, for the queues the site shows. */
export async function memberCards(db: Database, ids: string[]): Promise<Map<string, { name: string; avatar: string | null }>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: members.id, name: nameOf(members), avatar: members.avatar }).from(members).where(inArray(members.id, ids));
  return new Map(rows.map((r) => [r.id, { name: r.name ?? "quelqu'un", avatar: r.avatar }]));
}

/** What the site asked and ARCHIVE-9 has not finished yet. */
export async function openSiteRequests(db: Database) {
  return db
    .select({ id: siteRequests.id, kind: siteRequests.kind, status: siteRequests.status, requesterId: siteRequests.requesterId, payload: siteRequests.payload, createdAt: siteRequests.createdAt })
    .from(siteRequests)
    .where(inArray(siteRequests.status, ["pending", "running"]))
    .orderBy(asc(siteRequests.createdAt))
    .limit(50);
}

/** The last reflection that left a version, and the one before it. */
export async function lastReflection(db: Database) {
  const [row] = await db
    .select({ label: selfStateVersions.label, source: selfStateVersions.source, createdAt: selfStateVersions.createdAt, previous: sql<number | null>`(select p.label::float8 from self_state_versions p where p.version < self_state_versions.version order by p.version desc limit 1)` })
    .from(selfStateVersions)
    .where(inArray(selfStateVersions.source, ["reflection", "midday"]))
    .orderBy(desc(selfStateVersions.version))
    .limit(1);
  return row ?? null;
}

/** How many current fragments each of these members has. Outer columns are written out: a single-table select drops the table name. */
export async function factCounts(db: Database, ids: string[]): Promise<Map<string, { facts: number; tidiedAt: Date | null; changed: boolean }>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: members.id,
      facts: sql<number>`(select count(*)::int from profile_facts f where f.member_id = members.id and f.superseded_by is null and f.deleted_at is null)`,
      tidiedAt: members.tidiedAt,
      changed: sql<boolean>`exists (select 1 from profile_facts f where f.member_id = members.id and f.updated_at > coalesce(members.tidied_at, '-infinity'::timestamptz))`,
    })
    .from(members)
    .where(inArray(members.id, ids));
  return new Map(rows.map((r) => [r.id, { facts: r.facts, tidiedAt: r.tidiedAt, changed: r.changed }]));
}

/** Reports out of date, with why: fragments corrected or removed since each was written. */
export async function summaryChanges(db: Pick<Database, "execute">): Promise<{ memberId: string; corrected: number; removed: number }[]> {
  const rows = await db.execute<{ member_id: string; corrected: number; removed: number }>(sql`
    select member_id, corrected, removed from (
      select s.member_id,
        (select count(*)::int from fact_corrections c where c.member_id = s.member_id and c.created_at > greatest(s.generated_at, coalesce(s.checked_at, s.generated_at))) as corrected,
        (select count(*)::int from profile_facts f where f.member_id = s.member_id and f.deleted_at > greatest(s.generated_at, coalesce(s.checked_at, s.generated_at))) as removed
      from profile_summaries s
    ) x where corrected + removed > 0`);
  return rows.map((r) => ({ memberId: r.member_id, corrected: r.corrected, removed: r.removed }));
}
