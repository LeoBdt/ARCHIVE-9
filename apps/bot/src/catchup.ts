import { randomUUID } from "node:crypto";
import { CATCHUP_FRESH_DAYS, CATCHUP_MAX, catchUpRefusal, existingMessageIds, optedOutIds, recordEvent, stillPending, withAdvisoryLock, writeBotState, type CatchUpRefusal, type SqlClient } from "@archive-9/db";
import { MessageType, type Client, type Message } from "discord.js";
import type { Ingest } from "./ingest.ts";
import { runAnalysis, type LearningDeps } from "./learning/analyse.ts";
import { estimateAnalysisCost } from "./learning/estimate.ts";
import { ANALYSIS_LOCK } from "./learning/jobs.ts";
import type { SettingsStore } from "./settings.ts";
import { isWebhookPost } from "./webhooks.ts";

export { CATCHUP_MAX };
/** A plan waits this long for its confirmation. */
const PLAN_TTL_MS = 15 * 60_000;
const LOCK_WAIT_MS = 30_000;

export interface CatchUpPlan {
  id: string;
  channelId: string;
  channel: string;
  asked: number;
  /** Messages read from Discord, archivable ones only. */
  found: number;
  /** Those not archived yet: the ones it will analyse. */
  fresh: number;
  authors: number;
  lowUsd: number;
  highUsd: number;
  requesterId: string;
  via: "discord" | "site";
  createdAt: number;
  messages: Message[];
}

/** What « En attente » shows while it runs. */
export interface CatchUpState {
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
  /** Messages read from Discord, and those stored so far while archiving. */
  found: number;
  stored: number;
  /** When it started waiting for its turn, and when its analysis started. */
  waitingSince: string | null;
  analysingSince: string | null;
  /** The packet it reads now. */
  packet: { index: number; of: number; messages: number; tokens: number; since: string } | null;
}

/** While archiving, the progress is published at most this often: one write per message would flood the site's live stream. */
const STORED_EVERY_MS = 1_000;

export interface CatchUpDeps {
  learning: LearningDeps;
  client: SqlClient;
  discord: Client;
  ingest: Ingest;
  settings: SettingsStore;
}

export type PlanRefusal = CatchUpRefusal | "no_access" | "busy" | "nothing";

export const REFUSALS: Record<PlanRefusal, string> = {
  not_listened: "Je n'écoute pas ce salon : ouvre-le-moi d'abord.",
  already: "J'ai déjà rattrapé ce salon : ça ne se fait qu'une fois, à son ouverture.",
  not_fresh: `Ce salon m'est ouvert depuis plus de ${String(CATCHUP_FRESH_DAYS)} jours : le rattrapage sert aux salons qu'on vient de m'ouvrir.`,
  no_access: "Je ne peux pas lire l'historique de ce salon.",
  busy: "Un rattrapage tourne déjà : attends qu'il finisse.",
  nothing: "Rien de nouveau à rattraper : j'ai déjà tous ces messages.",
};

function archivable(message: Message): boolean {
  return (message.type === MessageType.Default || message.type === MessageType.Reply) && !message.interactionMetadata && !isWebhookPost(message.webhookId, message.applicationId);
}

/** Reads back the history of a channel just opened to ARCHIVE-9: estimate, confirmation, then analysis. */
export class CatchUp {
  private readonly deps: CatchUpDeps;
  private readonly plans = new Map<string, CatchUpPlan>();
  private running: CatchUpState | null = null;

  constructor(deps: CatchUpDeps) {
    this.deps = deps;
  }

  // A channel just opened on the site can be asked for before the 30 s reload: read the settings first.
  private async refusal(channelId: string): Promise<PlanRefusal | null> {
    await this.deps.settings.reload();
    return catchUpRefusal(this.deps.learning.db, channelId, this.deps.settings.value.listenedChannelIds);
  }

  /** Reads the last `asked` messages and prices their analysis. Nothing is stored yet. */
  async plan(channelId: string, asked: number, requesterId: string, via: CatchUpPlan["via"]): Promise<{ ok: true; plan: CatchUpPlan } | { ok: false; reason: PlanRefusal }> {
    if (this.running && this.running.phase !== "fini") return { ok: false, reason: "busy" };
    const refused = await this.refusal(channelId);
    if (refused) return { ok: false, reason: refused };
    const channel = await this.deps.discord.channels.fetch(channelId).catch(() => null);
    if (!channel || !("messages" in channel) || !channel.isTextBased()) return { ok: false, reason: "no_access" };
    const wanted = Math.max(1, Math.min(CATCHUP_MAX, Math.floor(asked)));
    const read: Message[] = [];
    let before: string | undefined;
    try {
      while (read.length < wanted) {
        const page = await channel.messages.fetch({ limit: Math.min(100, wanted - read.length), ...(before ? { before } : {}) });
        if (page.size === 0) break;
        read.push(...page.values());
        before = page.last()?.id;
        if (page.size < 100) break;
      }
    } catch {
      return { ok: false, reason: "no_access" };
    }
    const { db } = this.deps.learning;
    const kept = read.filter(archivable);
    const optedOut = await optedOutIds(db, [...new Set(kept.map((m) => m.author.id))]);
    const known = await existingMessageIds(db, kept.map((m) => m.id));
    const fresh = kept.filter((m) => !optedOut.has(m.author.id) && !known.has(m.id)).reverse();
    if (fresh.length === 0) return { ok: false, reason: "nothing" };
    const authors = new Set(fresh.map((m) => m.author.id)).size;
    const estimate = estimateAnalysisCost(fresh.length, fresh.reduce((sum, m) => sum + m.content.length, 0), authors);
    const plan: CatchUpPlan = {
      id: randomUUID(),
      channelId,
      channel: "name" in channel && channel.name ? channel.name : channelId,
      asked: wanted,
      found: kept.length,
      fresh: fresh.length,
      authors,
      lowUsd: estimate.lowUsd,
      highUsd: estimate.highUsd,
      requesterId,
      via,
      createdAt: Date.now(),
      messages: fresh,
    };
    for (const [id, p] of this.plans) if (Date.now() - p.createdAt > PLAN_TTL_MS) this.plans.delete(id);
    this.plans.set(plan.id, plan);
    return { ok: true, plan };
  }

  /** Starts a confirmed plan in the background. False when it expired or another runs. */
  start(planId: string, confirmedBy: string): boolean {
    const plan = this.plans.get(planId);
    if (!plan || Date.now() - plan.createdAt > PLAN_TTL_MS || (this.running && this.running.phase !== "fini")) return false;
    if (plan.requesterId !== confirmedBy) return false;
    this.plans.delete(planId);
    void this.run(plan).catch((err: unknown) => {
      this.deps.learning.log.error({ err, channelId: plan.channelId }, "catch-up failed");
    });
    return true;
  }

  private async publish(state: CatchUpState): Promise<void> {
    this.running = state;
    await writeBotState(this.deps.learning.db, "catchup", state).catch((err: unknown) => {
      this.deps.learning.log.warn({ err }, "catch-up state not published");
    });
  }

  private async run(plan: CatchUpPlan): Promise<void> {
    const { db, log } = this.deps.learning;
    // The highest estimate is the cap: it never spends more than what was confirmed.
    const capUsd = Math.max(0.01, Math.ceil(plan.highUsd * 100) / 100);
    const state: CatchUpState = {
      channelId: plan.channelId,
      channel: plan.channel,
      asked: plan.asked,
      requesterId: plan.requesterId,
      via: plan.via,
      startedAt: new Date().toISOString(),
      phase: "archivage",
      total: plan.fresh,
      analysed: 0,
      facts: 0,
      costUsd: 0,
      capUsd,
      finishedAt: null,
      found: plan.found,
      stored: 0,
      waitingSince: null,
      analysingSince: null,
      packet: null,
    };
    await recordEvent(db, {
      kind: "catch_up",
      memberId: plan.requesterId,
      summary: `Rattrapage de #${plan.channel} : ${String(plan.fresh)} messages`,
      data: { channelId: plan.channelId, channel: plan.channel, asked: plan.asked, fresh: plan.fresh, capUsd, via: plan.via },
    });
    await this.publish(state);
    let shownAt = Date.now();
    for (const message of plan.messages) {
      await this.deps.ingest.onCreate(message);
      state.stored += 1;
      if (Date.now() - shownAt >= STORED_EVERY_MS) {
        shownAt = Date.now();
        await this.publish({ ...state });
      }
    }
    const ids = plan.messages.map((m) => m.id);

    // The evening jobs may be analysing: wait for them, a turn at a time.
    state.phase = "attente";
    state.waitingSince = new Date().toISOString();
    await this.publish({ ...state });
    for (;;) {
      const lock = await withAdvisoryLock(this.deps.client, ANALYSIS_LOCK, async () => {
        state.phase = "analyse";
        state.analysingSince = new Date().toISOString();
        await this.publish({ ...state });
        return runAnalysis(this.deps.learning, {
          budgetUsd: capUsd,
          // Its own channel to the last settled message; elsewhere, only what is ready anyway.
          pull: { rule: "catchup", channelId: plan.channelId },
          onPacket: (p) => {
            state.packet = { ...p, since: new Date().toISOString() };
            void this.publish({ ...state });
          },
          onBatch: ({ facts, costUsd }) => {
            state.facts = facts;
            state.costUsd = costUsd;
            void stillPending(db, ids).then((left) => {
              state.analysed = ids.length - left;
              return this.publish({ ...state });
            });
          },
        });
      });
      if (lock.acquired) {
        const left = await stillPending(db, ids);
        const done = { ...state, packet: null, phase: "fini" as const, analysed: ids.length - left, facts: lock.value.facts, costUsd: lock.value.costUsd, finishedAt: new Date().toISOString() };
        await this.publish(done);
        await recordEvent(db, {
          kind: "catch_up",
          memberId: plan.requesterId,
          summary: `Rattrapage de #${plan.channel} fini : ${String(done.analysed)} messages lus, ${String(done.facts)} fragments`,
          data: { channelId: plan.channelId, channel: plan.channel, analysed: done.analysed, left, facts: done.facts, costUsd: done.costUsd, finished: true },
        });
        log.info({ channelId: plan.channelId, analysed: done.analysed, facts: done.facts }, "catch-up done");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
    }
  }
}
