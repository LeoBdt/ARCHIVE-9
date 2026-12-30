import { and, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "../client.ts";
import { messages } from "../schema.ts";
import type { DecisionInput } from "./decisions.ts";

// What the game shows as it happens: the rows written since `since`, oldest first. Nothing is hidden here, the site does it.
// Members who opted out are left out. Of what is said in DM, only the decisions are there, those the Journal has: `dm` says so, and `private` whether its member closed it to others.

/** More at once is a catch-up or a long cut: the snapshot tells what became of it. */
const ROWS_MAX = 200;

/** The Journal's own choice (journalRows), for a decision `d`: it leaves out a message set aside without a model, as when the bot is paused. */
const inJournal = sql`(case when d.run_id is null then d.outcome <> 'ignored' else exists (select 1 from ai_usage j where j.run_id = d.run_id) end)`;
const from = (since: Date) => sql`${since.toISOString()}::timestamptz`;
/** The ones the site lists, for a row about someone. */
const listed = sql`m.opted_out_at is null and (not m.is_bot or m.is_known_ai_bot)`;
type Dated<T> = T & { at: Date };
/** The newest rows of a query that names its date `at`, oldest first: past the limit, the oldest are left out. */
const newest = (rows: SQL) => sql`select * from (${rows} order by at desc limit ${ROWS_MAX}) r order by at`;
const dated = <T extends { at: string }>(rows: Iterable<T>): Dated<Omit<T, "at">>[] => [...rows].map((r) => ({ ...r, at: new Date(r.at) }));

/** By the date they were written on Discord: an older one a catch-up brings in isn't news. */
export async function liveMessages(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; channel: string; author: string; name: string; listed: boolean; reply_to: string | null }>(newest(sql`
    select s.id, s.created_at as at, s.channel_id as channel, s.author_id as author, coalesce(m.display_name, m.username) as name, ${listed} as listed, s.reply_to_id as reply_to
    from messages s join members m on m.id = s.author_id
    where s.created_at > ${from(since)} and s.guild_id is not null and m.opted_out_at is null`)));
}

export interface LiveTool {
  tool: string;
  file: string | null;
}

/** With the call that wrote the answer, and the tools it used on the way. A voice welcome is one too: its message is « voice:… ». */
export async function liveDecisions(db: Database, since: Date) {
  return dated(await db.execute<{
    id: string; at: string; message: string; channel: string; author: string; name: string | null; listed: boolean; dm: boolean; private: boolean; reply_to: string | null; outcome: DecisionInput["outcome"]; reason: string | null;
    link: string | null; fallback: string | null; cost: number | null; pass: number | null; sent: string | null; tools: LiveTool[] | null;
  }>(newest(sql`
    select d.id, d.created_at as at, d.message_id as message, d.channel_id as channel, d.author_id as author, coalesce(m.display_name, m.username) as name, coalesce(${listed}, false) as listed, d.outcome, d.reason,
      d.guild_id is null as dm, m.dm_private_at is not null or coalesce(d.details->>'private' = 'true', false) as private, (select s.reply_to_id from messages s where s.id = d.message_id) as reply_to,
      u.link, u.fallback, u.cost, u.pass, u.sent,
      (select json_agg(json_build_object('tool', s.step->>'tool', 'file', case when s.step->>'tool' = 'makeFile' then s.step->'output'->>'file' end) order by s.n)
        from jsonb_array_elements(case when jsonb_typeof(d.details->'steps') = 'array' then d.details->'steps' else '[]'::jsonb end) with ordinality s(step, n)
        -- refused, failed, or waiting for someone's confirmation: it did nothing
        where s.step->'output'->>'ok' is distinct from 'false' and s.step->'output'->>'pending' is distinct from 'true') as tools
    from decisions d left join members m on m.id = d.author_id
    left join lateral (
      select a.provider || ':' || a.model as link, a.fallback_reason as fallback, a.cost_usd::float as cost,
        case when a.provider = 'gateway' then coalesce(a.pass_debit_usd, 0)::float end as pass, a.reply_message_ids[1] as sent
      from ai_usage a where a.run_id = d.run_id and a.task = 'reply' and a.status = 'ok' order by a.created_at desc limit 1) u on true
    where d.created_at > ${from(since)} and (d.guild_id is not null or ${inJournal}) and m.opted_out_at is null`)));
}

export async function liveCalls(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; task: string; link: string; fallback: string | null; cost: number; pass: number | null }>(newest(sql`
    select id, created_at as at, task, provider || ':' || model as link, fallback_reason as fallback, coalesce(cost_usd, 0)::float as cost,
      case when provider = 'gateway' then coalesce(pass_debit_usd, 0)::float end as pass
    from ai_usage where created_at > ${from(since)} and status = 'ok'`)));
}

/** New ones only: another version of a fragment isn't one. `channel`: where it was said. */
export async function liveFragments(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; ref: string; member: string; drawer: string; channel: string | null }>(newest(sql`
    select f.id, f.created_at as at, f.ref, f.member_id as member, f.category as drawer, s.channel_id as channel
    from profile_facts f join members m on m.id = f.member_id
    left join lateral (select channel_id, guild_id from messages where id = any(f.source_message_ids) order by created_at limit 1) s on true
    where f.created_at > ${from(since)} and f.superseded_by is null and f.deleted_at is null and ${listed}
      and not exists (select 1 from profile_facts o where o.superseded_by = f.id)
      and (s.channel_id is null or s.guild_id is not null)`)));
}

export async function liveSummaries(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; member: string }>(newest(sql`
    select p.member_id || p.generated_at as id, p.generated_at as at, p.member_id as member
    from profile_summaries p join members m on m.id = p.member_id
    where p.generated_at > ${from(since)} and ${listed}`)));
}

/** What the tidy really did to fragments. `drawer`: where it was; `to`: where a moved one went, in the same dossier. */
export async function liveTidy(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; op: "move" | "merge" | "delete"; member: string; to: string | null; ref: string | null; drawer: string | null }>(newest(sql`
    select o.id, coalesce(o.decided_at, o.created_at) as at, o.op, o.member_id as member,
      case when o.op = 'move' then o.details->>'to' end as to, f.ref, case when o.op = 'move' then o.details->>'from' else f.category end as drawer
    from fact_operations o join members m on m.id = o.member_id left join profile_facts f on f.id = o.fact_id
    where coalesce(o.decided_at, o.created_at) > ${from(since)} and o.status in ('done', 'applied') and o.op in ('move', 'merge', 'delete')
      and o.run in ('nightly', 'cleanup') and ${listed}`)));
}

export async function liveRelations(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; member: string; affinity: number; trust: number }>(newest(sql`
    select e.id, e.created_at as at, e.member_id as member, e.affinity_delta::float as affinity, e.trust_delta::float as trust
    from relationship_events e join members m on m.id = e.member_id
    where e.created_at > ${from(since)} and ${listed}`)));
}

/** Actions someone confirmed: they count when they are done. The table only keeps when each was asked for, up to `CONFIRMATION_MS` before. */
export async function liveActions(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; tool: string; channel: string | null }>(newest(sql`
    select a.id, a.created_at as at, a.tool, s.channel_id as channel
    from actions_log a left join messages s on s.id = a.source_message_id and s.guild_id is not null
    where a.created_at > ${from(since)} and a.status = 'done'`)));
}

export async function liveSkills(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; name: string; channel: string | null; author: string | null }>(newest(sql`
    select k.id, k.created_at as at, k.name, k.channel_id as channel, case when ${listed} then k.author_id end as author
    from skills k left join members m on m.id = k.author_id
    where k.created_at > ${from(since)} and k.deleted_at is null`)));
}

export async function liveGaps(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; wish: boolean }>(newest(sql`
    select id, created_at as at, kind = 'wish' as wish from capability_gaps where created_at > ${from(since)}`)));
}

/** What was decided in the bot's DMs since then, oldest first. `recorded`: private when it was decided; `closed`: their DMs are private now. */
export async function dmDecisions(db: Database, since: Date) {
  return dated(await db.execute<{ id: string; at: string; channel: string; author: string; name: string; listed: boolean; recorded: boolean; closed: boolean }>(sql`
    select d.id, d.created_at as at, d.channel_id as channel, d.author_id as author, coalesce(m.display_name, m.username) as name, ${listed} as listed,
      coalesce(d.details->>'private' = 'true', false) as recorded, m.dm_private_at is not null as closed
    from decisions d join members m on m.id = d.author_id
    where d.guild_id is null and d.created_at > ${from(since)} and ${inJournal} and m.opted_out_at is null order by d.created_at, d.id`));
}

/** Which of these channels are DMs with the bot: its round only gives their IDs. */
export async function dmChannels(db: Database, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db.selectDistinct({ id: messages.channelId }).from(messages).where(and(inArray(messages.channelId, ids), isNull(messages.guildId)));
  return new Set(rows.map((r) => r.id));
}

/** Everyone listed on the server now: who came and who left is the difference with the time before. */
export async function presentMembers(db: Database) {
  return [...(await db.execute<{ id: string; name: string; avatar: string | null; bot: boolean }>(sql`
    select m.id, coalesce(m.display_name, m.username) as name, m.avatar, m.is_bot as bot from members m where m.in_guild and not m.is_server and ${listed}`))];
}
