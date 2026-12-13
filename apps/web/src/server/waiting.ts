import { CONVERSATION_GAP_MS, groupConversations, nextReflectionAt, type ReflectionHours } from "@archive-9/core";
import {
  aiCostSince,
  dossiersToTidy,
  factCounts,
  factsToEmbed,
  lastReflection,
  memberCards,
  openSiteRequests,
  pendingMessages,
  readBotState,
  summariesToRefresh,
  vectorStoreReady,
  type Database,
} from "@archive-9/db";
import type { WaitingView } from "../client/waiting-types.ts";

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

export interface WaitingContext {
  viewer: { id: string; isAdmin: boolean };
  open: ReadonlySet<string>;
  channelNames: ReadonlyMap<string, string>;
  reflectionHours: ReflectionHours;
  timezone: string;
  analysisCapUsd: number;
}

/** Everything ARCHIVE-9 has lined up: next runs, what runs now, messages waiting, the other queues. */
export async function waitingView(db: Database, ctx: WaitingContext): Promise<WaitingView> {
  const now = new Date();
  const state = await readBotState(db);
  const jobs = (state.jobs?.value ?? null) as JobsState | null;
  const voice = (state.voice?.value ?? null) as VoiceState | null;
  const catchup = (state.catchup?.value ?? null) as CatchUpState | null;
  const selfId = jobs?.selfId ?? "";
  const [pending, spent, last, redo, tidyIds, requests, vectors] = await Promise.all([
    selfId ? pendingMessages(db, selfId, now, PENDING_READ) : Promise.resolve([]),
    aiCostSince(db, ["analysis"], new Date(now.getTime() - DAY)),
    lastReflection(db),
    summariesToRefresh(db),
    selfId ? dossiersToTidy(db, jobs?.tidyExtra ?? 5, selfId) : Promise.resolve([]),
    openSiteRequests(db),
    vectorStoreReady(db)
      .then((ready) => (ready ? factsToEmbed(db, 1_000).then((f) => f.length) : null))
      .catch(() => null),
  ]);

  // The catch-up's own messages show in its progress, not here.
  const catching = catchup && catchup.phase !== "fini" ? catchup.channelId : null;
  const conversations = groupConversations(pending.filter((m) => m.channelId !== catching));
  const people = new Set<string>([...pending.map((m) => m.authorId), ...redo, ...tidyIds, ...requests.map((r) => r.requesterId), ...(voice?.waiting.map((w) => w.memberId) ?? []), ...(catchup ? [catchup.requesterId] : [])]);
  const [cards, counts] = await Promise.all([memberCards(db, [...people]), factCounts(db, tidyIds)]);
  const name = (id: string) => cards.get(id)?.name ?? "quelqu'un";

  const convs = conversations.map((c) => {
    const first = c[0];
    const lastAt = c.at(-1)?.createdAt ?? now;
    const dm = first?.guildId === null;
    const readable = dm ? c.some((m) => m.authorId === ctx.viewer.id) : ctx.open.has(first?.channelId ?? "") || ctx.viewer.isAdmin;
    return {
      id: `${first?.channelId ?? ""}-${first?.id ?? ""}`,
      where: dm ? "Message privé" : `#${ctx.channelNames.get(first?.channelId ?? "") ?? "salon"}`,
      hidden: !readable,
      people: readable ? [...new Set(c.map((m) => m.authorName))] : [],
      lastAt: lastAt.toISOString(),
      done: now.getTime() - lastAt.getTime() >= CONVERSATION_GAP_MS,
      messages: readable ? c.map((m) => ({ id: m.id, at: m.createdAt.toISOString(), authorId: m.authorId, name: m.authorName, avatar: cards.get(m.authorId)?.avatar ?? null, content: m.content })) : [],
      count: c.length,
    };
  });
  const ready = convs.filter((c) => c.done).reduce((s, c) => s + c.count, 0);

  return {
    now: now.toISOString(),
    online: jobs !== null && (state.jobs?.updatedAt.getTime() ?? 0) > now.getTime() - 30 * 60_000,
    jobs: jobs && { nextTickAt: jobs.nextTickAt, tickMs: jobs.tickMs, step: jobs.step, stepSince: jobs.stepSince, analysisRetryAt: jobs.analysisRetryAt, reflectionRetryAt: jobs.reflectionRetryAt },
    analysis: { ready, waiting: convs.reduce((s, c) => s + c.count, 0) - ready, spentUsd: spent, capUsd: ctx.analysisCapUsd, more: pending.length >= PENDING_READ },
    reflection: {
      at: nextReflectionAt(now, ctx.reflectionHours, ctx.timezone).toISOString(),
      last: last ? { label: last.label, previous: last.previous, at: last.createdAt.toISOString() } : null,
      tidy: tidyIds.length,
    },
    summaries: redo.length,
    vectors,
    catchup: catchup && { ...catchup, requester: name(catchup.requesterId) },
    skills: requests.filter((r) => r.kind.startsWith("skill_")).map((r) => ({ id: r.id, label: REQUEST_LABEL[r.kind] ?? r.kind, by: name(r.requesterId), at: r.createdAt.toISOString(), status: r.status })),
    conversations: convs,
    tidy: tidyIds.map((id) => {
      const c = counts.get(id);
      return { memberId: id, name: name(id), facts: c?.facts ?? 0, changed: c?.changed ?? false, tidiedAt: c?.tidiedAt?.toISOString() ?? null };
    }),
    redo: redo.map((id) => ({ memberId: id, name: name(id) })),
    requests: requests.map((r) => ({ id: r.id, label: REQUEST_LABEL[r.kind] ?? r.kind, by: name(r.requesterId), at: r.createdAt.toISOString(), status: r.status })),
    voice: voice?.channel ? { channel: voice.channel, speaking: voice.speaking, waiting: voice.waiting.map((w) => ({ name: name(w.memberId), since: w.since })) } : null,
    cooling: jobs?.cooling ?? [],
  };
}
