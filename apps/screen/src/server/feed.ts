import { tallyTidy, versionName } from "@archive-9/core";
import type { SqlClient } from "@archive-9/db";
import type { DeployStep, FactCard, ScreenEvent, Snapshot, UpdateState } from "../shared/events.ts";

/** One kind of row the screen turns into events. */
export type Source = "fragments" | "skills" | "relations" | "reflections" | "tidy" | "releases" | "deploys" | "replies" | "fallbacks" | "actions" | "gaps" | "members" | "budget";

export const SOURCES: readonly Source[] = ["fragments", "skills", "relations", "reflections", "tidy", "releases", "deploys", "replies", "fallbacks", "actions", "gaps", "members", "budget"];

/** Which sources to read again when a table announces a change. */
export const SOURCES_BY_TABLE: Record<string, Source[]> = {
  profile_facts: ["fragments"],
  skills: ["skills"],
  relationship_events: ["relations"],
  self_state_versions: ["reflections"],
  fact_operations: ["tidy"],
  releases: ["releases"],
  deploy_steps: ["deploys"],
  // ai_usage has no trigger: a reply in fallback is written next to its decision.
  decisions: ["replies", "fallbacks", "budget"],
  actions_log: ["actions"],
  capability_gaps: ["gaps"],
  members: ["members"],
};

/** What some sources need besides the database. */
export interface FeedOptions {
  /** The replies' budget over 24 h, in dollars. Unset: the one the bot applies now. */
  budget?: number;
  timezone?: string;
}

export interface Item {
  id: string;
  at: Date;
  event: ScreenEvent;
}

const SERVER_NAME = "le serveur";

/**
 * Rows of one source created after `since`, newest first. Only what anyone can see on the
 * site: no opted-out member, nothing learned from a DM, no reply sent in DM.
 */
export async function readSource(sql: SqlClient, source: Source, since: Date, limit = 20, options: FeedOptions = {}): Promise<Item[]> {
  switch (source) {
    case "fragments": {
      const rows = await sql<{ id: string; ref: string; created_at: string; member: string; is_server: boolean; category: string; first: boolean }[]>`
        select f.id, f.ref, f.created_at, coalesce(m.display_name, m.username) as member, m.is_server,
          coalesce(c.label, f.category) as category,
          -- the first fragment ever on them, kept or not since: their dossier opens
          not exists (select 1 from profile_facts o where o.member_id = f.member_id and o.created_at < f.created_at) as first
        from profile_facts f
        join members m on m.id = f.member_id
        left join fact_categories c on c.key = f.category
        where f.created_at > ${since.toISOString()}::timestamptz and f.superseded_by is null and f.deleted_at is null and m.opted_out_at is null
          -- a new version of an older fragment is not news
          and not exists (select 1 from profile_facts o where o.superseded_by = f.id)
          and (cardinality(f.source_message_ids) = 0
            or exists (select 1 from messages s where s.id = any(f.source_message_ids) and s.guild_id is not null))
        order by f.created_at desc limit ${limit}`;
      return rows.map((r) => {
        const card = { member: r.is_server ? SERVER_NAME : r.member, category: r.category, ref: r.ref };
        return { id: r.id, at: new Date(r.created_at), event: { kind: "fragment", at: new Date(r.created_at).toISOString(), ...card, count: 1, items: [card], firsts: r.first && !r.is_server ? [card] : [] } };
      });
    }
    case "skills": {
      const rows = await sql<{ id: string; name: string; created_at: string; author: string | null }[]>`
        select s.id, s.name, s.created_at, case when m.opted_out_at is null then coalesce(m.display_name, m.username) end as author
        from skills s left join members m on m.id = s.author_id
        where s.created_at > ${since.toISOString()}::timestamptz and s.deleted_at is null
        order by s.created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "skill", at: new Date(r.created_at).toISOString(), name: r.name, author: r.author } }));
    }
    case "relations": {
      const rows = await sql<{ id: string; created_at: string; delta: string; affinity: string; member: string }[]>`
        select e.id, e.created_at, e.affinity_delta as delta, r.affinity, coalesce(m.display_name, m.username) as member
        from relationship_events e
        join relationships r on r.member_id = e.member_id
        join members m on m.id = e.member_id
        where e.created_at > ${since.toISOString()}::timestamptz and e.affinity_delta <> 0 and m.opted_out_at is null
        order by e.created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "relation", at: new Date(r.created_at).toISOString(), member: r.member, delta: Number(r.delta), affinity: Number(r.affinity) } }));
    }
    case "reflections": {
      const rows = await sql<{ version: number; label: string; created_at: string; icon: string | null; mood: string | null; source: string }[]>`
        select version, label, created_at, state->>'icon' as icon, state->>'mood' as mood, source
        from self_state_versions
        where created_at > ${since.toISOString()}::timestamptz and source in ('reflection', 'midday')
        order by created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: `v${r.version}`, at: new Date(r.created_at), event: { kind: "reflection", at: new Date(r.created_at).toISOString(), label: Number(r.label), icon: r.icon, mood: r.mood, midday: r.source === "midday" } }));
    }
    case "tidy": {
      // An admin's validation counts the day it was given, like in the journal.
      const rows = await sql<{ id: string; op: string; status: string; merged: number; at: string; member: string | null; is_server: boolean }[]>`
        select t.id, t.op, t.status, t.merged, coalesce(t.decided_at, t.created_at) as at,
          case when m.opted_out_at is null then coalesce(m.display_name, m.username) end as member, m.is_server
        from screen_tidy t left join members m on m.id = t.member_id
        where coalesce(t.decided_at, t.created_at) > ${since.toISOString()}::timestamptz and t.status in ('done', 'applied')
        order by 5 desc limit ${limit * 10}`;
      return rows.map((r) => {
        const t = tallyTidy([{ op: r.op, status: r.status, merged: r.merged }]);
        return { id: r.id, at: new Date(r.at), event: { kind: "tidy", at: new Date(r.at).toISOString(), removed: t.removed, moved: t.moved, rewritten: t.rewritten, drawers: t.drawers, members: r.member ? [r.is_server ? SERVER_NAME : r.member] : [] } };
      });
    }
    case "releases": {
      const rows = await sql<{ id: string; kind: string; label: string; sha: string; screen_lines: string[]; created_at: string; previous: string | null }[]>`
        select r.id, r.kind, r.label, r.sha, r.screen_lines, r.created_at,
          (select p.label from releases p where p.kind = r.kind and p.created_at < r.created_at order by p.created_at desc limit 1) as previous
        from releases r
        where r.created_at > ${since.toISOString()}::timestamptz and r.kind in ('core', 'site', 'screen')
        order by r.created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "release", at: new Date(r.created_at).toISOString(), target: r.kind === "core" ? "core" : "site", label: r.label, previous: r.previous, sha: r.sha, lines: r.screen_lines } }));
    }
    case "deploys": {
      const rows = await sql<{ id: string; sha: string; step: DeployStep; created_at: string }[]>`
        select id, sha, step, created_at from deploy_steps
        where created_at > ${since.toISOString()}::timestamptz
        order by created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "deploy", at: new Date(r.created_at).toISOString(), sha: r.sha, step: r.step, name: versionName(r.sha) } }));
    }
    case "replies": {
      const rows = await sql<{ id: string; created_at: string; channel: string | null; member: string; voice: boolean }[]>`
        select d.id, d.created_at, d.channel_name as channel, coalesce(m.display_name, m.username) as member,
          -- a welcome in voice: the screen role can't read message ids, the bot names those channels « 🔊 name »
          coalesce(d.channel_name like '🔊 %', false) as voice
        from decisions d join members m on m.id = d.author_id
        where d.created_at > ${since.toISOString()}::timestamptz and d.outcome = 'replied' and d.guild_id is not null and m.opted_out_at is null
        order by d.created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "reply", at: new Date(r.created_at).toISOString(), member: r.member, ...(r.voice ? { channel: r.channel?.replace(/^🔊 /, "") ?? null, voice: true } : { channel: r.channel }) } }));
    }
    case "fallbacks": {
      const rows = await sql<{ id: string; created_at: string }[]>`
        select id, created_at from ai_usage
        where created_at > ${since.toISOString()}::timestamptz and task = 'reply' and fallback_reason is not null
          -- the budget has its own alert: no glitch for it
          and fallback_reason not like '%budget_spent%'
        order by created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "fallback", at: new Date(r.created_at).toISOString() } }));
    }
    case "actions": {
      const rows = await sql<{ id: string; tool: string; created_at: string }[]>`
        select id, tool, created_at from actions_log
        where created_at > ${since.toISOString()}::timestamptz and status = 'done'
        order by created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "action", at: new Date(r.created_at).toISOString(), tool: r.tool } }));
    }
    case "gaps": {
      const rows = await sql<{ id: string; kind: string; created_at: string }[]>`
        select id, kind, created_at from capability_gaps
        where created_at > ${since.toISOString()}::timestamptz
        order by created_at desc limit ${limit}`;
      return rows.map((r) => ({ id: r.id, at: new Date(r.created_at), event: { kind: "gap", at: new Date(r.created_at).toISOString(), wish: r.kind === "wish" } }));
    }
    case "members": {
      const rows = await sql<{ id: string; joined_at: string; member: string }[]>`
        select id, joined_at, coalesce(display_name, username) as member from members
        where joined_at > ${since.toISOString()}::timestamptz and not is_bot and not is_server and opted_out_at is null
        order by joined_at desc limit ${limit}`;
      return rows.map((r) => ({ id: `join-${r.id}-${r.joined_at}`, at: new Date(r.joined_at), event: { kind: "member", at: new Date(r.joined_at).toISOString(), member: r.member } }));
    }
    case "budget": {
      // Not rows but a level: at most one item per level and per day.
      const [inForce] = options.budget === undefined ? await sql<{ usd: number | null }[]>`select (value->>'reply')::float8 as usd from screen_budgets` : [];
      const limitUsd = options.budget ?? inForce?.usd ?? 0;
      if (limitUsd <= 0) return [];
      const [row] = await sql<{ spent: string | null; day: string }[]>`
        select sum(cost_usd)::text as spent, to_char(now() at time zone ${options.timezone ?? "UTC"}, 'YYYY-MM-DD') as day
        from ai_usage where task = 'reply' and created_at > now() - interval '24 hours'`;
      const spent = Number(row?.spent ?? 0);
      const level = spent >= limitUsd ? 100 : spent >= limitUsd * 0.8 ? 80 : null;
      if (!level) return [];
      const now = new Date();
      return [{ id: `budget-${String(level)}-${row?.day ?? ""}`, at: now, event: { kind: "budget", at: now.toISOString(), level, spent, limit: limitUsd } }];
    }
  }
}

/** How long a source looks back: an action waits for its confirmation up to 10 minutes. */
export const LOOKBACK_MS: Record<Source, number> = {
  fragments: 120_000,
  skills: 120_000,
  relations: 120_000,
  reflections: 120_000,
  tidy: 120_000,
  releases: 120_000,
  deploys: 120_000,
  replies: 120_000,
  fallbacks: 120_000,
  actions: 15 * 60_000,
  gaps: 120_000,
  members: 120_000,
  budget: 120_000,
};

const TIDY_GAP_MS = 10 * 60_000;
const FALLBACK_GAP_MS = 5 * 60_000;
/** An analysis writes its fragments together: closer than this, they are one. */
const ANALYSIS_GAP_MS = 60_000;
/** Fragments kept on an analysis event, to draw them. */
const CARDS_MAX = 10;

const gapFor = (kind: ScreenEvent["kind"]) => (kind === "tidy" ? TIDY_GAP_MS : kind === "fragment" ? ANALYSIS_GAP_MS : FALLBACK_GAP_MS);
const firstsOf = (cards: FactCard[]) => cards.filter((c, i) => cards.findIndex((o) => o.member === c.member) === i);

/**
 * Folds a tidy's many operations into one event, an analysis's fragments into one, and fallbacks
 * close together into one. Takes items in any order, returns them oldest first.
 */
export function fold(items: Item[]): Item[] {
  const out: Item[] = [];
  for (const item of [...items].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const last = out.findLast((o) => o.event.kind === item.event.kind);
    const close = last !== undefined && item.at.getTime() - last.at.getTime() < gapFor(item.event.kind);
    if (close && last.event.kind === "fragment" && item.event.kind === "fragment") {
      const a = last.event, b = item.event;
      // The newest fragment leads, as for a single one.
      last.event = { ...b, count: a.count + b.count, items: [...a.items, ...b.items].slice(-CARDS_MAX), firsts: firstsOf([...a.firsts, ...b.firsts]) };
      last.at = item.at;
      continue;
    }
    if (close && last.event.kind === "tidy" && item.event.kind === "tidy") {
      const a = last.event, b = item.event;
      last.event = { ...a, removed: a.removed + b.removed, moved: a.moved + b.moved, rewritten: a.rewritten + b.rewritten, drawers: a.drawers + b.drawers, members: [...new Set([...a.members, ...b.members])] };
      continue;
    }
    if (close && item.event.kind === "fallback") continue;
    out.push({ ...item });
  }
  return out;
}

/** Today starts at midnight in the screen's timezone. */
const todayIn = (sql: SqlClient, timezone: string) => sql`date_trunc('day', now() at time zone ${timezone}) at time zone ${timezone}`;

/** What anyone can see, counted now. */
export async function readCounts(sql: SqlClient, timezone: string): Promise<Snapshot["counts"]> {
  const today = todayIn(sql, timezone);
  const [c] = await sql<{ fragments: number; relations: number; skills: number; messages: number; replies: number; cost: string | null; core: number }[]>`
    select
      (select count(*)::int from profile_facts f join members m on m.id = f.member_id
        where f.superseded_by is null and f.deleted_at is null and m.opted_out_at is null) as fragments,
      (select count(*)::int from relationships r join members m on m.id = r.member_id where m.opted_out_at is null) as relations,
      (select count(*)::int from skills where deleted_at is null) as skills,
      (select count(*)::int from messages where guild_id is not null) as messages,
      (select count(*)::int from decisions where outcome = 'replied' and created_at >= ${today}) as replies,
      (select sum(cost_usd)::text from ai_usage where created_at >= ${today}) as cost,
      (select count(*)::int from releases where kind = 'core') as core`;
  return {
    fragments: c?.fragments ?? 0,
    relations: c?.relations ?? 0,
    skills: c?.skills ?? 0,
    messages: c?.messages ?? 0,
    repliesToday: c?.replies ?? 0,
    costToday: Number(c?.cost ?? 0),
    coreVersions: c?.core ?? 0,
  };
}

/** The newest event of each counted kind gets the count right after it. */
export function withTotals(items: Item[], counts: Snapshot["counts"]): Item[] {
  const latest = new Map<string, number>();
  items.forEach((item, i) => latest.set(item.event.kind === "release" ? `release-${item.event.target}` : item.event.kind, i));
  return items.map((item, i) => {
    const e = item.event;
    const key = e.kind === "release" ? `release-${e.target}` : e.kind;
    if (latest.get(key) !== i) return item;
    switch (e.kind) {
      case "fragment": return { ...item, event: { ...e, total: counts.fragments } };
      case "relation": return { ...item, event: { ...e, total: counts.relations } };
      case "skill": return { ...item, event: { ...e, total: counts.skills } };
      case "reply": return { ...item, event: { ...e, total: counts.repliesToday } };
      case "release": return e.target === "core" ? { ...item, event: { ...e, total: counts.coreVersions } } : item;
      default: return item;
    }
  });
}

/** From this affinity (−50 to 50) a relation counts as close; below 0 it is tense. */
const CLOSE = 20;
/** Past a dozen names on the map, they overlap: the others are dots. */
const NAMED_LINKS = 12;

/** Past this, a deployment's steps or its new version are history, not an update to pick up again. */
const UPDATE_WINDOW = "15 minutes";

/**
 * The deployment going on, or just done: its steps and, once the bot wrote it, its core version.
 * A page reloaded by the new version reads it to carry on where it was.
 */
export async function readUpdate(sql: SqlClient): Promise<UpdateState | null> {
  const steps = await sql<{ sha: string; step: DeployStep; created_at: string }[]>`
    select sha, step, created_at from deploy_steps
    where created_at > now() - ${UPDATE_WINDOW}::interval
    order by created_at`;
  const [release] = await sql<{ sha: string; label: string; screen_lines: string[]; created_at: string; previous: string | null }[]>`
    select r.sha, r.label, r.screen_lines, r.created_at,
      (select p.label from releases p where p.kind = 'core' and p.created_at < r.created_at order by p.created_at desc limit 1) as previous
    from releases r
    where r.kind = 'core' and r.created_at > now() - ${UPDATE_WINDOW}::interval
    order by r.created_at desc limit 1`;
  const sha = steps.at(-1)?.sha ?? null;
  if (!sha && !release) return null;
  return {
    sha,
    name: sha ? versionName(sha) : null,
    steps: steps.filter((s) => s.sha === sha).map((s) => ({ step: s.step, at: new Date(s.created_at).toISOString() })),
    release: release ? { sha: release.sha, label: release.label, previous: release.previous, lines: release.screen_lines, at: new Date(release.created_at).toISOString() } : null,
  };
}

/** The numbers and the last few events, for a screen that just started. */
export async function readSnapshot(sql: SqlClient, timezone: string): Promise<Snapshot> {
  const today = todayIn(sql, timezone);
  const counts = await readCounts(sql, timezone);
  const hourRows = await sql<{ hour: number; n: number }[]>`
    select extract(hour from created_at at time zone ${timezone})::int as hour, count(*)::int as n
    from messages where guild_id is not null and created_at > now() - interval '24 hours'
    group by 1`;
  const hours = Array.from({ length: 24 }, (_, h) => hourRows.find((r) => r.hour === h)?.n ?? 0);
  const [self] = await sql<{ label: string; icon: string | null; mood: string | null }[]>`
    select label, state->>'icon' as icon, state->>'mood' as mood from self_state_versions order by version desc limit 1`;
  const versions = await sql<{ kind: string; label: string }[]>`
    select distinct on (kind) kind, label from releases where kind in ('core', 'site', 'screen') order by kind, created_at desc`;

  // The map: those it answered last first, then the strongest feelings.
  const relations = await sql<{ member: string; affinity: string }[]>`
    select coalesce(m.display_name, m.username) as member, r.affinity
    from relationships r join members m on m.id = r.member_id
    where m.opted_out_at is null and not m.is_bot and not m.is_server
    order by (select max(d.created_at) from decisions d
        where d.author_id = r.member_id and d.outcome = 'replied' and d.guild_id is not null) desc nulls last,
      abs(r.affinity) desc
    limit 92`;
  const affinities = relations.map((r) => Number(r.affinity));
  const [lastLink] = await readSource(sql, "relations", new Date(0), 1);
  // Messages carry no text here: only who wrote, and where.
  const talkers = await sql<{ member: string; count: number }[]>`
    select coalesce(m.display_name, m.username) as member, count(*)::int as count
    from messages s join members m on m.id = s.author_id
    where s.created_at >= ${today} and s.guild_id is not null and not m.is_bot and m.opted_out_at is null
    group by 1 order by 2 desc limit 3`;
  const channels = await sql<{ name: string; count: number }[]>`
    select n.name, c.count
    from (select channel_id, count(*)::int as count from messages
      where created_at >= ${today} and guild_id is not null group by 1) c
    -- named as it last saw them, so only channels it listens to
    join lateral (select d.channel_name as name from decisions d
      where d.channel_id = c.channel_id and d.channel_name is not null order by d.created_at desc limit 1) n on true
    order by c.count desc limit 3`;
  const [repliedTo] = await sql<{ member: string; count: number }[]>`
    select coalesce(m.display_name, m.username) as member, count(*)::int as count
    from decisions d join members m on m.id = d.author_id
    where d.created_at >= ${today} and d.outcome = 'replied' and d.guild_id is not null and m.opted_out_at is null
    group by 1 order by 2 desc limit 1`;
  const [born] = await sql<{ at: string }[]>`select min(created_at) as at from self_state_versions`;
  const faces = await sql<{ member: string; id: string; avatar: string }[]>`
    select coalesce(display_name, username) as member, id, avatar from members
    where avatar is not null and opted_out_at is null`;

  const week = new Date(Date.now() - 7 * 86_400_000);
  // The budget is a level, not something that happened at one time; a deployment's steps are its update.
  const recent = fold((await Promise.all(SOURCES.filter((s) => s !== "budget" && s !== "deploys").map((s) => readSource(sql, s, week, 8)))).flat())
    .reverse()
    .slice(0, 12)
    .map((i) => i.event);

  return {
    counts,
    hours,
    self: self ? { label: Number(self.label), icon: self.icon, mood: self.mood } : null,
    versions: { core: versions.find((v) => v.kind === "core")?.label ?? null, site: versions.find((v) => v.kind === "site")?.label ?? null, screen: versions.find((v) => v.kind === "screen")?.label ?? null },
    update: await readUpdate(sql),
    recent,
    links: {
      close: affinities.filter((a) => a >= CLOSE).length,
      neutral: affinities.filter((a) => a >= 0 && a < CLOSE).length,
      tense: affinities.filter((a) => a < 0).length,
      people: relations.slice(0, NAMED_LINKS).map((r) => ({ member: r.member, affinity: Number(r.affinity) })),
      others: affinities.slice(NAMED_LINKS),
      last: lastLink?.event.kind === "relation" ? { member: lastLink.event.member, delta: lastLink.event.delta } : null,
    },
    top: { talkers, channels, repliedTo: repliedTo ?? null },
    born: born?.at ? new Date(born.at).toISOString() : null,
    faces: Object.fromEntries(faces.map((f) => [f.member, `https://cdn.discordapp.com/avatars/${f.id}/${f.avatar}.png?size=32`])),
  };
}
