import { and, asc, desc, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { aiUsage, botEvents, openrouterSnapshots } from "../schema.ts";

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
        or(isNull(aiUsage.costSource), ne(aiUsage.costSource, "exact")),
        gte(aiUsage.createdAt, new Date(now - options.windowMs)),
        lt(aiUsage.createdAt, new Date(now - options.settleMs)),
      ),
    )
    .orderBy(asc(aiUsage.costChecks), asc(aiUsage.createdAt))
    .limit(options.limit);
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
