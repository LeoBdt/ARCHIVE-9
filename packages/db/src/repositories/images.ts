import type { TranscriptFile } from "@archive-9/core";
import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { messageImages, messages } from "../schema.ts";

export interface ImageInput {
  id: string;
  messageId: string;
  url: string;
  kind: "image" | "gif" | "embed" | "file";
  name: string | null;
  /** Known on arrival (too heavy, audio…): it is stored as already looked at, never fetched. */
  error?: string | null;
}

/** Stores the images and files of a message; those known to be unreadable are closed right away. */
export async function saveImages(db: Database, images: ImageInput[]): Promise<void> {
  if (images.length === 0) return;
  const rows = images.map(({ error, ...image }) => ({ ...image, error: error ?? null, describedAt: error ? new Date() : null }));
  await db.insert(messageImages).values(rows).onConflictDoNothing();
}

export interface PendingImage {
  id: string;
  messageId: string;
  url: string;
  kind: string;
  name: string | null;
  content: string;
}

/** Images and files not looked at yet, among these messages or a channel's recent ones. */
export async function pendingImages(db: Database, where: { messageIds?: string[]; channelId?: string; since?: Date }, limit: number): Promise<PendingImage[]> {
  if (where.messageIds?.length === 0) return [];
  return db
    .select({ id: messageImages.id, messageId: messageImages.messageId, url: messageImages.url, kind: messageImages.kind, name: messageImages.name, content: messages.content })
    .from(messageImages)
    .innerJoin(messages, eq(messages.id, messageImages.messageId))
    .where(
      and(
        isNull(messageImages.describedAt),
        where.messageIds ? inArray(messageImages.messageId, where.messageIds) : undefined,
        where.channelId ? eq(messages.channelId, where.channelId) : undefined,
        where.since ? gte(messages.createdAt, where.since) : undefined,
      ),
    )
    .orderBy(asc(messages.createdAt))
    .limit(limit);
}

/** What it understood of an image or a file, or why it couldn't (never retried). */
export async function saveImageDescription(db: Database, id: string, result: { description: string | null; model: string | null; error: string | null }): Promise<void> {
  await db
    .update(messageImages)
    .set({ ...result, describedAt: sql`now()` })
    .where(eq(messageImages.id, id));
}

/** Images and files by message, for transcripts built outside the database (DMs read from Discord). */
export async function attachmentsByMessage(db: Database, messageIds: string[]): Promise<Map<string, { images: string[]; files: TranscriptFile[] }>> {
  const result = new Map<string, { images: string[]; files: TranscriptFile[] }>();
  if (messageIds.length === 0) return result;
  const rows = await db
    .select({ id: messageImages.id, messageId: messageImages.messageId, kind: messageImages.kind, name: messageImages.name, description: messageImages.description, error: messageImages.error })
    .from(messageImages)
    .where(inArray(messageImages.messageId, messageIds))
    .orderBy(asc(messageImages.id));
  for (const row of rows) {
    const entry = result.get(row.messageId) ?? { images: [], files: [] };
    if (row.kind === "file") entry.files.push({ id: row.id, name: row.name ?? "sans nom", summary: row.description, problem: row.error });
    else if (row.description) entry.images.push(row.description);
    result.set(row.messageId, entry);
  }
  return result;
}
