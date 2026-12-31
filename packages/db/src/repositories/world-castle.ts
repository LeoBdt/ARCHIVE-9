import { sql } from "drizzle-orm";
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
 * The tools it used most in 30 days with how many times today, and the files it made today, oldest first.
 * Nothing done in DM counts. A file's name is only there when it was made in one of `openChannels`.
 */
export async function toolsToday(db: Database, timezone: string, openChannels: readonly string[]) {
  const [row] = await db.execute<{ tools: { tool: string; count: number }[]; files: number; names: string[] }>(sql`
    with used as (
      select s.step->>'tool' as tool, d.created_at as at, d.channel_id as channel, s.step->'output'->>'file' as file
      from decisions d
      left join members m on m.id = d.author_id
      cross join lateral jsonb_array_elements(case when jsonb_typeof(d.details->'steps') = 'array' then d.details->'steps' else '[]'::jsonb end) s(step)
      where d.guild_id is not null and d.outcome <> 'ignored' and d.created_at > now() - interval '30 days' and m.opted_out_at is null
        and s.step->'output'->>'ok' is distinct from 'false' and s.step->'output'->>'pending' is distinct from 'true'
      union all
      -- those someone had to confirm
      select a.tool, a.created_at, null, null from actions_log a
      where a.status = 'done' and a.created_at > now() - interval '30 days'
        and not exists (select 1 from messages s where s.id = a.source_message_id and s.guild_id is null)
    ), day as (select *, at >= ${midnight(timezone)} as today from used where tool not in ('sendReply', 'sendMessage', 'staySilent'))
    select
      (select coalesce(json_agg(t order by t.n desc, t.tool), '[]') from (
        select tool, count(*)::int as n, (count(*) filter (where today))::int as count from day group by tool order by n desc, tool limit ${TOOLS_SHOWN}) t) as tools,
      (select count(*)::int from day where today and tool = 'makeFile') as files,
      (select coalesce(json_agg(file order by at), '[]') from day
        where today and tool = 'makeFile' and file is not null and channel in (select jsonb_array_elements_text(${JSON.stringify(openChannels)}::jsonb))) as names`);
  return { tools: (row?.tools ?? []).map(({ tool, count }) => ({ tool, count })), files: { count: row?.files ?? 0, names: row?.names ?? [] } };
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
  /** Null when it was learned in DM, or when it says the fragment again. */
  reason: string | null;
  /** The fragments a merge took in. */
  merged: string[];
}

/**
 * A fragment removed or merged, never its words. A reason that repeats them is dropped, and so is that of a fragment learned in DM.
 * `where` completes the condition on `o` (fact_operations).
 */
const graves = (where: ReturnType<typeof sql>) => sql`
  select o.id, o.op, o.status, o.run, coalesce(o.decided_at, o.created_at) as at, f.ref, o.member_id as "memberId", f.category as drawer,
    case when exists (select 1 from messages s where s.id = any(f.source_message_ids) and s.guild_id is null) then null
      when exists (
        select 1 from (select f.content as said union all select o.details->>'before' union all select o.details->>'after'
          union all select g->>'content' from jsonb_array_elements(case when jsonb_typeof(o.details->'merged') = 'array' then o.details->'merged' else '[]'::jsonb end) g) w
        where length(w.said) > 0 and strpos(lower(o.reason), lower(rtrim(w.said, '. '))) > 0) then null
      else o.reason end as reason,
    coalesce((select json_agg(g->>'ref') from jsonb_array_elements(case when jsonb_typeof(o.details->'merged') = 'array' then o.details->'merged' else '[]'::jsonb end) g), '[]') as merged
  from fact_operations o join profile_facts f on f.id = o.fact_id join members m on m.id = o.member_id
  where o.op in ('delete', 'merge') and o.status in ('done', 'applied', 'planned') and ${listed} and ${where}`;
const read = (rows: Iterable<Omit<Grave, "at"> & { at: string }>): Grave[] => [...rows].map((r) => ({ ...r, at: new Date(r.at) }));
type Row = Omit<Grave, "at"> & { at: string };

/** The newest of each, as many as there are places for them: removed, merged or about to be, waiting to be removed. */
export async function newestGraves(db: Database, places: { stones: number; vaults: number; pits: number }) {
  const newest = (where: ReturnType<typeof sql>, n: number) => sql`(${graves(where)} order by at desc, o.id limit ${n})`;
  return read(await db.execute<Row & Record<string, unknown>>(sql`
    ${newest(sql`o.op = 'delete' and o.status <> 'planned'`, places.stones)}
    union all ${newest(sql`o.op = 'merge'`, places.vaults)}
    union all ${newest(sql`o.op = 'delete' and o.status = 'planned'`, places.pits)}`));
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
export async function gravesOfDay(db: Database, day: string, timezone: string): Promise<Grave[]> {
  return read(await db.execute<Row & Record<string, unknown>>(sql`
    ${graves(sql`o.op = 'delete' and o.status <> 'planned' and (coalesce(o.decided_at, o.created_at) at time zone ${timezone})::date = ${day}::date`)} order by at desc, o.id`));
}

/** What the tidy just did to these operations' fragments. */
export async function gravesOf(db: Database, ids: readonly string[]): Promise<Grave[]> {
  if (ids.length === 0) return [];
  return read(await db.execute<Row & Record<string, unknown>>(graves(sql`o.id::text in (select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`)));
}

export type MilestoneKind = "facts" | "relations" | "skills" | "versions";

/** The day each of its counts went past a multiple of its step, oldest first: the one that made it so is still there. */
export async function milestones(db: Database, steps: Record<MilestoneKind, number>): Promise<{ kind: MilestoneKind; value: number; at: Date }[]> {
  // A step of 0 would count nothing; one under 1 can't be set on the site.
  const every = (kind: MilestoneKind) => Math.max(1, Math.round(steps[kind]));
  const rows = await db.execute<{ kind: MilestoneKind; value: number; at: string }>(sql`
    select kind, n::int as value, at from (
      select kind, at, row_number() over (partition by kind order by at) as n from (
        select 'facts' as kind, min(f.created_at) as at from profile_facts f join members m on m.id = f.member_id where ${listed}
          group by f.ref having bool_or(f.superseded_by is null and f.deleted_at is null)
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
