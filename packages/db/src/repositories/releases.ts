import { desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { deploySteps, releases, type ReleaseItem } from "../schema.ts";

export type Release = typeof releases.$inferSelect;

export async function latestReleases(db: Database, kind: "core" | "site" | "screen", limit = 2): Promise<Release[]> {
  return db.select().from(releases).where(eq(releases.kind, kind)).orderBy(desc(releases.createdAt)).limit(limit);
}

/** What the Versions page loads: the game's wall shows none it couldn't open there. */
const RELEASES_MAX = 500;

/** Every version of the three sides, newest first: the Versions page lists them all. */
export async function allReleases(db: Database, limit = RELEASES_MAX): Promise<Release[]> {
  return db.select().from(releases).orderBy(desc(releases.createdAt)).limit(limit);
}

/** The same list without its texts: how many changes each one has. */
export async function releaseSizes(db: Database) {
  const kinds = ["core", "site", "screen"] as const;
  return db
    .select({ kind: sql<(typeof kinds)[number]>`${releases.kind}`, label: releases.label, createdAt: releases.createdAt, changes: sql<number>`jsonb_array_length(${releases.items})` })
    .from(releases)
    .where(inArray(releases.kind, kinds))
    .orderBy(desc(releases.createdAt))
    .limit(RELEASES_MAX);
}

export async function saveRelease(
  db: Database,
  input: { kind: "core" | "site" | "screen"; label: string; sha: string; previousSha: string | null; comment: string | null; items: ReleaseItem[]; commits: { sha: string; title: string }[]; screenLines?: string[] },
): Promise<void> {
  await db.insert(releases).values(input).onConflictDoNothing();
}

/** Deployment steps are only for le direct, the minutes they happen: a month is plenty. */
export async function purgeDeploySteps(db: Database, before: Date): Promise<number> {
  const rows = await db.delete(deploySteps).where(lt(deploySteps.createdAt, before)).returning({ id: deploySteps.id });
  return rows.length;
}
