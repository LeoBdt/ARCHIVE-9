import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../client.ts";
import { members, profileFacts, profileSummaries, selfStateVersions } from "../schema.ts";
import { STATS_DAYS } from "./site-pages.ts";

const DAY_MS = 24 * 60 * 60_000;
const HOUR_MS = 60 * 60_000;
/** Who wrote in a channel this recently is still in front of its door: the analysis' conversation window. */
export const HERE_MS = 45 * 60_000;

const memberName = sql<string>`coalesce(${members.displayName}, ${members.username})`;
/** Same people as the rest of the site: not opted out, not the server row, bots only when they are AI agents. */
const listed = and(isNull(members.optedOutAt), eq(members.isServer, false), or(eq(members.isBot, false), eq(members.isKnownAiBot, true)));
const currentFact = and(isNull(profileFacts.supersededBy), isNull(profileFacts.deletedAt));

export interface RoyaumePerson {
  id: string;
  name: string;
  avatar: string | null;
  isBot: boolean;
}

export interface RoyaumeChannel {
  id: string;
  name: string;
  category: string | null;
  topic: string | null;
  listened: boolean;
  n: number;
  lastHour: number;
  /** Messages in this hour of the day, on average over the last 90 days. */
  usual: number;
  lastAt: Date | null;
  here: (RoyaumePerson & { at: Date })[];
}

export interface RoyaumeFragment {
  ref: string;
  content: string;
  category: string;
  createdAt: Date;
  channel: string | null;
}

export interface RoyaumeStats {
  now: Date;
  bots: boolean;
  /** The hour of the day the averages are for, in the site's time zone. */
  hour: number;
  today: { n: number; people: number };
  /** The best day before today. */
  record: { day: string; n: number; people: number } | null;
  hours: { today: number[]; usual: number[] };
  channels: RoyaumeChannel[];
  /** Private channels with messages: counted, never named. */
  privateChannels: number;
  members: { people: number; bots: number };
  firstAt: Date | null;
  pairs: { a: RoyaumePerson; b: RoyaumePerson; n: number; link: { ref: string; content: string; memberId: string } | null }[];
  pairCount: number;
  server: {
    id: string;
    name: string;
    facts: number;
    lastFactAt: Date | null;
    report: { text: string; at: Date; facts: number } | null;
    jokes: { total: number; latest: RoyaumeFragment[] };
    noted: RoyaumeFragment[];
  } | null;
  runningJokes: { list: string[]; at: Date } | null;
}

interface Opts {
  timezone: string;
  /** Channels as the bot published them. */
  directory: readonly { id: string; name: string; category: string | null; topic?: string | null; isPublic?: boolean; voice?: boolean }[];
  listened: ReadonlySet<string>;
  bots: boolean;
  now?: Date;
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** Where a fragment's first source message was written, when that channel is public. */
const sourceChannel = sql<string | null>`(select s.channel_id from messages s where s.id = ${profileFacts.sourceMessageIds}[1])`;

/** The whole server at a glance, on messages alone: no model, nothing stored. */
export async function royaumeStats(db: Database, opts: Opts): Promise<RoyaumeStats> {
  const now = opts.now ?? new Date();
  const tz = opts.timezone;
  const at = now.toISOString();
  const rooms = opts.directory.filter((c) => c.isPublic === true && c.voice !== true);
  const publicIds = new Set(rooms.map((c) => c.id));
  const privateIds = new Set(opts.directory.filter((c) => c.isPublic !== true).map((c) => c.id));
  const names = new Map(rooms.map((c) => [c.id, c.name]));
  const people: SQL = opts.bots ? sql`true` : sql`not a.is_bot`;
  const base = sql`messages m join members a on a.id = m.author_id where m.guild_id is not null and not a.is_server and ${people}`;
  const todayStart = sql`(date_trunc('day', ${at}::timestamptz at time zone ${tz}) at time zone ${tz})`;

  const [[clock], dayRows, channelRows, hourRows, hereRows, pairRows, [counts]] = await Promise.all([
    db.execute<{ hour: number; dow: number; today: string }>(sql`
      select extract(hour from ${at}::timestamptz at time zone ${tz})::int as hour,
        extract(isodow from ${at}::timestamptz at time zone ${tz})::int as dow,
        to_char(${at}::timestamptz at time zone ${tz}, 'YYYY-MM-DD') as today`),
    db.execute<{ day: string; n: number; people: number; first: Date }>(sql`
      select to_char(m.created_at at time zone ${tz}, 'YYYY-MM-DD') as day, count(*)::int as n, count(distinct m.author_id)::int as people, min(m.created_at) as first
      from ${base} and m.created_at <= ${at}::timestamptz group by 1 order by 1`),
    db.execute<{ channel: string; n: number; last: Date; last_hour: number; usual: number }>(sql`
      select m.channel_id as channel, count(*)::int as n, max(m.created_at) as last,
        count(*) filter (where m.created_at > ${new Date(now.getTime() - HOUR_MS).toISOString()}::timestamptz)::int as last_hour,
        count(*) filter (where m.created_at >= ${todayStart} - interval '${sql.raw(String(STATS_DAYS))} days' and m.created_at < ${todayStart}
          and extract(hour from m.created_at at time zone ${tz}) = extract(hour from ${at}::timestamptz at time zone ${tz}))::int as usual
      from ${base} and m.created_at <= ${at}::timestamptz group by 1`),
    db.execute<{ today: boolean; h: number; n: number }>(sql`
      select m.created_at >= ${todayStart} as today, extract(hour from m.created_at at time zone ${tz})::int as h, count(*)::int as n
      from ${base} and m.created_at >= ${todayStart} - interval '${sql.raw(String(STATS_DAYS))} days' and m.created_at <= ${at}::timestamptz
        and extract(isodow from m.created_at at time zone ${tz}) = extract(isodow from ${at}::timestamptz at time zone ${tz})
      group by 1, 2`),
    db.execute<{ channel: string; author: string; at: Date }>(sql`
      select distinct on (m.channel_id, m.author_id) m.channel_id as channel, m.author_id as author, m.created_at as at
      from ${base} and m.created_at > ${new Date(now.getTime() - HERE_MS).toISOString()}::timestamptz and m.created_at <= ${at}::timestamptz
      order by m.channel_id, m.author_id, m.created_at desc`),
    db.execute<{ x: string; y: string; n: number }>(sql`
      with recent as (
        select m.author_id, m.reply_to_id, m.mentioned_ids from messages m
        where m.guild_id is not null and m.created_at >= ${new Date(now.getTime() - STATS_DAYS * DAY_MS).toISOString()}::timestamptz and m.created_at <= ${at}::timestamptz
      ), links as (
        select r.author_id as a, t.author_id as b from recent r join messages t on t.id = r.reply_to_id
        union all
        select r.author_id, unnest(r.mentioned_ids) from recent r
      )
      select least(a, b) as x, greatest(a, b) as y, count(*)::int as n from links where a <> b group by 1, 2 order by n desc`),
    db.execute<{ people: number; bots: number }>(sql`
      select count(*) filter (where not is_bot)::int as people, count(*) filter (where is_bot)::int as bots from members where in_guild and not is_server`),
  ]);
  const hour = clock?.hour ?? 0;
  const today = clock?.today ?? "";

  // Days before today, for the record and the averages.
  const firstDay = dayRows[0]?.day ?? null;
  const past = dayRows.filter((d) => d.day < today);
  const best = past.reduce<(typeof past)[number] | null>((b, d) => (!b || d.n > b.n ? d : b), null);
  const todayRow = dayRows.find((d) => d.day === today);
  const dayNo = (day: string) => Math.round(Date.parse(`${day}T12:00:00Z`) / DAY_MS);
  const window = firstDay ? Math.min(STATS_DAYS, Math.max(0, dayNo(today) - dayNo(firstDay))) : 0;
  // The same weekday, every week of the window (a quiet one counts as zero).
  const sameDays = Math.floor(window / 7);

  const hoursToday = Array.from({ length: 24 }, () => 0);
  const hoursPast = Array.from({ length: 24 }, () => 0);
  for (const r of hourRows) (r.today ? hoursToday : hoursPast)[r.h] = r.n;

  // Everyone the page names: who is here and the strongest pairs.
  const ids = [...new Set([...hereRows.map((r) => r.author), ...pairRows.flatMap((p) => [p.x, p.y])])];
  const who = ids.length
    ? await db
        .select({ id: members.id, name: memberName, avatar: members.avatar, isBot: members.isBot })
        .from(members)
        .where(and(inArray(members.id, ids), listed, opts.bots ? undefined : eq(members.isBot, false)))
    : [];
  const byId = new Map(who.map((p) => [p.id, p]));

  const here = new Map<string, (RoyaumePerson & { at: Date })[]>();
  for (const r of hereRows) {
    const p = byId.get(r.author);
    if (!p || !publicIds.has(r.channel)) continue;
    here.set(r.channel, [...(here.get(r.channel) ?? []), { ...p, at: new Date(r.at) }]);
  }
  const byChannel = new Map(channelRows.map((r) => [r.channel, r]));
  const channels: RoyaumeChannel[] = rooms.flatMap((c) => {
    const r = byChannel.get(c.id);
    if (!r) return [];
    return [
      {
        id: c.id,
        name: c.name,
        category: c.category,
        topic: c.topic ?? null,
        listened: opts.listened.has(c.id),
        n: r.n,
        lastHour: r.last_hour,
        usual: window ? r.usual / window : 0,
        lastAt: new Date(r.last),
        here: (here.get(c.id) ?? []).sort((a, b) => b.at.getTime() - a.at.getTime()),
      },
    ];
  });
  channels.sort((a, b) => b.n - a.n);

  const known = pairRows.flatMap((p) => {
    const a = byId.get(p.x);
    const b = byId.get(p.y);
    return a && b ? [{ a, b, n: p.n }] : [];
  });
  const top = known.slice(0, 8);
  const linkOf = await pairLinks(db, top);

  const [server, runningJokes] = await Promise.all([serverPart(db, tz, at, publicIds, names), runningJokesNow(db)]);

  return {
    now,
    bots: opts.bots,
    hour,
    today: { n: todayRow?.n ?? 0, people: todayRow?.people ?? 0 },
    record: best ? { day: best.day, n: best.n, people: best.people } : null,
    hours: { today: hoursToday, usual: hoursPast.map((n) => (sameDays ? n / sameDays : 0)) },
    channels,
    privateChannels: channelRows.filter((r) => privateIds.has(r.channel)).length,
    members: { people: counts?.people ?? 0, bots: counts?.bots ?? 0 },
    firstAt: dayRows[0] ? new Date(dayRows[0].first) : null,
    pairs: top.map((p) => ({ ...p, link: linkOf(p.a, p.b) })),
    pairCount: known.length,
    server,
    runningJokes,
  };
}

/** What one person's Liens drawer says about the other, newest first: the same match as the dossier's Entourage. */
async function pairLinks(db: Database, pairs: { a: RoyaumePerson; b: RoyaumePerson }[]) {
  const ids = [...new Set(pairs.flatMap((p) => [p.a.id, p.b.id]))];
  const facts = ids.length
    ? await db
        .select({ memberId: profileFacts.memberId, ref: profileFacts.ref, content: profileFacts.content })
        .from(profileFacts)
        .where(and(inArray(profileFacts.memberId, ids), eq(profileFacts.category, "relationships"), currentFact))
        .orderBy(desc(profileFacts.createdAt))
    : [];
  const mentions = (content: string, name: string) => {
    const n = norm(name);
    if (n.length < 2) return false;
    return new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(norm(content));
  };
  return (a: RoyaumePerson, b: RoyaumePerson) => {
    const f = facts.find((x) => (x.memberId === a.id && mentions(x.content, b.name)) || (x.memberId === b.id && mentions(x.content, a.name)));
    return f ? { ref: f.ref, content: f.content, memberId: f.memberId } : null;
  };
}

async function serverPart(db: Database, tz: string, at: string, publicIds: ReadonlySet<string>, names: ReadonlyMap<string, string>) {
  const [row] = await db
    .select({ id: members.id, name: memberName, summary: profileSummaries.summary, summaryAt: profileSummaries.generatedAt, summaryFacts: profileSummaries.factCount })
    .from(members)
    .leftJoin(profileSummaries, eq(profileSummaries.memberId, members.id))
    .where(eq(members.isServer, true))
    .limit(1);
  if (!row) return null;
  const fragment = { ref: profileFacts.ref, content: profileFacts.content, category: profileFacts.category, createdAt: profileFacts.createdAt, channel: sourceChannel };
  const mine = and(eq(profileFacts.memberId, row.id), currentFact);
  const [[totals], jokes, noted] = await Promise.all([
    db
      .select({
        facts: sql<number>`count(*)::int`,
        jokes: sql<number>`(count(*) filter (where ${profileFacts.category} = 'in_jokes'))::int`,
        last: sql<Date | null>`max(${profileFacts.createdAt})`,
      })
      .from(profileFacts)
      .where(mine),
    db.select(fragment).from(profileFacts).where(and(mine, eq(profileFacts.category, "in_jokes"))).orderBy(desc(profileFacts.createdAt)).limit(5),
    db
      .select(fragment)
      .from(profileFacts)
      .where(and(mine, sql`${profileFacts.createdAt} >= (date_trunc('day', ${at}::timestamptz at time zone ${tz}) at time zone ${tz})`))
      .orderBy(desc(profileFacts.createdAt)),
  ]);
  const named = (f: { channel: string | null } & Omit<RoyaumeFragment, "channel">): RoyaumeFragment => ({
    ...f,
    channel: f.channel && publicIds.has(f.channel) ? (names.get(f.channel) ?? null) : null,
  });
  return {
    id: row.id,
    name: row.name,
    facts: totals?.facts ?? 0,
    lastFactAt: totals?.last ? new Date(totals.last) : null,
    report: row.summary && row.summaryAt ? { text: row.summary, at: row.summaryAt, facts: row.summaryFacts ?? 0 } : null,
    jokes: { total: totals?.jokes ?? 0, latest: jokes.map(named) },
    noted: noted.map(named),
  };
}

async function runningJokesNow(db: Database) {
  const [latest] = await db
    .select({ state: selfStateVersions.state, at: selfStateVersions.createdAt })
    .from(selfStateVersions)
    .orderBy(desc(selfStateVersions.version))
    .limit(1);
  return latest ? { list: latest.state.runningJokes, at: latest.at } : null;
}

export interface RoyaumeRoom {
  writers: (RoyaumePerson & { n: number })[];
  fragments: RoyaumeFragment[];
}

/** One channel's sheet: who writes there most in 90 days, and what the server's dossier took from it. */
export async function royaumeRoom(db: Database, channelId: string, opts: { bots: boolean; name: string; now?: Date }): Promise<RoyaumeRoom> {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - STATS_DAYS * DAY_MS).toISOString();
  const writers = await db
    .select({ id: members.id, name: memberName, avatar: members.avatar, isBot: members.isBot, n: sql<number>`count(*)::int` })
    .from(members)
    .innerJoin(sql`messages m`, sql`m.author_id = ${members.id}`)
    .where(and(listed, opts.bots ? undefined : eq(members.isBot, false), sql`m.channel_id = ${channelId} and m.created_at >= ${since}::timestamptz`))
    .groupBy(members.id)
    .orderBy(desc(sql`count(*)`))
    .limit(5);
  const fragments = await db
    .select({ ref: profileFacts.ref, content: profileFacts.content, category: profileFacts.category, createdAt: profileFacts.createdAt })
    .from(profileFacts)
    .innerJoin(members, eq(members.id, profileFacts.memberId))
    .where(
      and(
        eq(members.isServer, true),
        currentFact,
        sql`exists (select 1 from messages s where s.id = any(${profileFacts.sourceMessageIds}) and s.channel_id = ${channelId})`,
      ),
    )
    .orderBy(desc(profileFacts.createdAt));
  return { writers, fragments: fragments.map((f) => ({ ...f, channel: opts.name })) };
}
