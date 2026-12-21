import type { Database } from "../client.ts";
import { decisions, type DecisionDetails } from "../schema.ts";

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
}

export async function recordDecision(db: Database, input: DecisionInput): Promise<void> {
  await db.insert(decisions).values({ ...input, content: input.content ?? null });
}
