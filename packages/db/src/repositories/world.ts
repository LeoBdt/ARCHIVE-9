import type { AiTask } from "@archive-9/core";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { aiUsage, members, profileFacts, settingChanges } from "../schema.ts";
import type { DecisionInput } from "./decisions.ts";

export interface WorldPerson {
  id: string;
  name: string;
  avatar: string | null;
  isBot: boolean;
  isServer: boolean;
  inGuild: boolean;
  joinedAt: Date | null;
  /** Null when nothing was ever noted about them. */
  dossier: { openedAt: Date; changedAt: Date; drawers: Record<string, number> } | null;
}

/** Everyone the site lists and the server itself, with how many current fragments each drawer of their dossier holds. */
export async function worldPeople(db: Database): Promise<WorldPerson[]> {
  const rows = await db
    .select({
      id: members.id,
      name: sql<string>`coalesce(${members.displayName}, ${members.username})`,
      avatar: members.avatar,
      isBot: members.isBot,
      isServer: members.isServer,
      inGuild: members.inGuild,
      joinedAt: members.joinedAt,
      category: profileFacts.category,
      n: sql<number>`(count(*) filter (where ${profileFacts.supersededBy} is null and ${profileFacts.deletedAt} is null))::int`,
      // Older versions and removed fragments count here: the date a dossier was opened never moves.
      first: sql<string | null>`min(${profileFacts.createdAt})`,
      // Not `updated_at`: a DM that says again what was known moves it. Nor what went with someone's DMs, when they closed them.
      last: sql<string | null>`greatest(max(${profileFacts.createdAt}), max(${profileFacts.deletedAt}) filter (where ${profileFacts.deletedBy} is distinct from 'mp-prives'))`,
    })
    .from(members)
    .leftJoin(profileFacts, eq(profileFacts.memberId, members.id))
    .where(and(isNull(members.optedOutAt), or(members.isServer, eq(members.isBot, false), eq(members.isKnownAiBot, true))))
    .groupBy(members.id, profileFacts.category)
    .orderBy(asc(members.id), asc(profileFacts.category));
  const people = new Map<string, WorldPerson>();
  for (const { category, n, first, last, ...person } of rows) {
    const known = people.get(person.id) ?? { ...person, dossier: null };
    people.set(person.id, known);
    if (category === null || first === null || last === null) continue;
    const [openedAt, changedAt] = [new Date(first), new Date(last)];
    known.dossier ??= { openedAt, changedAt, drawers: {} };
    if (openedAt < known.dossier.openedAt) known.dossier.openedAt = openedAt;
    if (changedAt > known.dossier.changedAt) known.dossier.changedAt = changedAt;
    if (n > 0) known.dossier.drawers[category] = n;
  }
  return [...people.values()];
}

/**
 * Every channel ever listened to, in the order it started: a channel keeps its rank when others leave, come back or are
 * listed in another order. Read from the setting's own history, which is never purged.
 */
export async function channelPlaces(db: Database, listened: readonly string[]): Promise<string[]> {
  const changes = await db.select({ before: settingChanges.before, after: settingChanges.after }).from(settingChanges).where(eq(settingChanges.key, "listened_channel_ids")).orderBy(asc(settingChanges.createdAt), asc(settingChanges.id));
  const ids = changes.flatMap((c) => [c.before, c.after]).flatMap((list) => (Array.isArray(list) ? list.filter((id) => typeof id === "string") : []));
  return [...new Set([...ids, ...listened])];
}

/** Calls another model than the first of its chain answered since midnight, by task and model, with the latest one. */
export async function fallbacksToday(db: Database, timezone: string): Promise<{ task: AiTask; id: string; count: number; at: Date; reason: string }[]> {
  const rows = await db.execute<{ task: AiTask; id: string; n: number; at: string; reason: string }>(sql`
    select task, provider || ':' || model as id, count(*)::int as n, max(created_at) as at,
      (array_agg(fallback_reason order by created_at desc))[1] as reason
    from ai_usage
    where status = 'ok' and fallback_reason is not null and created_at >= date_trunc('day', now() at time zone ${timezone}) at time zone ${timezone}
    group by 1, 2 order by 1, 2`);
  return rows.map((r) => ({ task: r.task, id: r.id, count: r.n, at: new Date(r.at), reason: r.reason }));
}

/** What it decided since midnight in the site's time zone, by outcome. */
export async function decisionsToday(db: Database, timezone: string): Promise<Partial<Record<DecisionInput["outcome"], number>>> {
  const rows = await db.execute<{ outcome: DecisionInput["outcome"]; n: number }>(sql`
    select outcome, count(*)::int as n from decisions
    where created_at >= date_trunc('day', now() at time zone ${timezone}) at time zone ${timezone} group by 1`);
  return Object.fromEntries(rows.map((r) => [r.outcome, r.n]));
}

/** What each task cost since then, and how many of its calls the Token Pass answered. */
export async function spendingByTask(db: Database, since: Date): Promise<Map<AiTask, { costUsd: number; passCalls: number }>> {
  const rows = await db
    .select({
      task: aiUsage.task,
      costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float`,
      passCalls: sql<number>`(count(*) filter (where ${aiUsage.provider} = 'gateway' and ${aiUsage.status} = 'ok'))::int`,
    })
    .from(aiUsage)
    .where(sql`${aiUsage.createdAt} >= ${since.toISOString()}::timestamptz`)
    .groupBy(aiUsage.task);
  return new Map(rows.map((r) => [r.task, { costUsd: r.costUsd, passCalls: r.passCalls }]));
}

/** Lone figures of the game's castle: what the tidy removed and did today, today's images, web searches and voice welcomes, the notebook, all the money spent. */
export async function worldFigures(db: Database, timezone: string) {
  const today = sql`date_trunc('day', now() at time zone ${timezone}) at time zone ${timezone}`;
  const tidied = (op: string) => sql`(select count(*)::int from fact_operations where op = ${op} and status in ('done', 'applied') and run in ('nightly', 'cleanup') and coalesce(decided_at, created_at) >= ${today})`;
  const [row] = await db.execute<{ removed: number; images: number; welcomes: number; spent: number; moved_today: number; merged_today: number; deleted_today: number; searches: number; wishes: number; gaps: number }>(sql`
    select
      (select count(*)::int from fact_operations where op = 'delete' and status in ('done', 'applied') and run in ('nightly', 'cleanup')) as removed,
      (select count(*)::int from message_images where kind <> 'file' and description is not null and described_at >= ${today}) as images,
      (select count(*)::int from voice_welcomes where created_at >= ${today}) as welcomes,
      (select coalesce(sum(cost_usd), 0)::float from ai_usage) as spent,
      ${tidied("move")} as moved_today, ${tidied("merge")} as merged_today, ${tidied("delete")} as deleted_today,
      (select count(*)::int from ai_usage where task = 'web' and status = 'ok' and created_at >= ${today}) as searches,
      (select count(*)::int from capability_gaps where kind = 'wish') as wishes,
      (select count(*)::int from capability_gaps where kind <> 'wish') as gaps`);
  return row ?? { removed: 0, images: 0, welcomes: 0, spent: 0, moved_today: 0, merged_today: 0, deleted_today: 0, searches: 0, wishes: 0, gaps: 0 };
}

/** The fragment noted first among those still there: a rewritten one keeps the date of its first version. */
export async function oldestFragment(db: Database): Promise<{ ref: string; at: Date } | null> {
  const [row] = await db.execute<{ ref: string; at: string }>(sql`
    select f.ref, f.created_at as at from profile_facts f
    join members m on m.id = f.member_id and m.opted_out_at is null and (m.is_server or not m.is_bot or m.is_known_ai_bot)
    where exists (select 1 from profile_facts c where c.ref = f.ref and c.superseded_by is null and c.deleted_at is null)
    order by f.created_at limit 1`);
  return row ? { ref: row.ref, at: new Date(row.at) } : null;
}
