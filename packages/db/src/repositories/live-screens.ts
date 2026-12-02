import { desc, eq, sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import type { Database } from "../client.ts";
import { members, screenKeys } from "../schema.ts";

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** A new kiosk key for a member. The key itself is returned once and never stored. */
export async function createScreenKey(db: Database, memberId: string): Promise<{ id: string; key: string }> {
  const key = randomBytes(24).toString("base64url");
  const [row] = await db.insert(screenKeys).values({ memberId, keyHash: hashKey(key), hint: key.slice(0, 4) }).returning({ id: screenKeys.id });
  if (!row) throw new Error("screen key not saved");
  return { id: row.id, key };
}

/** Who a kiosk key belongs to, or null for an unknown or revoked one. Marks it as used. */
export async function screenKeyOwner(db: Database, key: string): Promise<string | null> {
  if (!/^[\w-]{16,64}$/.test(key)) return null;
  const [row] = await db
    .update(screenKeys)
    .set({ lastUsedAt: sql`now()` })
    .where(eq(screenKeys.keyHash, hashKey(key)))
    .returning({ memberId: screenKeys.memberId });
  return row?.memberId ?? null;
}

export interface ScreenKeyRow {
  id: string;
  memberId: string;
  name: string;
  hint: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export async function listScreenKeys(db: Database): Promise<ScreenKeyRow[]> {
  return db
    .select({
      id: screenKeys.id,
      memberId: screenKeys.memberId,
      name: sql<string>`coalesce(${members.displayName}, ${members.username})`,
      hint: screenKeys.hint,
      createdAt: screenKeys.createdAt,
      lastUsedAt: screenKeys.lastUsedAt,
    })
    .from(screenKeys)
    .innerJoin(members, eq(members.id, screenKeys.memberId))
    .orderBy(desc(screenKeys.createdAt));
}

/** Pages already signed in with it keep their cookie, but it no longer opens anything. */
export async function revokeScreenKey(db: Database, id: string): Promise<boolean> {
  const rows = await db.delete(screenKeys).where(eq(screenKeys.id, id)).returning({ id: screenKeys.id });
  return rows.length > 0;
}
