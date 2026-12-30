import { createHmac } from "node:crypto";
import { ANALYSIS_TIMING, groupConversations } from "@archive-9/core";
import { dmActivity, readBotStateKey, type Database } from "@archive-9/db";
import { HUTS_MAX, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { canRead, type JournalViewer } from "./journal.ts";

/** A conversation without a silence began at most this long ago: past that, only its age would be wrong. */
const DAY_MS = 24 * 60 * 60_000;

/** A private conversation with the bot. */
export interface Dm {
  channel: string;
  /** The member it is with, null when nobody can tell: nobody reads it then. */
  owner: string | null;
  /** They made their DMs private. */
  private: boolean;
}

/** May this player see whose it is and what is said there? The Journal's own rule. */
export const readsDm = (dm: Dm, viewer: JournalViewer): boolean =>
  dm.owner !== null && canRead({ authorId: dm.owner, guildId: null, channelId: dm.channel, details: { private: dm.private } }, { viewer, open: new Set() });

/** What stands for an ID a player may not have: the same after a restart, and nobody can try IDs until one fits. */
export const codeOf = (secret: string, prefix: "p" | "d", id: string) => `${prefix}${createHmac("sha256", secret).update(`game-room:${id}`).digest("hex").slice(0, 16)}`;

/** The conversations under way, one hut each: not silent for longer than what ends a conversation for the analysis. The first to begin keep their hut until they end. */
export async function hutsNow(db: Database, viewer: JournalViewer, secret: string): Promise<WorldSnapshot["huts"]> {
  const now = Date.now();
  const [rows, jobs] = await Promise.all([dmActivity(db, new Date(now - DAY_MS)), readBotStateKey<{ selfId?: string }>(db, "jobs")]);
  return groupConversations(rows.map((r) => ({ ...r, channelId: r.channel, createdAt: r.at })), ANALYSIS_TIMING.finishedAfterMs)
    .flatMap((list) => {
      const [last, them] = [list.at(-1), list.find((r) => r.author !== jobs?.selfId)];
      if (!last || !them || now - last.at.getTime() > ANALYSIS_TIMING.finishedAfterMs) return [];
      const seen = readsDm({ channel: them.channel, owner: them.author, private: list.some((r) => r.private) }, viewer);
      return [{ room: codeOf(secret, "d", them.channel), memberId: seen && them.listed ? them.author : null, name: seen && !them.listed ? them.name : null, lastAt: last.at.toISOString() }];
    })
    .slice(0, HUTS_MAX);
}
