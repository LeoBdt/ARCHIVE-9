import { desc, eq, lt } from "drizzle-orm";
import type { Database } from "../client.ts";
import { deploySteps, releases, type ReleaseItem } from "../schema.ts";

export type Release = typeof releases.$inferSelect;

export async function latestReleases(db: Database, kind: "core" | "site" | "screen", limit = 2): Promise<Release[]> {
  return db.select().from(releases).where(eq(releases.kind, kind)).orderBy(desc(releases.createdAt)).limit(limit);
}

/** Every version of the three sides, newest first: the Versions page lists them all. */
export async function allReleases(db: Database, limit = 500): Promise<Release[]> {
  return db.select().from(releases).orderBy(desc(releases.createdAt)).limit(limit);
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
