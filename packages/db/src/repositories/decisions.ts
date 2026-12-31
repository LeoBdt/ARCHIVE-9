import type { Database } from "../client.ts";
import { decisions, type DecisionDetails } from "../schema.ts";
import { dmPrivateIds } from "./fragments.ts";

export interface DecisionInput {
  runId?: string | null;
  messageId: string;
  channelId: string;
  channelName?: string | null;
  guildId: string | null;
  authorId: string;
  /** unit: one of ARCHIVE-1 to 8 answered for itself (`details.unit`), not ARCHIVE-9. */
  outcome: "ignored" | "silent" | "replied" | "reacted" | "offline" | "unit";
  reason?: string | null;
  addressed?: boolean;
  inAgents?: boolean;
  interest?: number | null;
  content?: string | null;
  details?: DecisionDetails | null;
  /** Known to be said in a private DM. A DM is checked again when recorded, so no caller can forget it. */
  private?: boolean;
}

export async function recordDecision(db: Database, input: DecisionInput): Promise<void> {
  const { private: known = false, ...row } = input;
  const closed = known || (row.guildId === null && (await dmPrivateIds(db, [row.authorId])).has(row.authorId));
  await db.insert(decisions).values({ ...row, content: row.content ?? null, details: closed ? { ...row.details, private: true } : row.details });
}
