import type { AiTask } from "@archive-9/core";
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { botEvents, botState } from "../schema.ts";
import { aiCostSince } from "./ai-usage.ts";

/** What the journal can show besides decisions and model calls. */
export const BOT_EVENT_KINDS = [
  "restart",
  "error",
  "budget",
  "status",
  "bio",
  "avatar",
  "fragment_source_deleted",
  "access",
  "screen_command",
  "voice",
  "command",
  "site_login",
  "note_answer",
  "catch_up",
  "tidy",
  "costs",
  "unit_order",
  "unit_meeting",
  "unit_note",
] as const;

export type BotEventKind = (typeof BOT_EVENT_KINDS)[number];

export interface BotEventInput {
  kind: BotEventKind;
  /** Never a name: the site puts it back from `memberId`, and /oublie-moi only clears that. */
  summary: string;
  memberId?: string | null;
  data?: Record<string, unknown>;
  adminOnly?: boolean;
  private?: boolean;
  /** When it happened, if not now (a return to the Token Pass, noticed at the next check). */
  at?: Date;
}

export async function recordEvent(db: Pick<Database, "insert">, input: BotEventInput): Promise<void> {
  await db.insert(botEvents).values({
    kind: input.kind,
    summary: input.summary,
    memberId: input.memberId ?? null,
    data: input.data ?? {},
    adminOnly: input.adminOnly ?? false,
    private: input.private ?? false,
    ...(input.at ? { createdAt: input.at } : {}),
  });
}

/** Events, latest first. */
export async function listEvents(db: Database, options: { kinds?: BotEventKind[]; before?: Date; limit?: number } = {}) {
  return db
    .select()
    .from(botEvents)
    .where(and(options.kinds?.length ? inArray(botEvents.kind, options.kinds) : undefined, options.before ? lt(botEvents.createdAt, options.before) : undefined))
    .orderBy(desc(botEvents.createdAt))
    .limit(options.limit ?? 50);
}

/** What the bot holds in memory, for « En attente ». Every write tells the site. */
export async function writeBotState(db: Pick<Database, "insert">, key: string, value: unknown): Promise<void> {
  await db
    .insert(botState)
    .values({ key, value })
    .onConflictDoUpdate({ target: botState.key, set: { value, updatedAt: new Date() } });
}

/** True when a catch-up already ran in this channel: it happens once, when the channel opens. */
export async function caughtUp(db: Database, channelId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: botEvents.id })
    .from(botEvents)
    .where(and(eq(botEvents.kind, "catch_up"), sql`${botEvents.data}->>'channelId' = ${channelId}`))
    .limit(1);
  return row !== undefined;
}

export async function readBotStateKey<T>(db: Pick<Database, "select">, key: string): Promise<T | null> {
  const [row] = await db.select({ value: botState.value }).from(botState).where(eq(botState.key, key));
  return (row?.value as T | undefined) ?? null;
}

export async function readBotState(db: Database): Promise<Record<string, { value: unknown; updatedAt: Date }>> {
  const rows = await db.select().from(botState);
  return Object.fromEntries(rows.map((r) => [r.key, { value: r.value, updatedAt: r.updatedAt }]));
}

const DAY_MS = 24 * 60 * 60_000;

/** Writes « budget reached » once per budget and per 24 hours, whoever notices first. */
export async function noteBudgetReached(db: Database, task: AiTask, spent: number, cap: number): Promise<void> {
  const [already] = await db
    .select({ id: botEvents.id })
    .from(botEvents)
    .where(and(eq(botEvents.kind, "budget"), sql`${botEvents.data}->>'task' = ${task}`, gte(botEvents.createdAt, new Date(Date.now() - DAY_MS))))
    .limit(1);
  if (already) return;
  await recordEvent(db, { kind: "budget", summary: `Budget du jour atteint : ${task}`, data: { task, spent, cap } });
}

/** True when the day's budget of this task is spent, noting it in the journal the first time. */
export async function budgetSpent(db: Database, task: AiTask, cap: number): Promise<boolean> {
  const spent = await aiCostSince(db, [task], new Date(Date.now() - DAY_MS));
  if (spent < cap) return false;
  await noteBudgetReached(db, task, spent, cap);
  return true;
}
