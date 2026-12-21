import { ANALYSIS_TIMING, decideConversation, dueReflection, type AnalysisTiming, type ReadRule, type ReflectionHours, type ReflectionKind } from "./schedule.ts";

/**
 * When things waiting for ARCHIVE-9 happen, worked out with the same rules as the jobs, for
 * « En attente ». Pure: the site gives it the bot's state and the clock.
 */

/** The passes sit on a fixed grid from the bot's start: the next notch at or after `now`. */
export function nextPass(nextTickAt: number, tickMs: number, now: number): number {
  return nextTickAt >= now ? nextTickAt : nextTickAt + Math.ceil((now - nextTickAt) / tickMs) * tickMs;
}

/** The first pass at or after `t`, on the grid that has a pass at `next`. */
export function passAfter(next: number, tickMs: number, t: number): number {
  return next + Math.max(0, Math.ceil((t - next) / tickMs)) * tickMs;
}

/** The first pass where a reflection (or only this kind) is due, looking a day and a half ahead. */
export function reflectionPass(
  next: number,
  tickMs: number,
  last: { midday: Date | null; evening: Date | null },
  timezone: string,
  hours: ReflectionHours,
  retryAt: number | null,
  only?: ReflectionKind,
): { at: number; kind: ReflectionKind } | null {
  const end = next + 36 * 60 * 60_000;
  for (let at = passAfter(next, tickMs, retryAt ?? next); at <= end; at += tickMs) {
    const kind = dueReflection(new Date(at), last, timezone, hours);
    if (kind && (!only || kind === only)) return { at, kind };
  }
  return null;
}

export interface WaitingMessage {
  channelId: string;
  createdAt: Date;
  content: string;
}

/** A rule of `decideConversation`, or open: still going, read whole at `quietAt`'s pass if nobody writes. */
export type WaitKind = ReadRule | "open";

/** What the running analysis said it reads: a conversation's channel, the rule, its first and last message read. */
export interface PublishedRead {
  channelId: string;
  rule: ReadRule;
  fromAt: string;
  toAt: string;
  count: number;
}

/** The steps of a pass, in the order the jobs run them. */
export const PASS_STEPS = ["purge", "vecteurs", "résumés", "analyse", "réflexion", "rangement"] as const;
export type PassStep = (typeof PASS_STEPS)[number];

/** What a step did. `note` empty: it had nothing to do. `held`: it didn't run, the pause or a catch-up held it. */
export interface PassStepDone {
  ms: number;
  note: string;
  held?: "pause" | "catchup";
  /** When the step ended; a bot from before lot 26's end of analysis leaves it out. */
  endedAt?: string;
  /** What an analysis read: the page shows it for a moment once the analysis ends. */
  read?: { messages: number; facts: number; failed: boolean };
}

/** What the running reflection rereads: the messages it picked, the fragments learned, the opinions given on its caboche (evening only). */
export interface ReflectionReads {
  messages: number;
  conversations: number;
  facts: number;
  feedback: number | null;
}

/** What the reflection really goes through, in order; the evening one adds the inquiry only when there is something to look into. */
export type ReflectionStage = "rassembler" | "enquête" | "réfléchir" | "écrire";

/** The tidy's dossier in hand: « 3 sur 12 ». */
export interface TidyProgress {
  index: number;
  of: number;
  memberId: string;
  since: string;
}

/** The pass running now, as the bot publishes it. */
export interface PublishedPass {
  startedAt: string;
  /** The reflection due in this pass: it pulls the analysis, and in the evening the tidy follows. */
  reflection: ReflectionKind | null;
  steps: Partial<Record<PassStep, PassStepDone>>;
  /** Once the reflection has read what it goes over. */
  reflectionReads?: ReflectionReads;
  /** The stage the reflection is at, among the ones this run goes through. */
  reflectionStage?: { stage: ReflectionStage; stages: ReflectionStage[] };
  /** The dossier the evening tidy is on. */
  tidy?: TidyProgress;
}

export interface ConversationPlan {
  kind: WaitKind;
  /** The pass (or the end of the catch-up) that reads it. */
  at: number;
  /** Messages read then: all of them, or those settled by then. */
  read: number;
  /** For an ongoing one: when it counts as finished if nobody writes. */
  quietAt: number | null;
  /** Read in the analysis running now. */
  reading: boolean;
  /** A catch-up holds the analysis and reads the oldest first: this comes right after it. */
  afterCatchUp: boolean;
}

export interface PlanContext {
  now: number;
  /** The next pass on the grid. */
  next: number;
  tickMs: number;
  /** Analysis stopped until then (budget or a failure). */
  retryAt: number | null;
  /** The jobs are analysing right now: what is ready now is read in this run. */
  running: boolean;
  /** What the running analysis said it reads; null from a bot that doesn't say. */
  published?: readonly PublishedRead[] | null;
  /** The pass of the next reflection, which reads ongoing conversations too. */
  reflectionAt: number | null;
  /** A catch-up analysing now, and when it should end (null: unknown yet). */
  catchUp: { endsAt: number | null } | null;
  timing?: AnalysisTiming;
}

/**
 * When the jobs read this conversation if nobody writes: `decideConversation`, the jobs' own
 * rule, asked at each pass to come until one reads it.
 */
export function planConversation(messages: readonly WaitingMessage[], ctx: PlanContext): ConversationPlan {
  const timing = ctx.timing ?? ANALYSIS_TIMING;
  const firstAt = messages[0]?.createdAt.getTime() ?? ctx.now;
  const lastAt = messages.at(-1)?.createdAt.getTime() ?? ctx.now;
  const quietAt = lastAt + timing.finishedAfterMs;
  const open = quietAt > ctx.now;
  const kindOf = (rule: ReadRule): WaitKind => (rule === "done" && open ? "open" : rule);
  const paused = ctx.retryAt !== null && ctx.retryAt > ctx.now;
  // A pass while paused does nothing; a running catch-up holds the analysis until it ends.
  const catchUpEnd = ctx.catchUp ? (ctx.catchUp.endsAt ?? ctx.now) : null;

  if (ctx.running && !paused && catchUpEnd === null) {
    if (ctx.published) {
      const mine = ctx.published.find((r) => r.channelId === messages[0]?.channelId && Date.parse(r.fromAt) <= lastAt && Date.parse(r.toAt) >= firstAt);
      if (mine) {
        const read = messages.filter((m) => m.createdAt.getTime() >= Date.parse(mine.fromAt) && m.createdAt.getTime() <= Date.parse(mine.toAt)).length;
        return { kind: kindOf(mine.rule), at: ctx.now, read, quietAt: open ? quietAt : null, reading: true, afterCatchUp: false };
      }
    } else {
      const now = decideConversation(messages, new Date(ctx.now), null, timing);
      if (now.rule) return { kind: kindOf(now.rule), at: ctx.now, read: now.read.length, quietAt: open ? quietAt : null, reading: true, afterCatchUp: false };
    }
  }

  const start = Math.max(ctx.now, ctx.retryAt ?? ctx.now);
  let pass = ctx.next + Math.max(0, Math.ceil((start - ctx.next) / ctx.tickMs)) * ctx.tickMs;
  // Finished at `quietAt` at the latest: the pass after it always reads it.
  for (; pass <= Math.max(quietAt, start) + ctx.tickMs; pass += ctx.tickMs) {
    const held = catchUpEnd !== null && pass <= catchUpEnd;
    const at = held ? catchUpEnd : pass;
    const pull = !held && ctx.reflectionAt === pass ? ({ rule: "reflection" } as const) : null;
    const d = decideConversation(messages, new Date(at), pull, timing);
    if (d.rule) return { kind: kindOf(d.rule), at, read: d.read.length, quietAt: open ? quietAt : null, reading: false, afterCatchUp: held };
  }
  return { kind: "open", at: pass, read: messages.length, quietAt, reading: false, afterCatchUp: false };
}
