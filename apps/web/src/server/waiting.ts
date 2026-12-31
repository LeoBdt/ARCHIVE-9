import { randomBytes } from "node:crypto";
import { ANALYSIS_TIMING, groupConversations, messageTokens, nextPass, passAfter, planConversation, reflectionPass, type PublishedPass, type PublishedRead, type ReflectionHours } from "@archive-9/core";
import {
  aiCostSince,
  analysisPace,
  factCounts,
  factsToEmbed,
  lastReflections,
  memberCards,
  openSiteRequests,
  pendingMessages,
  readBotState,
  summaryChanges,
  tidyQueue,
  vectorStoreReady,
  type Database,
} from "@archive-9/db";
import type { WaitingConversation, WaitingView } from "../client/waiting-types.ts";
import { codeOf } from "./world-dms.ts";

interface JobsState {
  nextTickAt: string;
  tickMs: number;
  step: string | null;
  stepSince: string | null;
  analysisRetryAt: string | null;
  reflectionRetryAt: string | null;
  cooling: { id: string; reason: string; until: string }[];
  selfId?: string;
  tidyExtra?: number;
  // Added with lot 14: an older bot leaves them out.
  analysisStop?: "budget" | "failure" | null;
  packet?: { index: number; of: number; messages: number; tokens?: number; since: string } | null;
  read?: number;
  embedBatch?: number;
  // Added with lot 26.
  reading?: PublishedRead[] | null;
  pass?: PublishedPass | null;
  lastPass?: { startedAt: string; ms: number; steps?: PublishedPass["steps"] } | null;
  nextPurgeAt?: string;
  purgeEveryMs?: number;
}
interface VoiceState {
  channelId: string | null;
  channel: string | null;
  speaking: boolean;
  waiting: { memberId: string; since: string }[];
}
interface CatchUpState {
  channelId: string;
  channel: string;
  asked: number;
  requesterId: string;
  via: "discord" | "site";
  startedAt: string;
  phase: "archivage" | "attente" | "analyse" | "fini";
  total: number;
  analysed: number;
  facts: number;
  costUsd: number;
  capUsd: number;
  finishedAt: string | null;
  found?: number;
  stored?: number;
  waitingSince?: string | null;
  analysingSince?: string | null;
  packet?: { index: number; of: number; messages: number; tokens?: number; since: string } | null;
}

const REQUEST_LABEL: Record<string, string> = {
  fact_edit: "Relire un dossier après une correction",
  fact_remove: "Relire un dossier après un retrait",
  mind_comment: "Répondre à un commentaire sur ma caboche",
  skill_create: "Vérifier un nouveau skill",
  skill_edit: "Vérifier un skill modifié",
  cleanup: "Grand ménage des dossiers",
  catchup_plan: "Estimer un rattrapage",
  catchup_start: "Lancer un rattrapage",
};
const DAY = 24 * 60 * 60_000;
/** Pending messages read for the page; a catch-up can leave thousands. */
const PENDING_READ = 1_500;
/** Fragments counted for the vector queue; past that the page says « 1000 ». */
const VECTORS_READ = 1_000;
/** The jobs' batch before lot 14 published it. */
const EMBED_BATCH = 64;
/** The purge's period before lot 26 published it. */
const PURGE_EVERY_MS = 6 * 60 * 60_000;

export interface WaitingContext {
  viewer: { id: string; isAdmin: boolean };
  open: ReadonlySet<string>;
  channelNames: ReadonlyMap<string, string>;
  reflectionHours: ReflectionHours;
  timezone: string;
  analysisCapUsd: number;
}

/** The page only tells conversations apart by their code: a new secret at each start is enough. */
const CODE_SECRET = randomBytes(32).toString("hex");

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

/** The pass as published, with the name of the dossier the tidy is on. */
function withTidyName({ tidy, ...pass }: PublishedPass, person: (id: string) => { name: string }) {
  return tidy ? { ...pass, tidy: { index: tidy.index, of: tidy.of, since: tidy.since, name: person(tidy.memberId).name } } : pass;
}

/** Everything ARCHIVE-9 has lined up: the next pass, what runs now, messages waiting and when each is read, the other queues. */
export async function waitingView(db: Database, ctx: WaitingContext): Promise<WaitingView> {
  const now = new Date();
  const t = now.getTime();
  const state = await readBotState(db);
  const jobs = (state.jobs?.value ?? null) as JobsState | null;
  const voice = (state.voice?.value ?? null) as VoiceState | null;
  const rawCatchUp = (state.catchup?.value ?? null) as CatchUpState | null;
  const catchup = rawCatchUp && rawCatchUp.phase !== "fini" ? rawCatchUp : null;
  const selfId = jobs?.selfId ?? "";
  const [pending, spent, pace, last, redo, queue, requests, vectors] = await Promise.all([
    selfId ? pendingMessages(db, selfId, now, PENDING_READ) : Promise.resolve([]),
    aiCostSince(db, ["analysis"], new Date(t - DAY)),
    // Same window as the budget: the calls of the models in use now.
    analysisPace(db, new Date(t - DAY)),
    lastReflections(db),
    summaryChanges(db),
    selfId ? tidyQueue(db, jobs?.tidyExtra ?? 5, selfId) : Promise.resolve({ changed: [], older: [] }),
    openSiteRequests(db),
    vectorStoreReady(db)
      .then((ready) => (ready ? factsToEmbed(db, VECTORS_READ).then((f) => f.length) : null))
      .catch(() => null),
  ]);
  const tidyIds = [...queue.changed, ...queue.older];

  // The analysis that just ended: in the pass running, else in the last one. The page keeps it on screen a moment.
  const done = (jobs?.pass?.steps.analyse ?? jobs?.lastPass?.steps?.analyse) ?? null;
  const analysisDone = done?.endedAt && done.read && !done.held && (done.read.messages > 0 || done.read.failed) ? { endedAt: done.endedAt, ...done.read } : null;
  const tickMs = jobs?.tickMs ?? 5 * 60_000;
  const next = jobs ? nextPass(new Date(jobs.nextTickAt).getTime(), tickMs, t) : null;
  const retryAt = jobs?.analysisRetryAt && new Date(jobs.analysisRetryAt).getTime() > t ? new Date(jobs.analysisRetryAt).getTime() : null;
  const reflectionRetry = jobs?.reflectionRetryAt ? new Date(jobs.reflectionRetryAt).getTime() : null;
  const anyReflection = next === null ? null : reflectionPass(next, tickMs, last, ctx.timezone, ctx.reflectionHours, reflectionRetry);
  const eveningPass = next === null ? null : reflectionPass(next, tickMs, last, ctx.timezone, ctx.reflectionHours, reflectionRetry, "evening");

  // The catch-up's pace so far gives its end; it holds the analysis only while it analyses.
  // A packet's messages count as read only once its answer is applied: meanwhile, how long it should take at the recent pace.
  const withExpected = (p: JobsState["packet"]) => (p ? { index: p.index, of: p.of, messages: p.messages, since: p.since, tokens: p.tokens ?? null, expectedMs: pace !== null && p.tokens ? Math.round(p.tokens * pace) : null } : null);
  const catchUpPacket = withExpected(catchup?.packet ?? null);
  let catchUpEnd: number | null = null;
  if (catchup?.phase === "analyse" && catchup.analysingSince && catchup.analysed > 0) {
    const rate = catchup.analysed / Math.max(1, t - new Date(catchup.analysingSince).getTime());
    catchUpEnd = t + (catchup.total - catchup.analysed) / rate;
  } else if (catchup?.phase === "analyse" && catchUpPacket?.expectedMs && catchUpPacket.messages > 0) {
    // Nothing back yet: the rest at the pace this first packet should take.
    catchUpEnd = Math.max(t, new Date(catchUpPacket.since).getTime() + (catchUpPacket.expectedMs * (catchup.total - catchup.analysed)) / catchUpPacket.messages);
  }

  // The catch-up's own messages show in its progress, not here.
  const catching = catchup?.channelId ?? null;
  const conversations = next === null ? [] : groupConversations(pending.filter((m) => m.channelId !== catching));
  const people = new Set<string>([
    ...pending.map((m) => m.authorId),
    ...redo.map((r) => r.memberId),
    ...tidyIds,
    ...(jobs?.pass?.tidy ? [jobs.pass.tidy.memberId] : []),
    ...requests.map((r) => r.requesterId),
    ...(voice?.waiting.map((w) => w.memberId) ?? []),
    ...(catchup ? [catchup.requesterId] : []),
  ]);
  const [cards, counts] = await Promise.all([memberCards(db, [...people]), factCounts(db, tidyIds)]);
  const person = (id: string) => ({ memberId: id, name: cards.get(id)?.name ?? "quelqu'un", avatar: cards.get(id)?.avatar ?? null });

  const mayName = (channelId: string | null) => ctx.viewer.isAdmin || ctx.open.has(channelId ?? "");
  // Who waits in a voice channel can see it.
  const inVoice = voice !== null && (mayName(voice.channelId) || voice.waiting.some((w) => w.memberId === ctx.viewer.id));

  const convs: WaitingConversation[] = conversations.map((c) => {
    const first = c[0];
    const dm = first?.guildId === null;
    const readable = dm ? c.some((m) => m.authorId === ctx.viewer.id) : mayName(first?.channelId ?? null);
    const plan = planConversation(c, {
      now: t,
      next: next ?? t,
      tickMs,
      retryAt,
      running: jobs?.step === "analyse",
      // What the bot said it reads; a bot from before lot 26 doesn't say, the page works it out.
      published: jobs?.reading ?? null,
      reflectionAt: anyReflection?.at ?? null,
      catchUp: catchup?.phase === "analyse" ? { endsAt: catchUpEnd } : null,
    });
    const id = `${first?.channelId ?? ""}-${first?.id ?? ""}`;
    return {
      id: readable ? id : codeOf(CODE_SECRET, dm ? "d" : "p", id),
      where: dm ? "Message privé" : !readable ? "Salon privé" : `#${ctx.channelNames.get(first?.channelId ?? "") ?? "salon"}`,
      hidden: !readable,
      people: readable ? [...new Set(c.map((m) => m.authorName))] : [],
      firstAt: (first?.createdAt ?? now).toISOString(),
      lastAt: (c.at(-1)?.createdAt ?? now).toISOString(),
      messages: readable ? c.map((m) => ({ id: m.id, at: m.createdAt.toISOString(), authorId: m.authorId, name: m.authorName, avatar: cards.get(m.authorId)?.avatar ?? null, content: m.content })) : [],
      count: c.length,
      // What it weighs for the analysis, ARCHIVE-9 included, as `decideConversation` counts it.
      tokens: c.reduce((n, m) => n + messageTokens(m), 0),
      plan: { ...plan, at: new Date(plan.at).toISOString(), quietAt: iso(plan.quietAt) },
    };
  });

  return {
    now: now.toISOString(),
    online: jobs !== null && (state.jobs?.updatedAt.getTime() ?? 0) > t - 30 * 60_000,
    rules: { tickMs, finishedAfterMs: ANALYSIS_TIMING.finishedAfterMs, maxWaitMs: ANALYSIS_TIMING.maxWaitMs, settleMs: ANALYSIS_TIMING.settleMs, fullTokens: ANALYSIS_TIMING.fullTokens, embedBatch: jobs?.embedBatch ?? EMBED_BATCH, purgeEveryMs: jobs?.purgeEveryMs ?? PURGE_EVERY_MS },
    next: iso(next),
    step: jobs?.step ?? null,
    stepSince: jobs?.stepSince ?? null,
    // A bot from before lot 26 doesn't publish its pass: the step's start stands for it.
    pass: jobs?.step ? withTidyName(jobs.pass ?? { startedAt: jobs.stepSince ?? now.toISOString(), reflection: null, steps: {} }, person) : null,
    lastPass: jobs?.lastPass ? { at: jobs.lastPass.startedAt, ms: jobs.lastPass.ms } : null,
    analysisDone,
    purgeAt: next !== null && jobs?.nextPurgeAt ? iso(passAfter(next, tickMs, new Date(jobs.nextPurgeAt).getTime())) : null,
    pause: retryAt === null ? null : { until: new Date(retryAt).toISOString(), reason: jobs?.analysisStop ?? "failure" },
    budget: { spentUsd: spent, capUsd: ctx.analysisCapUsd },
    analysis: jobs?.step === "analyse" ? { packet: withExpected(jobs.packet ?? null), read: jobs.read ?? 0 } : null,
    catchup: catchup && {
      channel: mayName(catchup.channelId) ? catchup.channel : null,
      requester: person(catchup.requesterId).name,
      via: catchup.via,
      startedAt: catchup.startedAt,
      phase: catchup.phase === "fini" ? "analyse" : catchup.phase,
      found: catchup.found ?? catchup.total,
      stored: catchup.stored ?? (catchup.phase === "archivage" ? 0 : catchup.total),
      total: catchup.total,
      analysed: catchup.analysed,
      facts: catchup.facts,
      costUsd: catchup.costUsd,
      capUsd: catchup.capUsd,
      waitingSince: catchup.waitingSince ?? null,
      analysingSince: catchup.analysingSince ?? null,
      packet: catchUpPacket,
      endsAt: iso(catchUpEnd),
    },
    conversations: convs,
    more: pending.length >= PENDING_READ,
    reflection: {
      at: iso(anyReflection?.at ?? null),
      kind: anyReflection?.kind ?? null,
      hour: anyReflection?.kind === "midday" ? ctx.reflectionHours.midday : ctx.reflectionHours.evening,
      eveningAt: iso(eveningPass?.at ?? null),
    },
    tidy: {
      items: tidyIds.map((id) => {
        const c = counts.get(id);
        return { ...person(id), facts: c?.facts ?? 0, changed: c?.changed ?? false, tidiedAt: c?.tidiedAt?.toISOString() ?? null };
      }),
      changed: queue.changed.length,
      older: queue.older.length,
    },
    redo: redo.map((r) => ({ ...person(r.memberId), corrected: r.corrected, removed: r.removed })),
    vectors,
    requests: requests.map((r) => ({ id: r.id, label: REQUEST_LABEL[r.kind] ?? r.kind, by: person(r.requesterId), at: r.createdAt.toISOString(), status: r.status })),
    voice: voice?.channel
      ? { channel: inVoice ? voice.channel : "Salon privé", waiting: voice.waiting.map((w) => ({ ...(inVoice ? person(w.memberId) : { memberId: codeOf(CODE_SECRET, "p", `voice:${w.memberId}`), name: "quelqu'un", avatar: null }), since: w.since })) }
      : null,
    cooling: jobs?.cooling ?? [],
  };
}
