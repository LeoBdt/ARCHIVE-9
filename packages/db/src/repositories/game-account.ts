import { and, asc, desc, eq, inArray, isNull, notLike, or } from "drizzle-orm";
import type { Database } from "../client.ts";
import { ownedBy, type SavedGame } from "../game-store.ts";
import { gameDiscoveries, gameItems, gamePlayers, members } from "../schema.ts";

// The game's accounts as the site reads them. The game's server writes them (game-store.ts).

/** Null when they never played. */
export async function readGameAccount(db: Database, memberId: string): Promise<SavedGame | null> {
  const [player] = await db.select().from(gamePlayers).where(eq(gamePlayers.memberId, memberId));
  if (!player) return null;
  const found = await db.select({ kind: gameDiscoveries.kind, id: gameDiscoveries.placeId, at: gameDiscoveries.foundAt }).from(gameDiscoveries).where(eq(gameDiscoveries.memberId, memberId)).orderBy(asc(gameDiscoveries.foundAt));
  const items = await db.select({ kind: gameItems.kind, id: gameItems.itemId }).from(gameItems).where(eq(gameItems.memberId, memberId)).orderBy(asc(gameItems.gotAt));
  const { look, pet, options, notes, pose } = player;
  return { found, ...ownedBy(items), look, pet, options, notes, pose };
}

/** Everyone who came into the game at least once. */
export async function gamePlayerIds(db: Database): Promise<Set<string>> {
  return new Set((await db.select({ id: gamePlayers.memberId }).from(gamePlayers)).map((p) => p.id));
}

/** What the guest book says of one find: a secret's name is a hint, so it stays here. */
export type Discovery = { memberId: string; kind: "zone" | "sub"; id: string } | { memberId: string; kind: "secret" };

/** The last lands, places and secrets found by these people, newest first. A channel's house only shows while its channel is among `channels`. */
export async function lastDiscoveries(db: Database, people: readonly string[], channels: readonly string[], count: number): Promise<Discovery[]> {
  const rows = await db
    .select({ memberId: gameDiscoveries.memberId, kind: gameDiscoveries.kind, id: gameDiscoveries.placeId })
    .from(gameDiscoveries)
    .innerJoin(members, and(eq(members.id, gameDiscoveries.memberId), isNull(members.optedOutAt)))
    .where(
      and(
        inArray(gameDiscoveries.memberId, [...people]),
        inArray(gameDiscoveries.kind, ["zone", "sub", "secret"]),
        or(notLike(gameDiscoveries.placeId, "salon-%"), inArray(gameDiscoveries.placeId, channels.map((id) => `salon-${id}`))),
      ),
    )
    // A place and its land are found in the same step: always in the same order.
    .orderBy(desc(gameDiscoveries.foundAt), asc(gameDiscoveries.kind), asc(gameDiscoveries.placeId))
    .limit(count);
  return rows.map(({ memberId, kind, id }) => (kind === "secret" ? { memberId, kind } : { memberId, kind: kind as "zone" | "sub", id }));
}
