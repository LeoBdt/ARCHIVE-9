import type { ChannelMessage } from "./conversations.ts";

const MINUTE = 60_000;

/**
 * When pending conversations are read. Measured on 4 weeks of prod (lot 26): 90 % of the
 * gaps between two messages of a channel are under 15 minutes and 89 % under 10.
 */
export const ANALYSIS_TIMING = {
  /** A conversation is over after this much silence in its channel. */
  finishedAfterMs: 15 * MINUTE,
  /** A conversation that never stops is analysed anyway once its oldest pending message is this old. */
  maxWaitMs: 60 * MINUTE,
  /** The last messages of an ongoing conversation are left for later. */
  settleMs: 10 * MINUTE,
  /** An ongoing conversation that weighs a whole packet is read without waiting for its end. */
  fullTokens: 8_000,
};

export type AnalysisTiming = typeof ANALYSIS_TIMING;

/** Message text past this is cut in the analysis prompt; the header line adds about this much. */
export const ANALYSIS_MESSAGE_CHARS = { max: 600, header: 70 };

/** Rough weight of a message in the analysis prompt: French runs about 3 characters a token. */
export function messageTokens(message: { content: string }): number {
  return Math.ceil((Math.min(message.content.length, ANALYSIS_MESSAGE_CHARS.max) + ANALYSIS_MESSAGE_CHARS.header) / 3);
}

/**
 * Why a conversation is read:
 * - done: nobody wrote for 15 minutes, read whole;
 * - long: its oldest pending message is an hour old, its settled part is read;
 * - full: it weighs a packet, its settled part is read;
 * - reflection, catchup, order: a reflection, a catch-up of its channel, or an admin's order to read it, pulls in its settled part.
 */
export type ReadRule = "done" | "long" | "full" | "reflection" | "catchup" | "order";

/** Pulls in the settled part of ongoing conversations: all of them, or those of one channel. */
export interface Pull {
  rule: "reflection" | "catchup" | "order";
  channelId?: string;
}

export interface Decision<T> {
  /** Null: not read now. */
  rule: ReadRule | null;
  /** The messages read now. */
  read: T[];
}

/** Whether a conversation of pending messages is read at `now`, and which of its messages. */
export function decideConversation<T extends ChannelMessage & { content: string }>(
  conversation: readonly T[],
  now: Date,
  pull: Pull | null = null,
  timing: AnalysisTiming = ANALYSIS_TIMING,
): Decision<T> {
  const t = now.getTime();
  const first = conversation[0];
  const last = conversation.at(-1);
  if (!first || !last) return { rule: null, read: [] };
  if (t - last.createdAt.getTime() >= timing.finishedAfterMs) return { rule: "done", read: [...conversation] };
  const settled = conversation.filter((m) => t - m.createdAt.getTime() >= timing.settleMs);
  if (settled.length === 0) return { rule: null, read: [] };
  if (t - first.createdAt.getTime() >= timing.maxWaitMs) return { rule: "long", read: settled };
  if (conversation.reduce((sum, m) => sum + messageTokens(m), 0) >= timing.fullTokens) return { rule: "full", read: settled };
  if (pull && (pull.channelId === undefined || pull.channelId === first.channelId)) return { rule: pull.rule, read: settled };
  return { rule: null, read: [] };
}

/** The conversations read at `now`, each with the rule that reads it. */
export function decideConversations<T extends ChannelMessage & { content: string }>(
  conversations: readonly T[][],
  now: Date,
  pull: Pull | null = null,
  timing: AnalysisTiming = ANALYSIS_TIMING,
): { rule: ReadRule; read: T[] }[] {
  return conversations.flatMap((c) => {
    const d = decideConversation(c, now, pull, timing);
    return d.rule ? [{ rule: d.rule, read: d.read }] : [];
  });
}

/** Keeps the conversations ready for analysis: finished ones in full, the settled part of the others a rule reads now. */
export function readyConversations<T extends ChannelMessage & { content: string }>(
  conversations: readonly T[][],
  now: Date,
  pull: Pull | null = null,
  timing: AnalysisTiming = ANALYSIS_TIMING,
): T[][] {
  return decideConversations(conversations, now, pull, timing).map((d) => d.read);
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Calendar day (`2026-11-22`) and hour of `date` in `timeZone`. */
export function localDayAndHour(date: Date, timeZone: string): { day: string; hour: number } {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
    formatters.set(timeZone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(date).map((part) => [part.type, part.value]));
  return { day: `${parts.year ?? ""}-${parts.month ?? ""}-${parts.day ?? ""}`, hour: Number(parts.hour) };
}

/** True once a day, from `hour` local time, if no reflection happened that day yet. */
export function reflectionDue(now: Date, lastReflectionAt: Date | null, timeZone: string, hour: number): boolean {
  const today = localDayAndHour(now, timeZone);
  if (today.hour < hour) return false;
  return !lastReflectionAt || localDayAndHour(lastReflectionAt, timeZone).day !== today.day;
}

/** True when `last` happened today, from `hour` local time on: the evening tidy runs once an evening. */
export function doneSinceHour(now: Date, last: Date | null, timeZone: string, hour: number): boolean {
  if (!last) return false;
  const today = localDayAndHour(now, timeZone);
  const then = localDayAndHour(last, timeZone);
  return then.day === today.day && then.hour >= hour;
}

export type ReflectionKind = "midday" | "evening";

export interface ReflectionHours {
  midday: number;
  evening: number;
}

export const DEFAULT_REFLECTION_HOURS: ReflectionHours = { midday: 12, evening: 22 };

/**
 * Which reflection is due now, if any. The evening one is the big one; the midday one only
 * runs between its hour and the evening's, so a late start never stacks both.
 */
export function dueReflection(
  now: Date,
  last: { midday: Date | null; evening: Date | null },
  timeZone: string,
  hours: ReflectionHours = DEFAULT_REFLECTION_HOURS,
): ReflectionKind | null {
  if (reflectionDue(now, last.evening, timeZone, hours.evening)) return "evening";
  const { hour } = localDayAndHour(now, timeZone);
  if (hours.midday < hours.evening && hour < hours.evening && reflectionDue(now, last.midday, timeZone, hours.midday)) return "midday";
  return null;
}

/**
 * The number of a new version of itself, in half steps: day N at midday is N, the evening
 * is N,5. Anything else (rollback, first awakening) takes the next half step.
 */
export function nextVersionLabel(last: number | null, kind: ReflectionKind | "other"): number {
  if (last === null) return 1;
  if (kind === "midday") return Math.floor(last) + 1;
  if (kind === "evening") return Number.isInteger(last) ? last + 0.5 : Math.floor(last) + 1.5;
  return last + 0.5;
}

/** « 4,5 » or « 5 ». */
export function formatVersionLabel(label: number): string {
  return Number.isInteger(label) ? String(label) : label.toFixed(1).replace(".", ",");
}

/** When the next evening reflection can start: the next time the clock shows its hour. */
export function nextReflectionAt(now: Date, hours: ReflectionHours, timeZone: string): Date {
  const at = new Date(now);
  at.setUTCMinutes(0, 0, 0);
  for (let i = 0; i < 48; i++) {
    at.setUTCHours(at.getUTCHours() + 1);
    if (localDayAndHour(at, timeZone).hour === hours.evening) return at;
  }
  return at;
}
