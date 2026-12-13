import type { Database } from "../client.ts";
import { caughtUp } from "./events.ts";
import { oldestMessageAt } from "./messages.ts";

/** At most this many messages read back in one channel. */
export const CATCHUP_MAX = 1_000;
/** A channel counts as just opened while its oldest archived message is younger than this. */
export const CATCHUP_FRESH_DAYS = 7;

export type CatchUpRefusal = "not_listened" | "already" | "not_fresh";

/** Why this channel can't be caught up, or null: listened, just opened, never caught up. Shared by the bot and the site. */
export async function catchUpRefusal(db: Database, channelId: string, listened: readonly string[]): Promise<CatchUpRefusal | null> {
  if (!listened.includes(channelId)) return "not_listened";
  if (await caughtUp(db, channelId)) return "already";
  const oldest = await oldestMessageAt(db, channelId);
  if (oldest && oldest.getTime() < Date.now() - CATCHUP_FRESH_DAYS * 24 * 60 * 60_000) return "not_fresh";
  return null;
}
