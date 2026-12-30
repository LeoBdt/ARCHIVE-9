import { and, asc, desc, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { aiUsage, botEvents, openrouterSnapshots, tokenPassSnapshots } from "../schema.ts";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

/** OpenRouter calls whose exact cost is still to ask for: least asked first, then oldest. */
export async function costsToCheck(db: Database, options: { limit: number; windowMs: number; settleMs: number }) {
  const now = Date.now();
  return db
    .select({ id: aiUsage.id, generationIds: aiUsage.generationIds })
    .from(aiUsage)
    .where(
      and(
        sql`${aiUsage.generationIds} <> '{}'::text[]`,
        eq(aiUsage.provider, "openrouter"),
        or(isNull(aiUsage.costSource), ne(aiUsage.costSource, "exact")),
        gte(aiUsage.createdAt, new Date(now - options.windowMs)),
        lt(aiUsage.createdAt, new Date(now - options.settleMs)),
      ),
    )
    .orderBy(asc(aiUsage.costChecks), asc(aiUsage.createdAt))
    .limit(options.limit);
}

/** Token Pass calls whose value is still to check with the gateway: least asked first, then oldest. */
export async function passValuesToCheck(db: Database, options: { limit: number; windowMs: number; settleMs: number }) {
  const now = Date.now();
  return db
    .select({ id: aiUsage.id, generationIds: aiUsage.generationIds })
    .from(aiUsage)
    .where(
      and(
        sql`${aiUsage.generationIds} <> '{}'::text[]`,
        eq(aiUsage.provider, "gateway"),
        eq(aiUsage.passExact, false),
        gte(aiUsage.createdAt, new Date(now - options.windowMs)),
        lt(aiUsage.createdAt, new Date(now - options.settleMs)),
      ),
    )
    .orderBy(asc(aiUsage.costChecks), asc(aiUsage.createdAt))
    .limit(options.limit);
}

/** What the call's generations are worth at the public price, and took from the subscription, as the gateway counts them. */
export async function setExactPassValue(db: Database, id: string, value: { passUsd: number; passDebitUsd: number }): Promise<void> {
  await db.update(aiUsage).set({ ...value, passExact: true }).where(eq(aiUsage.id, id));
}

export interface TokenPassReading {
  grantedUsd: number;
  remainingUsd: number;
  monthEndsAt: Date | null;
  windowLimitUsd: number | null;
  windowUsedUsd: number | null;
  windowStartedAt: Date | null;
  windowEndsAt: Date | null;
}

export async function recordTokenPassSnapshot(db: Database, reading: TokenPassReading): Promise<void> {
  await db.insert(tokenPassSnapshots).values(reading);
}

export async function lastTokenPassSnapshot(db: Database) {
  const [row] = await db.select().from(tokenPassSnapshots).orderBy(desc(tokenPassSnapshots.takenAt)).limit(1);
  return row ?? null;
}

/** What Token Pass calls took since then, at the public price (checked or as announced). */
export async function passValueSince(db: Database, since: Date): Promise<{ usd: number; calls: number; unknown: number }> {
  const [row] = await db
    .select({
      usd: sql<number>`coalesce(sum(${aiUsage.passUsd}), 0)::float`,
      calls: sql<number>`count(*)::int`,
      unknown: sql<number>`count(*) filter (where ${aiUsage.passUsd} is null)::int`,
    })
    .from(aiUsage)
    .where(and(eq(aiUsage.costSource, "token-pass"), gte(aiUsage.createdAt, since)));
  return { usd: row?.usd ?? 0, calls: row?.calls ?? 0, unknown: row?.unknown ?? 0 };
}

/** The cost OpenRouter billed for all of the call's generations. */
export async function setExactCost(db: Database, id: string, costUsd: number): Promise<void> {
  await db.update(aiUsage).set({ costUsd, costSource: "exact" }).where(eq(aiUsage.id, id));
}

/** OpenRouter didn't know yet: asked again later, after the others. */
export async function noteCostCheck(db: Database, id: string): Promise<void> {
  await db.update(aiUsage).set({ costChecks: sql`${aiUsage.costChecks} + 1` }).where(eq(aiUsage.id, id));
}

export async function recordOpenrouterSnapshot(db: Database, snapshot: { keyUsageUsd: number; creditsUsd: number | null; creditsUsedUsd: number | null }): Promise<void> {
  await db.insert(openrouterSnapshots).values(snapshot);
}

/** Credits left on the account, when the key may read them. */
export function balanceOf(snapshot: { creditsUsd: number | null; creditsUsedUsd: number | null } | null): number | null {
  const credits = snapshot?.creditsUsd ?? null;
  const used = snapshot?.creditsUsedUsd ?? null;
  return credits === null || used === null ? null : credits - used;
}

export async function lastOpenrouterSnapshot(db: Database) {
  const [row] = await db.select().from(openrouterSnapshots).orderBy(desc(openrouterSnapshots.takenAt)).limit(1);
  return row ?? null;
}

export interface CostDay {
  /** The UTC day, as OpenRouter counts it. */
  day: string;
  /** What OpenRouter says the key spent between the two snapshots around the day. */
  openrouterUsd: number;
  /** What we counted for OpenRouter calls in the same span. */
  countedUsd: number;
  /** Calls of that span whose cost nobody knows (cut short, no id). */
  unknown: number;
  /** The span really compared: the snapshots are hourly, the day ends at the last one. */
  from: string;
  to: string;
  /** Today, still going. */
  open: boolean;
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Our count against OpenRouter's, per UTC day: the key's spending between the first snapshot of
 * the day and the first of the next (the last one for today), and our calls in that same span.
 */
export async function openrouterDays(db: Database, days: number): Promise<CostDay[]> {
  const today = Date.parse(`${utcDay(Date.now())}T00:00:00Z`);
  const start = today - (days - 1) * DAY_MS;
  const snaps = await db
    .select({ at: openrouterSnapshots.takenAt, usage: openrouterSnapshots.keyUsageUsd })
    .from(openrouterSnapshots)
    .where(gte(openrouterSnapshots.takenAt, new Date(start)))
    .orderBy(asc(openrouterSnapshots.takenAt));
  const spans: { day: string; from: Date; to: Date; usage: number; open: boolean }[] = [];
  for (let d = start; d <= today; d += DAY_MS) {
    const first = snaps.find((s) => s.at.getTime() >= d);
    if (!first || first.at.getTime() >= d + DAY_MS) continue;
    const next = snaps.find((s) => s.at.getTime() >= d + DAY_MS);
    const last = next ?? snaps.at(-1);
    if (!last || last === first) continue;
    spans.push({ day: utcDay(d), from: first.at, to: last.at, usage: last.usage - first.usage, open: !next });
  }
  if (spans.length === 0) return [];
  const rows = await db.execute<{ i: number; counted: string | null; unknown: number }>(sql`
    select w.i::int as i, sum(u.cost_usd)::text as counted,
      count(u.id) filter (where u.cost_usd is null and u.model not like '%:free' and u.model <> 'openrouter/free')::int as unknown
    from (values ${sql.join(spans.map((s, i) => sql`(${i}, ${s.from.toISOString()}::timestamptz, ${s.to.toISOString()}::timestamptz)`), sql`, `)}) as w(i, s, e)
    left join ai_usage u on u.provider = 'openrouter' and u.created_at >= w.s and u.created_at < w.e
    group by w.i`);
  return spans.map((s, i) => {
    const row = [...rows].find((r) => r.i === i);
    return {
      day: s.day,
      openrouterUsd: s.usage,
      countedUsd: Number(row?.counted ?? 0),
      unknown: row?.unknown ?? 0,
      from: s.from.toISOString(),
      to: s.to.toISOString(),
      open: s.open,
    };
  });
}

/** How the costs of the last days are known: exact, as announced, estimated, free, or not at all. */
export async function costSources(db: Database, since: Date) {
  return db
    .select({ source: aiUsage.costSource, calls: sql<number>`count(*)::int`, costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float` })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, since))
    .groupBy(aiUsage.costSource);
}

/** Whether the journal already has the comparison of that UTC day. */
export async function costsDayReported(db: Database, day: string): Promise<boolean> {
  const [row] = await db
    .select({ id: botEvents.id })
    .from(botEvents)
    .where(and(eq(botEvents.kind, "costs"), sql`${botEvents.data}->>'day' = ${day}`))
    .limit(1);
  return Boolean(row);
}

/** The first Token Pass call that went through after then: the pass is back. */
export async function firstPassCallAfter(db: Database, since: Date): Promise<Date | null> {
  const [row] = await db
    .select({ at: aiUsage.createdAt })
    .from(aiUsage)
    .where(and(eq(aiUsage.provider, "gateway"), eq(aiUsage.status, "ok"), gte(aiUsage.createdAt, since)))
    .orderBy(asc(aiUsage.createdAt))
    .limit(1);
  return row?.at ?? null;
}

/** Calls answered by a fallback because the pass was resting, between two moments, and what they really cost. */
export async function passFallbacks(db: Database, from: Date, to: Date): Promise<{ calls: number; costUsd: number }> {
  const [row] = await db
    .select({ calls: sql<number>`count(*)::int`, costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float` })
    .from(aiUsage)
    .where(and(sql`${aiUsage.fallbackReason} ~ ' pass_(window|month)$'`, gte(aiUsage.createdAt, from), lt(aiUsage.createdAt, to)));
  return { calls: row?.calls ?? 0, costUsd: row?.costUsd ?? 0 };
}

/** Whether the journal already has that Token Pass line (an alert for that window, a day's report…). */
export async function passEventExists(db: Database, field: string, value: string): Promise<boolean> {
  const [row] = await db
    .select({ id: botEvents.id })
    .from(botEvents)
    .where(and(eq(botEvents.kind, "costs"), sql`${botEvents.data}->>${field} = ${value}`))
    .limit(1);
  return Boolean(row);
}

/** The last time the pass refused and its models went resting, and whether its return is already in the journal. */
export async function lastPassPause(db: Database): Promise<{ at: Date; reason: string; back: boolean } | null> {
  const [pause] = await db
    .select({ at: botEvents.createdAt, reason: sql<string>`${botEvents.data}->>'pass'` })
    .from(botEvents)
    .where(and(eq(botEvents.kind, "costs"), sql`${botEvents.data} ? 'pass'`))
    .orderBy(desc(botEvents.createdAt))
    .limit(1);
  if (!pause) return null;
  const [back] = await db
    .select({ id: botEvents.id })
    .from(botEvents)
    .where(and(eq(botEvents.kind, "costs"), sql`${botEvents.data} ? 'back'`, gte(botEvents.createdAt, pause.at)))
    .limit(1);
  return { ...pause, back: Boolean(back) };
}

export interface PassDay {
  /** What Vercel's count of the pass went down by over the day, in dollars of the subscription; null across a new month. */
  vercelUsd: number | null;
  /** What our Token Pass calls of the same span took, as Vercel priced each one. */
  countedUsd: number;
  calls: number;
}

/** A UTC day of the pass, between its first reading and the next day's first. Null without two readings. */
export async function tokenPassDay(db: Database, day: string): Promise<PassDay | null> {
  const start = Date.parse(`${day}T00:00:00Z`);
  const snaps = await db
    .select({ at: tokenPassSnapshots.takenAt, remaining: tokenPassSnapshots.remainingUsd, monthEndsAt: tokenPassSnapshots.monthEndsAt })
    .from(tokenPassSnapshots)
    .where(and(gte(tokenPassSnapshots.takenAt, new Date(start)), lt(tokenPassSnapshots.takenAt, new Date(start + 2 * DAY_MS))))
    .orderBy(asc(tokenPassSnapshots.takenAt));
  const first = snaps[0];
  const last = snaps.find((s) => s.at.getTime() >= start + DAY_MS);
  if (!first || first.at.getTime() >= start + DAY_MS || !last) return null;
  const sameMonth = first.monthEndsAt?.getTime() === last.monthEndsAt?.getTime();
  const [row] = await db
    .select({ counted: sql<number>`coalesce(sum(${aiUsage.passDebitUsd}), 0)::float`, calls: sql<number>`count(*) filter (where ${aiUsage.status} = 'ok')::int` })
    .from(aiUsage)
    .where(and(eq(aiUsage.costSource, "token-pass"), gte(aiUsage.createdAt, first.at), lt(aiUsage.createdAt, last.at)));
  return { vercelUsd: sameMonth ? first.remaining - last.remaining : null, countedUsd: row?.counted ?? 0, calls: row?.calls ?? 0 };
}

/** A month back from the end of the pass's billing period: when it started. */
function monthBefore(end: Date): Date {
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - 1);
  return start;
}

const passCalls = and(eq(aiUsage.provider, "gateway"), eq(aiUsage.status, "ok"));
const fellBack = sql`${aiUsage.fallbackReason} ~ ' pass_(window|month)$'`;

/** What our Token Pass calls of a span took from the subscription and were worth at the public price, how many, and how much came from the cache. */
async function passSpan(db: Database, from: Date, to?: Date) {
  const [row] = await db
    .select({
      usd: sql<number>`coalesce(sum(${aiUsage.passUsd}), 0)::float`,
      debitUsd: sql<number>`coalesce(sum(${aiUsage.passDebitUsd}), 0)::float`,
      calls: sql<number>`count(*)::int`,
      inputTokens: sql<number>`coalesce(sum(${aiUsage.inputTokens}), 0)::float`,
      cachedTokens: sql<number>`coalesce(sum(${aiUsage.cachedInputTokens}), 0)::float`,
    })
    .from(aiUsage)
    .where(and(passCalls, gte(aiUsage.createdAt, from), to ? lt(aiUsage.createdAt, to) : undefined));
  return { usd: row?.usd ?? 0, debitUsd: row?.debitUsd ?? 0, calls: row?.calls ?? 0, cacheShare: row?.inputTokens ? row.cachedTokens / row.inputTokens : null };
}

type PassReading = NonNullable<Awaited<ReturnType<typeof lastTokenPassSnapshot>>>;

const passMonthStart = (reading: PassReading, now: number) => (reading.monthEndsAt ? monthBefore(reading.monthEndsAt) : new Date(now - 30 * DAY_MS));

/** Vercel's reading: the month, and the window with our own calls in it. */
async function passNow(db: Database, reading: PassReading, now: number) {
  const window = reading.windowStartedAt ? await passSpan(db, reading.windowStartedAt) : null;
  return {
    takenAt: reading.takenAt.toISOString(),
    grantedUsd: reading.grantedUsd,
    usedUsd: reading.grantedUsd - reading.remainingUsd,
    monthStartsAt: passMonthStart(reading, now).toISOString(),
    monthEndsAt: reading.monthEndsAt?.toISOString() ?? null,
    window: reading.windowStartedAt
      ? {
          startedAt: reading.windowStartedAt.toISOString(),
          endsAt: reading.windowEndsAt?.toISOString() ?? null,
          usedUsd: reading.windowUsedUsd,
          limitUsd: reading.windowLimitUsd,
          ourUsd: window?.debitUsd ?? 0,
          calls: window?.calls ?? 0,
          cacheShare: window?.cacheShare ?? null,
        }
      : null,
  };
}

/** The Token Pass right now, without its past windows nor the tasks. Null before any reading. */
export async function tokenPassNow(db: Database, now = Date.now()) {
  const reading = await lastTokenPassSnapshot(db);
  return reading && passNow(db, reading, now);
}

/**
 * The Token Pass for « Coûts et tokens »: Vercel's last reading, our own count of what the calls took,
 * where the month is heading, the windows of the last 7 days, and each task's part. Null before any reading.
 */
export async function tokenPassOverview(db: Database, now = Date.now()) {
  const reading = await lastTokenPassSnapshot(db);
  if (!reading) return null;
  const monthEnd = reading.monthEndsAt;
  const monthStart = passMonthStart(reading, now);
  const weekAgo = new Date(now - 7 * DAY_MS);
  const [current, month, week, snaps, pauses, byTask] = await Promise.all([
    passNow(db, reading, now),
    passSpan(db, monthStart),
    passSpan(db, weekAgo),
    db
      .select({
        startedAt: tokenPassSnapshots.windowStartedAt,
        endsAt: sql<Date | null>`max(${tokenPassSnapshots.windowEndsAt})`,
        usedUsd: sql<number | null>`max(${tokenPassSnapshots.windowUsedUsd})::float`,
        limitUsd: sql<number | null>`max(${tokenPassSnapshots.windowLimitUsd})::float`,
      })
      .from(tokenPassSnapshots)
      .where(and(gte(tokenPassSnapshots.takenAt, weekAgo), sql`${tokenPassSnapshots.windowStartedAt} is not null`))
      .groupBy(tokenPassSnapshots.windowStartedAt)
      .orderBy(desc(tokenPassSnapshots.windowStartedAt)),
    db
      .select({ at: botEvents.createdAt, reason: sql<string>`${botEvents.data}->>'pass'`, until: sql<string | null>`${botEvents.data}->>'until'` })
      .from(botEvents)
      .where(and(eq(botEvents.kind, "costs"), sql`${botEvents.data} ? 'pass'`, gte(botEvents.createdAt, weekAgo))),
    db
      .select({
        task: aiUsage.task,
        passCalls: sql<number>`count(*) filter (where ${aiUsage.provider} = 'gateway' and ${aiUsage.status} = 'ok')::int`,
        passUsd: sql<number>`coalesce(sum(${aiUsage.passDebitUsd}), 0)::float`,
        fallbacks: sql<number>`count(*) filter (where ${fellBack})::int`,
        costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float`,
      })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, monthStart))
      .groupBy(aiUsage.task),
  ]);
  const windows = await Promise.all(
    snaps.map(async (w) => {
      const start = w.startedAt ?? new Date(0);
      const end = w.endsAt ? new Date(w.endsAt) : null;
      const ours = await passSpan(db, start, end ?? undefined);
      const pause = pauses.find((p) => p.reason === "pass_window" && p.at >= start && (!end || p.at < end));
      const fallbacks = pause ? await passFallbacks(db, pause.at, end ?? new Date(now)) : null;
      return {
        startedAt: start.toISOString(),
        endsAt: end?.toISOString() ?? null,
        open: !end || end.getTime() > now,
        usedUsd: w.usedUsd,
        limitUsd: w.limitUsd,
        ourUsd: ours.debitUsd,
        calls: ours.calls,
        fullAt: pause?.at.toISOString() ?? null,
        fallbacks: fallbacks?.calls ?? null,
      };
    }),
  );
  // The pace of the last 7 days carried to the month's end, in dollars of the subscription.
  const daysLeft = monthEnd ? Math.max(0, (monthEnd.getTime() - now) / DAY_MS) : 0;
  const projectedUsd = current.usedUsd + (week.debitUsd / 7) * daysLeft;
  return {
    ...current,
    // Public price per dollar of the subscription, from what the calls took: ×10 for DeepSeek.
    marketRatio: month.debitUsd > 0 ? month.usd / month.debitUsd : null,
    ourMonthUsd: month.debitUsd,
    projectedShare: reading.grantedUsd > 0 && week.calls > 0 ? projectedUsd / reading.grantedUsd : null,
    windows,
    byTask: byTask.filter((t) => t.passCalls || t.fallbacks || t.costUsd),
  };
}
