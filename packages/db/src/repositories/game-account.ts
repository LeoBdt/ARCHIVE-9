import { and, asc, eq } from "drizzle-orm";
import type { Database } from "../client.ts";
import { PIECE, type SavedGame } from "../game-store.ts";
import { gameDiscoveries, gameItems, gamePlayers } from "../schema.ts";

// The game's accounts as the site reads them. The game's server writes them (game-store.ts).

/** Null when they never played. */
export async function readGameAccount(db: Database, memberId: string): Promise<SavedGame | null> {
  const [player] = await db.select().from(gamePlayers).where(eq(gamePlayers.memberId, memberId));
  if (!player) return null;
  const found = await db.select({ kind: gameDiscoveries.kind, id: gameDiscoveries.placeId, at: gameDiscoveries.foundAt }).from(gameDiscoveries).where(eq(gameDiscoveries.memberId, memberId)).orderBy(asc(gameDiscoveries.foundAt));
  const owned = await db.select({ id: gameItems.itemId }).from(gameItems).where(and(eq(gameItems.memberId, memberId), eq(gameItems.kind, PIECE)));
  const { look, pet, options, notes, pose } = player;
  return { found, owned: owned.map((o) => o.id), look, pet, options, notes, pose };
}

/** Everyone who came into the game at least once. */
export async function gamePlayerIds(db: Database): Promise<Set<string>> {
  return new Set((await db.select({ id: gamePlayers.memberId }).from(gamePlayers)).map((p) => p.id));
}
