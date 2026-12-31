import { sql, type SQL } from "drizzle-orm";
import type { Database } from "../client.ts";
import type { DeployStep } from "../schema.ts";

// What the game's castle and graveyard are furnished with: the tools it used, the fragments removed or merged, its milestones, its updates.
// Nothing is hidden here but members who opted out: the site does the rest.

/** The table of orders in the keep has this many places. */
export const TOOLS_SHOWN = 6;
/** The day's files hung to dry in the printing house. */
export const FILES_SHOWN = 5;
/** Past that, a deployment is over: the live screen waits as long. */
const DEPLOY_MS = 15 * 60_000;

const listed = sql`m.opted_out_at is null and (m.is_server or not m.is_bot or m.is_known_ai_bot)`;
const midnight = (timezone: string) => sql`date_trunc('day', now() at time zone ${timezone}) at time zone ${timezone}`;

/**
 * The tools it used most in 30 days with how many times today, today's web searches, and the files it made today, oldest first.
 * Only what it did in one of `openChannels`: a tool used elsewhere would tell of a conversation nobody else may read.
 */
export async function toolsToday(db: Database, timezone: string, openChannels: readonly string[]) {
  const [row] = await db.execute<{ tools: { tool: string; count: number }[]; searches: number; files: number; names: string[] }>(sql`
    with open as (select jsonb_array_elements_text(${JSON.stringify(openChannels)}::jsonb) as id),
    used as (
      select s.step->>'tool' as tool, d.created_at as at, s.step->'output'->>'file' as file
      from decisions d
      left join members m on m.id = d.author_id
      cross join lateral jsonb_array_elements(case when jsonb_typeof(d.details->'steps') = 'array' then d.details->'steps' else '[]'::jsonb end) s(step)
      where d.guild_id is not null and d.channel_id in (select id from open) and d.outcome <> 'ignored' and d.created_at > now() - interval '30 days' and m.opted_out_at is null
        and s.step->'output'->>'ok' is distinct from 'false' and s.step->'output'->>'pending' is distinct from 'true'
      union all
      -- those someone had to confirm: without their message, nobody knows where that was
      select a.tool, a.created_at, null from actions_log a join messages s on s.id = a.source_message_id
      where a.status = 'done' and a.created_at > now() - interval '30 days' and s.guild_id is not null and s.channel_id in (select id from open)
    ), day as (select *, at >= ${midnight(timezone)} as today from used where tool not in ('sendReply', 'sendMessage', 'staySilent'))
    select
      (select coalesce(json_agg(t order by t.n desc, t.tool), '[]') from (
        select tool, count(*)::int as n, (count(*) filter (where today))::int as count from day group by tool order by n desc, tool limit ${TOOLS_SHOWN}) t) as tools,
      (select count(*)::int from day where today and tool = 'searchWeb') as searches,
      (select count(*)::int from day where today and tool = 'makeFile') as files,
      (select coalesce(json_agg(file order by at), '[]') from day where today and tool = 'makeFile' and file is not null) as names`);
  return { tools: (row?.tools ?? []).map(({ tool, count }) => ({ tool, count })), searches: row?.searches ?? 0, files: { count: row?.files ?? 0, names: row?.names ?? [] } };
}

export interface Grave {
  id: string;
  op: "delete" | "merge";
  status: "done" | "applied" | "planned";
  run: string;
  at: Date;
  ref: string;
  memberId: string;
  drawer: string;
  /** Null unless all of it was said in public, and when it says the fragment again. */
  reason: string | null;
  /** The fragments a merge took in. */
  merged: string[];
}

/** The fragments a merge took in, as its operation keeps them. */
const taken = sql`jsonb_array_elements(case when jsonb_typeof(o.details->'merged') = 'array' then o.details->'merged' else '[]'::jsonb end)`;
/**
 * Every message these fragments were read from is still archived, in one of `openChannels`. One that is gone may have been a DM,
 * erased since: it counts as private, and so does a fragment without a source.
 */
const saidInPublic = (openChannels: readonly string[]) => sql`(
  not exists (select 1 from ${taken} g where not exists (select 1 from profile_facts t where t.id::text = g->>'id'))
  and not exists (
    select 1 from profile_facts t where (t.id = o.fact_id or t.id::text in (select g->>'id' from ${taken} g))
      and (cardinality(t.source_message_ids) = 0 or exists (
        select 1 from unnest(t.source_message_ids) i(id) where not exists (
          select 1 from messages s where s.id = i.id and s.guild_id is not null
            and s.channel_id in (select jsonb_array_elements_text(${JSON.stringify(openChannels)}::jsonb)))))))`;

/**
 * A fragment removed or merged, never its words. Its reason only shows when all of it was said in public, and not when it repeats the
 * fragment word for word. `where` completes the condition on `o` (fact_operations), newest first and `limit` at most.
 */
const graves = (openChannels: readonly string[], where: SQL, limit?: number) => sql`
  select o.id, o.op, o.status, o.run, o.at, f.ref, o.member_id as "memberId", f.category as drawer,
    case when not ${saidInPublic(openChannels)} then null
      when exists (
        select 1 from (select f.content as said union all select o.details->>'before' union all select o.details->>'after' union all select g->>'content' from ${taken} g) w
        where length(w.said) > 0 and strpos(lower(o.reason), lower(rtrim(w.said, '. '))) > 0) then null
      else o.reason end as reason,
    coalesce((select json_agg(g->>'ref') from ${taken} g), '[]') as merged
  from (
    select o.*, coalesce(o.decided_at, o.created_at) as at from fact_operations o join members m on m.id = o.member_id
    where o.op in ('delete', 'merge') and o.status in ('done', 'applied', 'planned') and o.fact_id is not null and ${listed} and ${where}
    order by at desc, o.id ${limit === undefined ? sql`` : sql`limit ${limit}`}) o
  join profile_facts f on f.id = o.fact_id`;
type Row = Omit<Grave, "at"> & { at: string };
const read = async (db: Database, query: SQL): Promise<Grave[]> => [...(await db.execute<Row & Record<string, unknown>>(sql`select * from (${query}) g order by at desc, id`))].map((r) => ({ ...r, at: new Date(r.at) }));

/** The newest of each, as many as there are places for them: removed, merged or about to be, waiting to be removed. */
export async function newestGraves(db: Database, openChannels: readonly string[], places: { stones: number; vaults: number; pits: number }) {
  return read(db, sql`
    (${graves(openChannels, sql`o.op = 'delete' and o.status <> 'planned'`, places.stones)})
    union all (${graves(openChannels, sql`o.op = 'merge'`, places.vaults)})
    union all (${graves(openChannels, sql`o.op = 'delete' and o.status = 'planned'`, places.pits)})`);
}

/** How many fragments were removed each day, the oldest first, and how many merges there are: done, done today, waiting. */
export async function graveCounts(db: Database, timezone: string) {
  const all = sql`fact_operations o join profile_facts f on f.id = o.fact_id join members m on m.id = o.member_id`;
  const at = sql`coalesce(o.decided_at, o.created_at)`;
  const [days, [counts]] = await Promise.all([
    db.execute<{ day: string; count: number }>(sql`
      select to_char(${at} at time zone ${timezone}, 'YYYY-MM-DD') as day, count(*)::int as count from ${all}
      where o.op = 'delete' and o.status in ('done', 'applied') and ${listed} group by 1 order by 1`),
    db.execute<{ merged: number; today: number; joining: number; leaving: number }>(sql`
      select (count(*) filter (where o.op = 'merge' and o.status <> 'planned'))::int as merged,
        (count(*) filter (where o.op = 'merge' and o.status <> 'planned' and ${at} >= ${midnight(timezone)}))::int as today,
        (count(*) filter (where o.op = 'merge' and o.status = 'planned'))::int as joining,
        (count(*) filter (where o.op = 'delete' and o.status = 'planned'))::int as leaving
      from ${all} where o.op in ('delete', 'merge') and o.status in ('done', 'applied', 'planned') and ${listed}`),
  ]);
  return { days: days.map((d) => ({ day: d.day, count: d.count })), merges: { done: counts?.merged ?? 0, today: counts?.today ?? 0, waiting: counts?.joining ?? 0 }, waiting: counts?.leaving ?? 0 };
}

/** Every fragment removed that day, the newest first. */
export async function gravesOfDay(db: Database, openChannels: readonly string[], day: string, timezone: string): Promise<Grave[]> {
  return read(db, graves(openChannels, sql`o.op = 'delete' and o.status <> 'planned' and (coalesce(o.decided_at, o.created_at) at time zone ${timezone})::date = ${day}::date`));
}

/** What the tidy just did to these operations' fragments. */
export async function gravesOf(db: Database, openChannels: readonly string[], ids: readonly string[]): Promise<Grave[]> {
  return ids.length === 0 ? [] : read(db, graves(openChannels, sql`o.id::text in (select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`));
}

export type MilestoneKind = "facts" | "relations" | "skills" | "versions";

/**
 * The day each of its counts went past a multiple of its step, oldest first: the one that made it so is still there, or went
 * with its member's DMs, since a date that moves would tell of it (as `dossierChangedAt`). /oublie-moi does move them: it leaves nothing to count. */
export async function milestones(db: Database, steps: Record<MilestoneKind, number>): Promise<{ kind: MilestoneKind; value: number; at: Date }[]> {
  // A step of 0 would count nothing; one under 1 can't be set on the site.
  const every = (kind: MilestoneKind) => Math.max(1, Math.round(steps[kind]));
  const rows = await db.execute<{ kind: MilestoneKind; value: number; at: string }>(sql`
    select kind, n::int as value, at from (
      select kind, at, row_number() over (partition by kind order by at) as n from (
        select 'facts' as kind, min(f.created_at) as at from profile_facts f join members m on m.id = f.member_id where ${listed}
          group by f.ref having bool_or(f.superseded_by is null and (f.deleted_at is null or f.deleted_by = 'mp-prives'))
        union all
        select 'relations', (select min(e.created_at) from relationship_events e where e.member_id = r.member_id)
          from relationships r join members m on m.id = r.member_id where ${listed} and not m.is_bot and not m.is_server
            and exists (select 1 from relationship_events e where e.member_id = r.member_id)
        union all
        select 'skills', created_at from skills where deleted_at is null
        union all
        select 'versions', created_at from releases where kind = 'core') all_of
      ) counted
    where n % (case kind when 'facts' then ${every("facts")}::int when 'relations' then ${every("relations")}::int when 'skills' then ${every("skills")}::int else ${every("versions")}::int end) = 0
    order by at`);
  return rows.map((r) => ({ ...r, at: new Date(r.at) }));
}

/** When its first self state was written. */
export async function bornAt(db: Database): Promise<Date | null> {
  const [row] = await db.execute<{ at: string | null }>(sql`select min(created_at) as at from self_state_versions`);
  return row?.at ? new Date(row.at) : null;
}

/** Where the update under way stands, or the one just over; null when there is none. */
export async function deployNow(db: Database): Promise<{ sha: string; step: DeployStep; at: Date } | null> {
  const [row] = await db.execute<{ sha: string; step: DeployStep; at: string }>(sql`
    select sha, step, created_at as at from deploy_steps where created_at > ${new Date(Date.now() - DEPLOY_MS).toISOString()}::timestamptz order by created_at desc limit 1`);
  return row ? { ...row, at: new Date(row.at) } : null;
}

/** How long the database takes to answer, in ms. */
export async function databaseMs(db: Database): Promise<number> {
  const from = performance.now();
  await db.execute(sql`select 1`);
  return performance.now() - from;
}
