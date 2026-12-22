import { randomUUID } from "node:crypto";
import { analyse, analysisInputTokens, checkSummary, summarise, type AiRuntime, type AnalysisConversation, type UsageRecord } from "@archive-9/ai";
import { ANALYSIS_TIMING, decideConversations, groupConversations, LEARNING_NOTES, messageTokens, packConversations, readNote, withheldNote, type MoodIcon, type Pull, type ReadRule } from "@archive-9/core";
import {
  addFollowUps,
  applyAnalysis,
  cardRows,
  attachmentsByMessage,
  contextBefore,
  currentFacts,
  deleteSummary,
  listCategories,
  markSummaryChecked,
  urgentSummaries,
  memberContexts,
  notify,
  participantProfiles,
  pendingMessages,
  recordAiUsage,
  saveSummary,
  setFieldValues,
  summaryFacts,
  summaryUnderCheck,
  type FactOpRun,
  type Database,
  type Introspector,
  type StoredMessage,
  mergedTarget,
  cardWrittenAt,
  unitMethod,
} from "@archive-9/db";
import { during, type AtWork } from "../at-work.ts";
import type { Logger } from "../logger.ts";
import type { SourceCode } from "../source.ts";
import { loadServerContext, type ServerSource } from "./server.ts";
import type { TidyReport } from "./tidy.ts";

export interface LearningDeps {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  selfId: string;
  timezone: string;
  channelName: (channelId: string) => string | null;
  server: ServerSource;
  /** Read at each use: the site can change it. */
  tidyDryRun: () => boolean;
  /** Looks at the images and reads the files of these messages that it hasn't seen yet. */
  seeImages?: (messageIds: string[]) => Promise<void>;
  /** The evening tidy is done: ARCHIVE-3 tells AGENTS. */
  onTidied?: (report: TidyReport) => Promise<void>;
  /** The evening round and its reports are over: time for the team's meeting. The jobs don't wait for it. */
  onEveningDone?: () => Promise<void>;
  /** Shows the face of its new mood on Discord. */
  onFace?: (face: MoodIcon, why?: string) => Promise<void>;
  /** Read-only SQL on its own views, for the evening investigation. */
  introspector?: Introspector | null;
  /** Its own code, also read during the evening investigation. */
  source?: SourceCode | null;
  /** Tells the site who works right now. */
  atWork?: AtWork;
}

export interface AnalysisOptions {
  /** Stop starting new batches once this much has been spent, in USD. */
  budgetUsd: number;
  /** Also reads the settled part of ongoing conversations: all (a reflection, the backfill) or one channel's (a catch-up). */
  pull?: Pull | null;
  /** When the jobs try again after a failure; left out, the next pass does. Said in the journal. */
  retryMs?: number;
  /** The task that asked for it: all its calls carry it. A normal pass draws its own. */
  runId?: string;
  /** Called after each batch, e.g. to print progress. */
  onBatch?: (progress: { messages: number; facts: number; costUsd: number }) => void;
  /** Called with what each round reads, conversation by conversation, for « En attente ». */
  onReady?: (reads: { channelId: string; rule: ReadRule; fromAt: string; toAt: string; count: number }[]) => void;
  /** Called when a packet is sent, for « En attente »: which one, out of how many, how big (messages, and tokens sent). */
  onPacket?: (packet: { index: number; of: number; messages: number; tokens: number }) => void;
}

export interface AnalysisReport {
  batches: number;
  messages: number;
  facts: number;
  followUps: number;
  summaries: number;
  costUsd: number;
  /** True when a batch failed; the remaining messages stay pending. */
  failed: boolean;
  /** After a failure, when the jobs try again (the time the journal shows). */
  retryAt?: Date;
  budgetReached: boolean;
}

/**
 * What one packet of messages may weigh, in estimated tokens. Sized on prod packets: see
 * `analysis-batch` in the limits map. An ongoing conversation that weighs this much is read early.
 */
export const ANALYSIS_BATCH_TOKENS = ANALYSIS_TIMING.fullTokens;
const PASS_MESSAGES = 600;
/** Already read messages shown before a conversation: up to 6, from the 45 minutes before it (lot 26: a third of the messages after a 15 to 45 min silence still answer one from before it). */
const CONTEXT = { messages: 6, withinMs: 45 * 60_000 };
// Enough of each dossier for the analysis to see what it already knows and not repeat it.
const FACTS_IN_PROMPT = 40;
const FACTS_IN_SUMMARY = 60;
/** Long runs (backfill) refresh the urgent summaries along the way, not only at the end. */
const SUMMARIES_EVERY = 15;

function costOf(usage: UsageRecord[]): number {
  return usage.reduce((sum, record) => sum + (record.costUsd ?? 0), 0);
}

/** Saves a run's calls under one run ID, each with what it was about. */
export async function saveUsage(db: Database, runId: string, usage: UsageRecord[], detail: string | ((record: UsageRecord) => string)): Promise<void> {
  await recordAiUsage(
    db,
    usage.map((record) => ({ ...record, runId, detail: typeof detail === "string" ? detail : detail(record) })),
  );
}

/** A packet in two, for a new try: whole conversations if it has several, else its messages. */
export function splitPacket<T>(packet: T[][]): [T[][], T[][]] | null {
  if (packet.length > 1) {
    const mid = Math.ceil(packet.length / 2);
    return [packet.slice(0, mid), packet.slice(mid)];
  }
  const only = packet[0] ?? [];
  if (only.length < 2) return null;
  const mid = Math.ceil(only.length / 2);
  return [[only.slice(0, mid)], [only.slice(mid)]];
}

function participantIds(batch: StoredMessage[][], selfId: string): string[] {
  const ids = new Set<string>();
  for (const message of batch.flat()) {
    ids.add(message.authorId);
    for (const id of message.mentionedIds) ids.add(id);
  }
  ids.delete(selfId);
  return [...ids];
}

/** « à 21:14 », in the bot's time zone. */
export function clock(at: Date, timeZone: string): string {
  return at.toLocaleTimeString("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit" });
}

/**
 * Analyses pending messages, conversation by conversation, until none is left, a packet
 * fails or the budget is spent. Packets go one after the other, so what one wrote is known
 * to the next. A packet with no usable answer is cut in two and each half tried once.
 * All the calls of one run share a run ID: the journal shows them as one affair.
 * Profile summaries of the members who changed are rewritten once at the end.
 */
export async function runAnalysis(deps: LearningDeps, options: AnalysisOptions): Promise<AnalysisReport> {
  const { db, ai, log, selfId } = deps;
  const report: AnalysisReport = { batches: 0, messages: 0, facts: 0, followUps: 0, summaries: 0, costUsd: 0, failed: false, budgetReached: false };
  const touched = new Set<string>();
  const server = await loadServerContext(db, deps.server);
  const drawers = await listCategories(db, "all");
  const runId = options.runId ?? randomUUID();
  const method = await unitMethod(db, 2);
  /** The rule that reads each message of this round, for the journal. */
  let ruleOf = new Map<string, ReadRule>();

  /** One packet: analysed and applied, or false when it got nothing usable. */
  async function analysePacket(batch: StoredMessage[][], label: string, retry: boolean, place: { index: number; of: number }): Promise<boolean> {
    const batchIds = batch.flat().map((m) => m.id);
    if (deps.seeImages) {
      await deps.seeImages(batchIds).catch((err: unknown) => {
        log.warn({ err }, "images not seen");
      });
      const attached = await attachmentsByMessage(db, batchIds);
      for (const m of batch.flat()) {
        m.images = attached.get(m.id)?.images ?? [];
        m.files = attached.get(m.id)?.files ?? [];
      }
    }
    // Built just before the call: a conversation cut in two gets the end of its first half as context.
    const conversations: AnalysisConversation[] = await Promise.all(
      batch.flatMap((messages) => (messages[0] ? [{ first: messages[0], messages }] : [])).map(async ({ first, messages }) => {
        return {
          channelName: first.guildId === null ? "message privé" : deps.channelName(first.channelId),
          private: first.guildId === null,
          context: await contextBefore(
            db,
            selfId,
            first.channelId,
            { since: new Date(first.createdAt.getTime() - CONTEXT.withinMs), before: first.createdAt },
            CONTEXT.messages,
          ),
          messages,
        };
      }),
    );
    // Utility bots (music, moderation…) get no profile; the other AI bots do.
    const ids = participantIds(batch, selfId);
    if (server) ids.push(server.id);
    const participants = (await participantProfiles(db, ids, FACTS_IN_PROMPT)).filter((p) => !p.isBot || p.isKnownAiBot);
    const present = new Set(participants.map((p) => p.id));
    const categories = drawers.filter((d) => d.memberId === null || present.has(d.memberId)).map(({ key, label, color, memberId }) => ({ key, label, color, memberId }));
    const input = { selfId, timezone: deps.timezone, server, participants, conversations, categories, method };
    // Sent now, the message marked read only once the answer is applied: « En attente » shows the packet meanwhile.
    options.onPacket?.({ ...place, messages: batchIds.length, tokens: analysisInputTokens(input) });
    const read = { kind: "read" as const, channelIds: [...new Set(batch.flat().flatMap((m) => (m.guildId === null ? [] : [m.channelId])))] };
    const outcome = await (deps.atWork ? deps.atWork.hold(2, () => analyse(ai, input), read) : analyse(ai, input));
    report.costUsd += costOf(outcome.usage);
    const foreign = outcome.result?.foreign ?? 0;
    const withheld = outcome.result?.withheld ?? [];
    const halves = outcome.badOutput && retry ? splitPacket(batch) : null;
    const rules = batch.flatMap((c) => {
      const rule = c[0] ? ruleOf.get(c[0].id) : undefined;
      return rule ? [rule] : [];
    });
    const size = `${String(batchIds.length)} messages${label ? ` · ${label}` : ""}${rules.length ? ` · ${readNote(rules)}` : ""}`;
    // A failure that isn't cut in two ends the run: the journal says when it comes back.
    if (!outcome.result && !halves && options.retryMs !== undefined) report.retryAt = new Date(Date.now() + options.retryMs);
    const end = report.retryAt ? `${LEARNING_NOTES.pendingUntil} ${clock(report.retryAt, deps.timezone)}` : LEARNING_NOTES.pendingNextPass;
    await saveUsage(db, runId, outcome.usage, (record) => {
      if (record.status === "ok") return `${size}${foreign ? ` · ${String(foreign)} fragment${foreign > 1 ? "s" : ""} en chinois écarté${foreign > 1 ? "s" : ""}` : ""}${withheld.length ? ` · ${withheldNote(withheld)}` : ""}`;
      return `${size} · ${halves ? LEARNING_NOTES.cutInTwo : end}`;
    });
    if (foreign) log.warn({ foreign }, "facts in Chinese dropped");

    if (!outcome.result) {
      if (!halves) return false;
      log.info({ messages: batchIds.length }, "analysis packet cut in two after an unusable answer");
      for (const [i, half] of halves.entries()) {
        if (!(await analysePacket(half, `${label ? `${label}, ` : ""}moitié ${String(i + 1)}/2`, false, place))) return false;
      }
      return true;
    }
    const changed = await applyAnalysis(db, {
      ...outcome.result,
      analysedIds: batchIds,
      at: batch.flat().at(-1)?.createdAt ?? new Date(),
    });
    for (const id of changed) touched.add(id);
    if (outcome.result.followUps?.length) {
      report.followUps += await addFollowUps(db, outcome.result.followUps);
    }
    report.batches += 1;
    if (report.batches % SUMMARIES_EVERY === 0) {
      report.summaries += await refreshSummaries(deps, await urgentSummaries(db, [...touched]), report, { runId: options.runId });
      touched.clear();
    }
    report.messages += batchIds.length;
    report.facts += outcome.result.facts.length;
    options.onBatch?.({ messages: report.messages, facts: report.facts, costUsd: report.costUsd });
    return true;
  }

  analysis: for (;;) {
    const now = new Date();
    const decided = decideConversations(groupConversations(await pendingMessages(db, selfId, now, PASS_MESSAGES)), now, options.pull ?? null);
    if (decided.length === 0) break;
    options.onReady?.(
      decided.map(({ rule, read }) => ({ channelId: read[0]?.channelId ?? "", rule, fromAt: (read[0]?.createdAt ?? now).toISOString(), toAt: (read.at(-1)?.createdAt ?? now).toISOString(), count: read.length })),
    );
    ruleOf = new Map(decided.flatMap((d) => d.read.map((m) => [m.id, d.rule] as const)));
    const ready = decided.map((d) => d.read);

    const packets = packConversations(ready, ANALYSIS_BATCH_TOKENS, messageTokens);
    for (const [index, batch] of packets.entries()) {
      if (report.costUsd >= options.budgetUsd) {
        report.budgetReached = true;
        break analysis;
      }
      const label = packets.length > 1 ? `morceau ${String(index + 1)}/${String(packets.length)}` : "";
      if (!(await analysePacket(batch, label, true, { index: index + 1, of: packets.length }))) {
        log.warn({ messages: batch.flat().length }, "analysis packet failed");
        report.failed = true;
        break analysis;
      }
    }
  }

  // Only what can't wait: the other dossiers are rewritten once, after the evening tidy.
  report.summaries += await refreshSummaries(deps, await urgentSummaries(db, [...touched]), report, { runId: options.runId });
  if (report.batches > 0) await notify(db, { type: "learned" });
  if (report.batches > 0 || report.failed) log.info(report, "analysis done");
  return report;
}

/**
 * Rewrites the summaries of these members (or of the server), and the values of their card
 * with it: each value cites its fragments, the code keeps only those the dossier backs.
 * Stops once `budgetUsd` is spent, when given. Returns how many were written.
 */
export async function refreshSummaries(deps: LearningDeps, memberIds: string[], report: { costUsd: number }, options: { run?: FactOpRun; budgetUsd?: number; /** The task that asked for it; without one, each report has its own. */ runId?: string; /** Asked in private: whose report it is isn't shown at work. */ discreet?: boolean } = {}): Promise<number> {
  const { db, ai } = deps;
  const method = await unitMethod(db, 4);
  const people = new Map((await participantProfiles(db, memberIds, 0)).map((p) => [p.id, p]));
  const relations = await memberContexts(db, memberIds);
  const cards = await cardRows(db, memberIds);
  const cardAt = await cardWrittenAt(db, memberIds);
  let written = 0;
  for (const memberId of memberIds) {
    if (options.budgetUsd !== undefined && report.costUsd >= options.budgetUsd) break;
    const person = people.get(memberId);
    if (!person) continue;
    const card = person.isServer ? null : (cards.get(memberId) ?? []);
    // A value's fragments, merges followed: the model sees the ones still there, and they are read.
    const follow = new Map(await Promise.all([...new Set(card?.flatMap((r) => r.value?.refs ?? []) ?? [])].map(async (ref) => [ref, await mergedTarget(db, ref)] as const)));
    const live = (refs: string[]) => [...new Set(refs.map((ref) => follow.get(ref)).filter((ref): ref is string => typeof ref === "string"))];
    const cited = card ? live(card.flatMap((r) => r.value?.refs ?? [])) : [];
    const since = cardAt.get(memberId) ?? null;
    const read = card ? await summaryFacts(db, memberId, FACTS_IN_SUMMARY, cited) : await currentFacts(db, memberId, FACTS_IN_SUMMARY);
    const facts = read.map((f) => ({ ...f, isNew: since !== null && f.createdAt > since }));
    if (facts.length === 0) {
      await deleteSummary(db, memberId);
      continue;
    }
    const outcome = await during(deps.atWork, { unit: 4, kind: "report", ...(options.discreet ? {} : { memberId }) }, () => summarise(ai, {
      name: person.name,
      isBot: person.isBot,
      isServer: person.isServer,
      feeling: relations.get(memberId)?.feeling ?? null,
      facts,
      method,
      ...(card
        ? {
            cardFilled: since !== null,
            card: card.map((r) => ({
              key: r.key,
              label: r.label,
              value: r.value?.value ?? null,
              note: r.value?.note ?? null,
              reason: r.extra?.reason ?? null,
              correctedAt: r.value && r.value.setBy !== "archive-9" ? r.value.createdAt : null,
              refs: live(r.value?.refs ?? []),
            })),
          }
        : {}),
    }));
    report.costUsd += costOf(outcome.usage);
    await saveUsage(db, options.runId ?? randomUUID(), outcome.usage, `dossier ${memberId}`);
    if (!outcome.summary || !outcome.ref) continue;
    const values = outcome.summary.card;
    await saveSummary(db, { memberId, summary: outcome.summary.summary, tagline: outcome.summary.tagline, factCount: facts.length, model: outcome.ref.model, withFields: values !== undefined });
    if (values?.length) {
      await setFieldValues(
        db,
        values.map((v) => ({ memberId, ...v })),
        { run: options.run ?? "analysis", why: LEARNING_NOTES.cardWithSummary },
      );
    }
    written += 1;
  }
  return written;
}

/**
 * After corrections or removals: the model rereads each summary against what changed and says
 * whether it still says something gone. Only those are rewritten; the others are marked as reread.
 * With no answer, the summary is rewritten, to be safe.
 */
export async function checkSummaries(deps: LearningDeps, memberIds: string[], report: { costUsd: number }): Promise<{ rewritten: number; kept: number }> {
  const { db, ai } = deps;
  const people = new Map((await participantProfiles(db, memberIds, 0)).map((p) => [p.id, p]));
  const redo: string[] = [];
  let kept = 0;
  for (const memberId of memberIds) {
    const current = await summaryUnderCheck(db, memberId);
    if (!current) continue;
    if (current.changes.length === 0) {
      await markSummaryChecked(db, memberId);
      continue;
    }
    const outcome = await during(deps.atWork, { unit: 4, kind: "report", memberId }, () => checkSummary(ai, { name: people.get(memberId)?.name ?? memberId, ...current }));
    report.costUsd += costOf(outcome.usage);
    const verdict = !outcome.check ? "pas de réponse, réécrit" : outcome.check.rewrite ? "à refaire" : "gardé";
    await saveUsage(db, randomUUID(), outcome.usage, `relecture ${memberId} · ${verdict}${outcome.check?.why ? ` · ${outcome.check.why}` : ""}`);
    if (outcome.check && !outcome.check.rewrite) {
      await markSummaryChecked(db, memberId);
      kept += 1;
    } else redo.push(memberId);
  }
  const rewritten = redo.length ? await refreshSummaries(deps, redo, report) : 0;
  return { rewritten, kept };
}
