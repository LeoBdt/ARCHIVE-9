import type { FactNature } from "@archive-9/core";
import { and, gte, inArray, sql } from "drizzle-orm";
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
}

/**
 * Fragments it may read aloud to welcome these people: learned only from messages still
 * there in public channels (never a DM), about members who are archived and keep their DMs
 * open, fairly sure, and never read to them before.
 */
export async function welcomeFragments(db: Database, memberIds: string[], publicChannelIds: string[]): Promise<WelcomeFragment[]> {
  if (memberIds.length === 0 || publicChannelIds.length === 0) return [];
  const ids = sql.join(memberIds.map((id) => sql`${id}`), sql`, `);
  const channels = sql.join(publicChannelIds.map((id) => sql`${id}`), sql`, `);
  const rows = await db.execute<{ member_id: string; ref: string; category: string; nature: FactNature; confidence: number; content: string; reported_by_name: string | null }>(sql`
    select f.member_id, f.ref, f.category, f.nature, f.confidence, f.content, coalesce(r.display_name, r.username) as reported_by_name
    from profile_facts f
    join members m on m.id = f.member_id
      and m.opted_out_at is null and m.dm_private_at is null and not m.is_bot and not m.is_server
    left join members r on r.id = f.reported_by
    where f.member_id in (${ids})
      and f.superseded_by is null and f.deleted_at is null
      and f.confidence >= 0.5
      and cardinality(f.source_message_ids) > 0
      and not exists (
        select 1 from unnest(f.source_message_ids) s(id)
        left join messages msg on msg.id = s.id
        where msg.id is null or msg.guild_id is null or msg.channel_id not in (${channels})
      )
      and not exists (select 1 from voice_welcomes w where w.member_id = f.member_id and w.fact_ref = f.ref)`);
  return rows.map((r) => ({
    memberId: r.member_id,
    ref: r.ref,
    category: r.category,
    nature: r.nature,
    confidence: r.confidence,
    content: r.content,
    reportedByName: r.reported_by_name,
  }));
}

/**
 * Who gets no welcome at all (opted out: no more replies either), and whose dossier stays
 * out of it (DMs kept private, or a bot).
 */
export async function welcomeLimits(db: Database, memberIds: string[]): Promise<{ skip: Set<string>; plain: Set<string> }> {
  if (memberIds.length === 0) return { skip: new Set(), plain: new Set() };
  const rows = await db
    .select({ id: members.id, optedOut: sql<boolean>`${members.optedOutAt} is not null`, plain: sql<boolean>`(${members.dmPrivateAt} is not null or ${members.isBot})` })
    .from(members)
    .where(inArray(members.id, memberIds));
  return { skip: new Set(rows.filter((r) => r.optedOut).map((r) => r.id)), plain: new Set(rows.filter((r) => r.plain).map((r) => r.id)) };
}

/** Those it welcomed since then, so a restart doesn't welcome them again. */
export async function welcomedSince(db: Database, memberIds: string[], since: Date): Promise<Set<string>> {
  if (memberIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ id: voiceWelcomes.memberId })
    .from(voiceWelcomes)
    .where(and(inArray(voiceWelcomes.memberId, memberIds), gte(voiceWelcomes.createdAt, since)));
  return new Set(rows.map((r) => r.id));
}

export async function recordWelcomes(db: Database, rows: { memberId: string; factRef: string | null }[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(voiceWelcomes).values(rows);
}
