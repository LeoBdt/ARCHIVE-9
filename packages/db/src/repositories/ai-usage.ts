import type { AiCallStatus, AiTask, CostSource } from "@archive-9/core";
import { and, arrayContains, asc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { aiExchanges, aiUsage, type ExchangeStep } from "../schema.ts";

export interface AiUsageInput {
  runId: string;
  task: AiTask;
  provider: string;
  model: string;
  upstreamProvider: string | null;
  /** The model a router really used, when it differs from `model`. */
  servedModel?: string | null;
  fallbackReason: string | null;
  inputTokens: number;
  cachedInputTokens?: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number | null;
  costSource?: CostSource | null;
  /** What a Token Pass call is worth at the public price, and what it took from the subscription. */
  passUsd?: number | null;
  passDebitUsd?: number | null;
  /** OpenRouter's ids for the call: its exact cost is asked for afterwards. */
  generationIds?: string[];
  durationMs: number;
  status: AiCallStatus;
  error: string | null;
  /** Triage reason, or tools called by a reply. */
  detail?: string | null;
  replyMessageIds?: string[];
  version?: string | null;
  /** What the model received and gave back, kept beside the call. */
  exchange?: { request: unknown; steps: ExchangeStep[]; errorBody: string | null } | null;
}

let runningVersion: string | null = null;

/** The version running in this process, written on every call that doesn't name one. */
export function setUsageVersion(version: string): void {
  runningVersion = version;
}

export async function recordAiUsage(db: Database, rows: AiUsageInput[]): Promise<void> {
  if (rows.length === 0) return;
  const inserted = await db
    .insert(aiUsage)
    .values(rows.map((r) => ({ ...r, exchange: undefined, version: r.version ?? runningVersion })))
    .returning({ id: aiUsage.id });
  const exchanges = rows.flatMap((r, i) => {
    const id = inserted[i]?.id;
    return id && r.exchange ? [{ usageId: id, request: r.exchange.request ?? null, steps: r.exchange.steps, errorBody: r.exchange.errorBody }] : [];
  });
  if (exchanges.length > 0) await db.insert(aiExchanges).values(exchanges);
}

/** What the model received and gave back for these calls. */
export async function exchangesFor(db: Database, usageIds: string[]) {
  if (usageIds.length === 0) return [];
  return db.select().from(aiExchanges).where(inArray(aiExchanges.usageId, usageIds));
}

/** Every AI call of the run that produced this Discord message (triage and reply). */
export async function runForMessage(db: Database, messageId: string) {
  const [match] = await db
    .select({ runId: aiUsage.runId })
    .from(aiUsage)
    .where(arrayContains(aiUsage.replyMessageIds, [messageId]))
    .limit(1);
  if (!match) return [];
  return db.select().from(aiUsage).where(eq(aiUsage.runId, match.runId)).orderBy(asc(aiUsage.createdAt));
}

/** Money spent on these tasks since `since`, in USD. */
export async function aiCostSince(db: Database, tasks: AiTask[], since: Date): Promise<number> {
  const [row] = await db
    .select({ cost: sql<string | null>`sum(${aiUsage.costUsd})` })
    .from(aiUsage)
    .where(and(inArray(aiUsage.task, tasks), gte(aiUsage.createdAt, since)));
  return Number(row?.cost ?? 0);
}

/** Every call since then, without what was said: whose it is, how it went, what it cost. */
export async function callsSince(db: Database, since: Date) {
  return db
    .select({ task: aiUsage.task, detail: aiUsage.detail, status: aiUsage.status, costUsd: aiUsage.costUsd, createdAt: aiUsage.createdAt })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, since))
    .orderBy(aiUsage.createdAt);
}

/** How many of these tasks' calls the Token Pass answered since then. */
export async function passCallsSince(db: Database, tasks: AiTask[], since: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(aiUsage)
    .where(and(inArray(aiUsage.task, tasks), gte(aiUsage.createdAt, since), eq(aiUsage.provider, "gateway"), eq(aiUsage.status, "ok")));
  return row?.n ?? 0;
}

/** How long the analysis takes per token sent, from its answered calls since then; null without any. */
export async function analysisPace(db: Database, since: Date): Promise<number | null> {
  const [row] = await db
    .select({ pace: sql<number | null>`sum(${aiUsage.durationMs})::float8 / nullif(sum(${aiUsage.inputTokens}), 0)` })
    .from(aiUsage)
    .where(and(eq(aiUsage.task, "analysis"), eq(aiUsage.status, "ok"), gte(aiUsage.createdAt, since)));
  return row?.pace ?? null;
}
