import { createHmac } from "node:crypto";
import { ANALYSIS_TIMING, groupConversations } from "@archive-9/core";
import { dmDecisions, type Database } from "@archive-9/db";
import { HUTS_MAX, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { canRead, type JournalViewer } from "./journal.ts";

/** A conversation without a silence began at most this long ago: past that, only its age would be wrong. */
const DAY_MS = 24 * 60 * 60_000;

/** A private conversation with the bot. */
export interface Dm {
  channel: string;
  /** The member it is with. */
  owner: string;
  /** They made their DMs private. */
  private: boolean;
}

/** May this player see whose it is and what is said there? The Journal's own rule. */
export const readsDm = (dm: Dm, viewer: JournalViewer): boolean =>
  canRead({ authorId: dm.owner, guildId: null, channelId: dm.channel, details: { private: dm.private } }, { viewer, open: new Set() });

/** What stands for an ID a player may not have: the same after a restart, and nobody can try IDs until one fits. */
export const codeOf = (secret: string, prefix: "p" | "d", id: string) => `${prefix}${createHmac("sha256", secret).update(`game-room:${id}`).digest("hex").slice(0, 16)}`;

/** What the Journal has of the DMs of the last day, a conversation each: cut by a silence, and by its member closing or opening their DMs. */
async function dmTalks(db: Database) {
  const rows = await dmDecisions(db, new Date(Date.now() - DAY_MS));
  return groupConversations(rows.map((r) => ({ ...r, channelId: `${r.channel} ${String(r.recorded)}`, createdAt: r.at })), ANALYSIS_TIMING.finishedAfterMs);
}

/**
 * The code of a conversation, from its first decision. Another for each conversation, and not the same for who may read it:
 * whose one is says nothing of the next, nor of this one once it is closed to them.
 */
const talkCode = (secret: string, firstId: string, seen: boolean) => codeOf(secret, "d", `${seen ? "read" : "sealed"}:${firstId}`);

/** The code of the conversation each of the last day's decisions is in. */
export async function dmRooms(db: Database, secret: string): Promise<Map<string, { seen: string; sealed: string }>> {
  return new Map((await dmTalks(db)).flatMap(([first, ...rest]) => {
    if (!first) return [];
    const codes = { seen: talkCode(secret, first.id, true), sealed: talkCode(secret, first.id, false) };
    return [first, ...rest].map((r) => [r.id, codes] as const);
  }));
}

/** The conversations under way, one hut each: not silent for longer than what ends a conversation for the analysis. The first to begin keep their hut until they end. */
export async function hutsNow(db: Database, viewer: JournalViewer, secret: string): Promise<WorldSnapshot["huts"]> {
  const now = Date.now();
  return (await dmTalks(db))
    .flatMap((list) => {
      const [first, last] = [list[0], list.at(-1)];
      if (!first || !last || now - last.at.getTime() > ANALYSIS_TIMING.finishedAfterMs) return [];
      const seen = readsDm({ channel: first.channel, owner: first.author, private: first.recorded || first.closed }, viewer);
      return [{ room: talkCode(secret, first.id, seen), memberId: seen && first.listed ? first.author : null, name: seen && !first.listed ? first.name : null, lastAt: last.at.toISOString() }];
    })
    .slice(0, HUTS_MAX);
}
