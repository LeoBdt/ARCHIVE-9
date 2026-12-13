import { and, desc, eq, sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import type { Database } from "../client.ts";
import { members, screenKeys, type ScreenOverrides } from "../schema.ts";

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** A new kiosk key for a member, for the screen called `name`. The key itself is returned once and never stored. */
export async function createScreenKey(db: Database, memberId: string, name: string): Promise<{ id: string; key: string }> {
  const key = randomBytes(24).toString("base64url");
  const [row] = await db.insert(screenKeys).values({ memberId, keyHash: hashKey(key), hint: key.slice(0, 4), name }).returning({ id: screenKeys.id });
  if (!row) throw new Error("screen key not saved");
  return { id: row.id, key };
}

/**
 * The key and who it belongs to, or null for an unknown or revoked one. Marks it as used, at most
 * every 10 minutes: each rewrite leaves a dead row until the vacuum passes.
 */
export async function screenKeyOwner(db: Database, key: string): Promise<{ id: string; memberId: string } | null> {
  if (!/^[\w-]{16,64}$/.test(key)) return null;
  const owner = { id: screenKeys.id, memberId: screenKeys.memberId };
  const [touched] = await db
    .update(screenKeys)
    .set({ lastUsedAt: sql`now()` })
    .where(and(eq(screenKeys.keyHash, hashKey(key)), sql`(${screenKeys.lastUsedAt} is null or ${screenKeys.lastUsedAt} < now() - interval '10 minutes')`))
    .returning(owner);
  if (touched) return touched;
  const [row] = await db.select(owner).from(screenKeys).where(eq(screenKeys.keyHash, hashKey(key)));
  return row ?? null;
}

export interface ScreenKeyRow {
  id: string;
  memberId: string;
  /** The member it belongs to. */
  owner: string;
  /** The screen's name in Admin. */
  name: string;
  settings: ScreenOverrides;
  hint: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export async function listScreenKeys(db: Database): Promise<ScreenKeyRow[]> {
  return db
    .select({
      id: screenKeys.id,
      memberId: screenKeys.memberId,
      owner: sql<string>`coalesce(${members.displayName}, ${members.username})`,
      name: screenKeys.name,
      settings: screenKeys.settings,
      hint: screenKeys.hint,
      createdAt: screenKeys.createdAt,
      lastUsedAt: screenKeys.lastUsedAt,
    })
    .from(screenKeys)
    .innerJoin(members, eq(members.id, screenKeys.memberId))
    .orderBy(desc(screenKeys.createdAt));
}

/** Pages already signed in with it keep their cookie, but it no longer opens anything. Gives the screen's name back. */
export async function revokeScreenKey(db: Database, id: string): Promise<string | null> {
  const [row] = await db.delete(screenKeys).where(eq(screenKeys.id, id)).returning({ name: screenKeys.name });
  return row?.name ?? null;
}

/** Renames a key's screen, or sets what it changes from the general settings. */
export async function updateScreenKey(db: Database, id: string, change: { name?: string; settings?: ScreenOverrides }): Promise<boolean> {
  if (change.name === undefined && change.settings === undefined) return false;
  const rows = await db.update(screenKeys).set(change).where(eq(screenKeys.id, id)).returning({ id: screenKeys.id });
  return rows.length > 0;
}
