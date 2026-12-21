import type { MessageReactions, TranscriptFile, TranscriptMessage } from "@archive-9/core";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, max, min, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../client.ts";
import { botEvents, members, messages, profileFacts } from "../schema.ts";

export interface MessageInput {
  id: string;
  guildId: string | null;
  channelId: string;
  authorId: string;
  content: string;
  replyToId: string | null;
  mentionedIds: string[];
  createdAt: Date;
  reactions?: MessageReactions;
  /** Set on arrival for what the analysis must never read (what ARCHIVE-1 to 8 say). */
  analysedAt?: Date;
}

/** A stored message, ready for `formatTranscript`. */
export interface StoredMessage extends TranscriptMessage {
  /** Null for direct messages. */
  guildId: string | null;
  channelId: string;
  mentionedIds: string[];
  reactions: MessageReactions;
}

export async function saveMessage(db: Database, input: MessageInput): Promise<void> {
  await db.insert(messages).values(input).onConflictDoNothing();
}

/** Inserts messages that aren't stored yet and returns the IDs actually inserted. */
export async function insertMessages(db: Database, inputs: MessageInput[]): Promise<string[]> {
  const inserted: string[] = [];
  for (let start = 0; start < inputs.length; start += 500) {
    const rows = await db
      .insert(messages)
      .values(inputs.slice(start, start + 500))
      .onConflictDoNothing()
      .returning({ id: messages.id });
    inserted.push(...rows.map((row) => row.id));
  }
  return inserted;
}

export async function existingMessageIds(db: Database, ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (let start = 0; start < ids.length; start += 1_000) {
    const rows = await db
      .select({ id: messages.id })
      .from(messages)
      .where(inArray(messages.id, ids.slice(start, start + 1_000)));
    for (const row of rows) found.add(row.id);
  }
  return found;
}

export async function updateMessageContent(db: Database, id: string, content: string, editedAt: Date): Promise<void> {
  await db.update(messages).set({ content, editedAt }).where(eq(messages.id, id));
}

export async function setMessageReactions(db: Database, id: string, reactions: MessageReactions): Promise<void> {
  await db.update(messages).set({ reactions }).where(eq(messages.id, id));
}

/**
 * Deletes messages removed on Discord. A message a current fragment came from leaves a trace
 * in the journal first: the fragment stays, its source is gone.
 */
export async function deleteMessages(db: Database, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const gone = await db
    .select({ id: messages.id, authorId: messages.authorId, channelId: messages.channelId, guildId: messages.guildId, createdAt: messages.createdAt })
    .from(messages)
    .where(inArray(messages.id, ids));
  const facts = gone.length
    ? await db
        .select({ id: profileFacts.id, ref: profileFacts.ref, memberId: profileFacts.memberId, content: profileFacts.content, sources: profileFacts.sourceMessageIds })
        .from(profileFacts)
        .where(and(sql`${profileFacts.sourceMessageIds} && ${sql.param(gone.map((m) => m.id))}::text[]`, isNull(profileFacts.supersededBy), isNull(profileFacts.deletedAt)))
    : [];
  const events = gone.flatMap((m) => {
    const cited = facts.filter((f) => f.sources.includes(m.id));
    if (cited.length === 0) return [];
    return [{
      kind: "fragment_source_deleted",
      memberId: m.authorId,
      summary: cited.length > 1 ? `Un message à l'origine de ${String(cited.length)} fragments a été supprimé par son auteur` : "Un message à l'origine d'un fragment a été supprimé par son auteur",
      data: { messageId: m.id, channelId: m.channelId, writtenAt: m.createdAt.toISOString(), fragments: cited.map((f) => ({ id: f.id, ref: f.ref, memberId: f.memberId, content: f.content })) },
      private: m.guildId === null,
    }];
  });
  if (events.length) await db.insert(botEvents).values(events);
  await db.delete(messages).where(inArray(messages.id, ids));
}

const replied = alias(messages, "replied");
const repliedAuthor = alias(members, "replied_author");

async function selectStored(
  db: Database,
  selfId: string,
  where: SQL | undefined,
  order: "asc" | "desc",
  limit: number,
): Promise<StoredMessage[]> {
  const rows = await db
    .select({
      id: messages.id,
      guildId: messages.guildId,
      channelId: messages.channelId,
      authorId: messages.authorId,
      username: members.username,
      displayName: members.displayName,
      isBot: members.isBot,
      content: messages.content,
      replyToId: messages.replyToId,
      replyToAuthorId: replied.authorId,
      replyToUsername: repliedAuthor.username,
      replyToDisplayName: repliedAuthor.displayName,
      mentionedIds: messages.mentionedIds,
      reactions: messages.reactions,
      images: sql<string[] | null>`(select array_agg(i.description order by i.id) from message_images i where i.message_id = ${messages.id} and i.kind <> 'file' and i.description is not null)`,
      files: sql<TranscriptFile[] | null>`(select json_agg(json_build_object('id', i.id, 'name', coalesce(i.name, 'sans nom'), 'summary', i.description, 'problem', i.error) order by i.id) from message_images i where i.message_id = ${messages.id} and i.kind = 'file')`,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .innerJoin(members, eq(members.id, messages.authorId))
    .leftJoin(replied, eq(replied.id, messages.replyToId))
    .leftJoin(repliedAuthor, eq(repliedAuthor.id, replied.authorId))
    .where(where)
    .orderBy(order === "asc" ? asc(messages.createdAt) : desc(messages.createdAt))
    .limit(limit);
  const result = rows.map((row) => ({
    id: row.id,
    guildId: row.guildId,
    channelId: row.channelId,
    authorId: row.authorId,
    authorName: row.displayName ?? row.username,
    authorIsBot: row.isBot,
    isSelf: row.authorId === selfId,
    content: row.content,
    replyToId: row.replyToId,
    replyToAuthorName: row.replyToDisplayName ?? row.replyToUsername,
    replyToIsSelf: row.replyToAuthorId === selfId,
    mentionedIds: row.mentionedIds,
    reactions: row.reactions,
    images: row.images ?? [],
    files: row.files ?? [],
    createdAt: row.createdAt,
  }));
  return order === "desc" ? result.reverse() : result;
}

/** Last `limit` messages of a channel, oldest first. */
export async function recentMessages(db: Database, channelId: string, selfId: string, limit: number): Promise<StoredMessage[]> {
  return selectStored(db, selfId, eq(messages.channelId, channelId), "desc", limit);
}

/** A message and what followed it in its channel, oldest first. */
export async function messagesFrom(db: Database, channelId: string, selfId: string, from: Date, limit: number): Promise<StoredMessage[]> {
  return selectStored(db, selfId, and(eq(messages.channelId, channelId), gte(messages.createdAt, from)), "asc", limit);
}

/** Oldest messages not analysed yet, written before `before`. */
/** When the oldest archived message of a channel was written, or null when none is. */
export async function oldestMessageAt(db: Database, channelId: string): Promise<Date | null> {
  const [row] = await db.select({ at: min(messages.createdAt) }).from(messages).where(eq(messages.channelId, channelId));
  return row?.at ?? null;
}

/** How many of these messages still wait for the analysis. */
export async function stillPending(db: Database, ids: string[]): Promise<number> {
  let total = 0;
  for (let start = 0; start < ids.length; start += 1_000) {
    const [row] = await db
      .select({ n: count() })
      .from(messages)
      .where(and(inArray(messages.id, ids.slice(start, start + 1_000)), isNull(messages.analysedAt)));
    total += row?.n ?? 0;
  }
  return total;
}

export async function pendingMessages(db: Database, selfId: string, before: Date, limit: number): Promise<StoredMessage[]> {
  return selectStored(db, selfId, and(isNull(messages.analysedAt), lt(messages.createdAt, before)), "asc", limit);
}

/** Already analysed messages of a channel between `since` and `before`, to show how a conversation started. */
export async function contextBefore(
  db: Database,
  selfId: string,
  channelId: string,
  window: { since: Date; before: Date },
  limit: number,
): Promise<StoredMessage[]> {
  return selectStored(
    db,
    selfId,
    and(
      eq(messages.channelId, channelId),
      isNotNull(messages.analysedAt),
      gte(messages.createdAt, window.since),
      lt(messages.createdAt, window.before),
    ),
    "desc",
    limit,
  );
}

/**
 * What a member said recently outside `excludeIds`, and ARCHIVE-9's replies to them, oldest
 * first. Gives the bot a short memory across channels and DMs before the analysis runs.
 */
export async function recentWithMember(
  db: Database,
  selfId: string,
  memberId: string,
  options: { since: Date; excludeIds: string[]; limit: number },
): Promise<StoredMessage[]> {
  return selectStored(
    db,
    selfId,
    and(
      gte(messages.createdAt, options.since),
      options.excludeIds.length > 0 ? notInArray(messages.id, options.excludeIds) : undefined,
      or(eq(messages.authorId, memberId), and(eq(messages.authorId, selfId), eq(replied.authorId, memberId))),
    ),
    "desc",
    options.limit,
  );
}

/** Messages written since `since`, oldest first. */
export async function messagesSince(db: Database, selfId: string, since: Date, limit: number): Promise<StoredMessage[]> {
  return selectStored(db, selfId, gte(messages.createdAt, since), "asc", limit);
}

/** When the oldest message still waiting for the analysis was written. */
export async function oldestPendingAt(db: Database): Promise<Date | null> {
  const [oldest] = await db.select({ at: min(messages.createdAt) }).from(messages).where(isNull(messages.analysedAt));
  return oldest?.at ?? null;
}

/** How many messages of a channel the analysis hasn't read yet. */
export async function pendingInChannel(db: Database, channelId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(messages).where(and(eq(messages.channelId, channelId), isNull(messages.analysedAt)));
  return row?.n ?? 0;
}

/** The one of these channels where a human wrote last, or null. */
export async function liveliestChannel(db: Database, channelIds: string[]): Promise<string | null> {
  if (channelIds.length === 0) return null;
  const [row] = await db
    .select({ id: messages.channelId })
    .from(messages)
    .innerJoin(members, eq(members.id, messages.authorId))
    .where(and(inArray(messages.channelId, channelIds), eq(members.isBot, false)))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return row?.id ?? null;
}

export async function markAnalysed(db: Database, ids: string[]): Promise<void> {
  for (let start = 0; start < ids.length; start += 1_000) {
    await db
      .update(messages)
      .set({ analysedAt: new Date() })
      .where(inArray(messages.id, ids.slice(start, start + 1_000)));
  }
}

/** Deletes raw messages older than `before`, except those a fragment or a relation change cites. */
export async function purgeMessages(db: Database, before: Date): Promise<number> {
  const rows = await db
    .delete(messages)
    .where(
      and(
        lt(messages.createdAt, before),
        sql`not exists (select 1 from profile_facts f where f.source_message_ids @> array[${messages.id}])`,
        sql`not exists (select 1 from relationship_events e where e.source_message_id = ${messages.id})`,
      ),
    )
    .returning({ id: messages.id });
  return rows.length;
}

export async function lastMessageAt(db: Database, channelId: string, authorId: string): Promise<Date | null> {
  const [row] = await db
    .select({ at: max(messages.createdAt) })
    .from(messages)
    .where(and(eq(messages.channelId, channelId), eq(messages.authorId, authorId)));
  return row?.at ?? null;
}
