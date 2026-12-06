import type { FactNature } from "@archive-9/core";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { members, voiceWelcomes } from "../schema.ts";

export interface WelcomeFragment {
  memberId: string;
  ref: string;
  category: string;
  nature: FactNature;
  confidence: number;
  content: string;
  reportedByName: string | null;
  /** The last time it read this one to them; null if never. */
  readAt: Date | null;
}

/**
 * Fragments it may read aloud to welcome these people: written on the site, or learned from
 * server messages still there in channels everyone listening can read (never a DM, never a
 * deleted message); about members who are archived; fairly sure. Each says when it last read
 * it to them, if it did.
 */
export async function welcomeFragments(db: Database, memberIds: string[], sharedChannelIds: string[]): Promise<WelcomeFragment[]> {
  if (memberIds.length === 0 || sharedChannelIds.length === 0) return [];
  const ids = sql.join(memberIds.map((id) => sql`${id}`), sql`, `);
  const channels = sql.join(sharedChannelIds.map((id) => sql`${id}`), sql`, `);
  const rows = await db.execute<{ member_id: string; ref: string; category: string; nature: FactNature; confidence: number; content: string; reported_by_name: string | null; read_at: string | null }>(sql`
    select f.member_id, f.ref, f.category, f.nature, f.confidence, f.content, coalesce(r.display_name, r.username) as reported_by_name,
      (select max(w.created_at) from voice_welcomes w where w.member_id = f.member_id and w.fact_ref = f.ref) as read_at
    from profile_facts f
    join members m on m.id = f.member_id
      and m.opted_out_at is null and not m.is_bot and not m.is_server
    left join members r on r.id = f.reported_by
    where f.member_id in (${ids})
      and f.superseded_by is null and f.deleted_at is null
      and f.confidence >= 0.5
      and not exists (
        select 1 from unnest(f.source_message_ids) s(id)
        left join messages msg on msg.id = s.id
        where msg.id is null or msg.guild_id is null or msg.channel_id not in (${channels})
      )`);
  return rows.map((r) => ({
    memberId: r.member_id,
    ref: r.ref,
    category: r.category,
    nature: r.nature,
    confidence: r.confidence,
    content: r.content,
    reportedByName: r.reported_by_name,
    readAt: r.read_at === null ? null : new Date(r.read_at),
  }));
}

/** Who gets no welcome at all: opted out, no more replies either. */
export async function welcomeSkips(db: Database, memberIds: string[]): Promise<Set<string>> {
  if (memberIds.length === 0) return new Set();
  const rows = await db
    .select({ id: members.id })
    .from(members)
    .where(and(inArray(members.id, memberIds), isNotNull(members.optedOutAt)));
  return new Set(rows.map((r) => r.id));
}

export interface WelcomeMemory {
  /** Its last welcomes in voice, to anyone, newest first. */
  recent: string[];
  /** Its last welcomes to this person, newest first. */
  toGuest: string[];
  /** How many times it welcomed them over the last 12 h. */
  lately: number;
  /** The last time it welcomed them; null if never. */
  lastAt: Date | null;
}

export const RECENT_WELCOMES = 10;
const WELCOMES_TO_GUEST = 3;
const LATELY_MS = 12 * 60 * 60_000;

/** What it said lately in voice, and how often this person came by. */
export async function welcomeMemory(db: Database, memberId: string, now: Date): Promise<WelcomeMemory> {
  const recent = await db
    .select({ said: voiceWelcomes.said })
    .from(voiceWelcomes)
    .where(isNotNull(voiceWelcomes.said))
    .orderBy(desc(voiceWelcomes.createdAt))
    .limit(RECENT_WELCOMES);
  const theirs = await db
    .select({ said: voiceWelcomes.said, at: voiceWelcomes.createdAt })
    .from(voiceWelcomes)
    .where(eq(voiceWelcomes.memberId, memberId))
    .orderBy(desc(voiceWelcomes.createdAt))
    .limit(50);
  const since = now.getTime() - LATELY_MS;
  return {
    recent: recent.flatMap((r) => (r.said ? [r.said] : [])),
    toGuest: theirs.flatMap((r) => (r.said ? [r.said] : [])).slice(0, WELCOMES_TO_GUEST),
    lately: theirs.filter((r) => r.at.getTime() >= since).length,
    lastAt: theirs[0]?.at ?? null,
  };
}

export async function recordWelcomes(db: Database, rows: { memberId: string; factRef: string | null; said: string | null }[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(voiceWelcomes).values(rows);
}
