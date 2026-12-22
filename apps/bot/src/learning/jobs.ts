import { randomUUID } from "node:crypto";
import { embedTexts, type EmbeddingConfig } from "@archive-9/ai";
import { doneSinceHour, dueReflection, LEARNING_NOTES, type PassStep, type PassStepDone, type PublishedPass, type PublishedRead, type Pull, type ReflectionReads, type ReflectionStage, type ReflectionHours, TIDY_BUDGET_USD } from "@archive-9/core";
import {
  aiCostSince,
  cardsToFill,
  noteBudgetReached,
  dossiersToTidy,
  dropStaleEmbeddings,
  expireFollowUps,
  expirePlannedOperations,
  factsToEmbed,
  lastReflections,
  lastTidyAt,
  oldestPendingAt,
  purgeDeploySteps,
  purgeMessages,
  readBotStateKey,
  recordAiUsage,
  recordEvent,
  saveEmbeddings,
  staleSummaries,
  summariesToCheck,
  vectorStoreReady,
  withAdvisoryLock,
  writeBotState,
  type SqlClient,
} from "@archive-9/db";
import { checkSummaries, clock, refreshSummaries, runAnalysis, type AnalysisReport, type LearningDeps } from "./analyse.ts";
import { ReflectionFailed, runMiddayReflection, runReflection } from "./reflect.ts";
import { tidyDossiers } from "./tidy.ts";

export interface JobsConfig {
  /** The analysis cap over 24 h, as it stands now. */
  analysisBudgetUsd: () => number;
  /** Read at each tick: the site can change them. */
  reflectionHours: () => ReflectionHours;
  /** Undefined: raw messages are kept forever. */
  retentionDays: number | undefined;
  /** The search index over fragments; left out when Postgres has no pgvector. */
  embedding?: EmbeddingConfig;
  /** The first pass, after the bot starts; a minute unless a test wants it sooner. */
  firstPassMs?: number;
}

/** Old dossiers reread each evening, on top of those that changed: everything is reread in a couple of weeks. */
const OLD_DOSSIERS_PER_EVENING = 5;
const EMBED_BATCH = 64;

/** Shared with the backfill script, so only one process analyses at a time. */
export const ANALYSIS_LOCK = 7_309_001;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const TICK_MS = 5 * MINUTE;
const RETRY_MS = 60 * MINUTE;
const PURGE_EVERY_MS = 6 * 60 * MINUTE;

/** What « En attente » shows of the jobs: when the next tick comes, what runs now, what waits. */
export interface JobsState {
  nextTickAt: string;
  tickMs: number;
  /** The step running now, or null between ticks. */
  step: "purge" | "vecteurs" | "résumés" | "analyse" | "réflexion" | "rangement" | null;
  stepSince: string | null;
  /** Analysis stopped until then: budget spent or a failure. */
  analysisRetryAt: string | null;
  reflectionRetryAt: string | null;
  /** Models resting, and why. */
  cooling: { id: string; reason: string; until: string }[];
  /** So the site works out the same queues: whose messages to leave out, how many old dossiers the evening tidy adds. */
  selfId: string;
  tidyExtra: number;
  /** Why the analysis stopped until `analysisRetryAt`. */
  analysisStop: "budget" | "failure" | null;
  /** The packet the analysis reads now, and how many messages it read in this run. */
  packet: { index: number; of: number; messages: number; tokens: number; since: string } | null;
  read: number;
  /** What the running analysis reads, conversation by conversation, and the rule that reads each: « En attente » shows it. */
  reading: PublishedRead[] | null;
  /** Fragments given their vector at each pass. */
  embedBatch: number;
  /** The pass running now, step by step; null between passes. */
  pass: PublishedPass | null;
  /** The pass before: when it started, how long it took, what each step did. */
  lastPass: { startedAt: string; ms: number; steps: PublishedPass["steps"] } | null;
  /** The purge runs at the first pass from then. */
  nextPurgeAt: string;
  purgeEveryMs: number;
}

/** The evening round, apart from the dossiers' own dates: a member's order tidies one too. No end: a restart cut it short. */
export const EVENING_KEY = "evening_tidy";
export interface EveningRound {
  startedAt: string;
  endedAt: string | null;
}

const plural = (n: number, word: string) => `${String(n)} ${word}${n > 1 ? "s" : ""}`;

/** Runs analysis, reflection and purge in the background. Returns a function that stops them. */
export function startLearningJobs(deps: LearningDeps & { client: SqlClient }, config: JobsConfig): () => void {
  const { db, log, selfId } = deps;
  let running = false;
  let lastPurgeAt = 0;
  let analysisRetryAt = 0;
  let reflectionRetryAt = 0;
  let analysisStop: JobsState["analysisStop"] = null;
  let packet: JobsState["packet"] = null;
  let read = 0;
  let reading: PublishedRead[] = [];
  let pass: PublishedPass | null = null;
  let lastPass: JobsState["lastPass"] = null;
  const startedAt = Date.now();
  const firstPassMs = config.firstPassMs ?? MINUTE;
  let nextTickAt = startedAt + firstPassMs;

  /** Tells the site where the jobs stand; never stops a job. */
  let shown: { step: JobsState["step"]; since: string | null } = { step: null, since: null };
  async function publish(step: JobsState["step"]): Promise<void> {
    // A step published again (a new packet) keeps its start.
    if (step !== shown.step) shown = { step, since: step ? new Date().toISOString() : null };
    const state: JobsState = {
      nextTickAt: new Date(nextTickAt).toISOString(),
      tickMs: TICK_MS,
      step,
      stepSince: shown.since,
      analysisRetryAt: analysisRetryAt > Date.now() ? new Date(analysisRetryAt).toISOString() : null,
      reflectionRetryAt: reflectionRetryAt > Date.now() ? new Date(reflectionRetryAt).toISOString() : null,
      cooling: deps.ai.cooling().map((c) => ({ id: c.id, reason: c.reason, until: c.until.toISOString() })),
      selfId,
      tidyExtra: OLD_DOSSIERS_PER_EVENING,
      analysisStop: analysisRetryAt > Date.now() ? analysisStop : null,
      packet: step === "analyse" ? packet : null,
      read: step === "analyse" ? read : 0,
      reading: step === "analyse" ? reading : null,
      embedBatch: EMBED_BATCH,
      pass: running ? pass : null,
      lastPass,
      nextPurgeAt: new Date(lastPurgeAt + PURGE_EVERY_MS).toISOString(),
      purgeEveryMs: PURGE_EVERY_MS,
    };
    await writeBotState(db, "jobs", state).catch((err: unknown) => {
      log.warn({ err }, "jobs state not published");
    });
  }

  /** The analysis's report, or what held it: the pause, or a catch-up holding the lock. */
  async function analyseNow(pull: Pull | null): Promise<AnalysisReport | "pause" | "catchup"> {
    if (Date.now() < analysisRetryAt) return "pause";
    const spent = await aiCostSince(db, ["analysis"], new Date(Date.now() - DAY));
    const budgetUsd = config.analysisBudgetUsd() - spent;
    if (budgetUsd <= 0) {
      await noteBudgetReached(db, "analysis", spent, config.analysisBudgetUsd());
      log.info({ spent }, "analysis budget spent for today");
      analysisRetryAt = Date.now() + RETRY_MS;
      analysisStop = "budget";
      return "pause";
    }
    const lock = await withAdvisoryLock(deps.client, ANALYSIS_LOCK, () => runAnalysis(deps, {
        budgetUsd,
        pull,
        retryMs: RETRY_MS,
        onReady: (reads) => {
          reading = reads;
          void publish("analyse");
        },
        onPacket: (p) => {
          packet = { ...p, since: new Date().toISOString() };
          void publish("analyse");
        },
        onBatch: (p) => {
          read = p.messages;
        },
      }),
    );
    if (!lock.acquired) {
      log.info("analysis already running in another process");
      return "catchup";
    }
    if (lock.value.failed) {
      analysisRetryAt = lock.value.retryAt?.getTime() ?? Date.now() + RETRY_MS;
      analysisStop = "failure";
    }
    return lock.value;
  }

  /** Where the evening's round stands: to do, done, or cut short by a restart. */
  async function eveningRound(): Promise<"due" | "done" | "cut"> {
    const round = await readBotStateKey<EveningRound>(db, EVENING_KEY);
    // Even once midnight has passed.
    if (round?.endedAt === null) return "cut";
    const at = round ? new Date(round.startedAt) : await lastTidyAt(db);
    return doneSinceHour(new Date(), at, deps.timezone, config.reflectionHours().evening) ? "done" : "due";
  }

  /** The evening's reflection is written, but a restart came before the round began. */
  async function roundMissed(): Promise<boolean> {
    return doneSinceHour(new Date(), (await lastReflections(db)).evening, deps.timezone, config.reflectionHours().evening);
  }

  async function tick(): Promise<void> {
    // The interval fires every 5 minutes from the start, the first tick a minute in.
    nextTickAt = startedAt + Math.ceil((Date.now() - startedAt + 1) / TICK_MS) * TICK_MS;
    if (running) return;
    running = true;
    const now = new Date();
    const current: PublishedPass = { startedAt: now.toISOString(), reflection: null, steps: {} };
    pass = current;
    /** Notes what a step did, for « En attente ». */
    let since = Date.now();
    const begin = async (step: PassStep) => {
      since = Date.now();
      await publish(step);
    };
    const end = (step: PassStep, note: string, held?: "pause" | "catchup", read?: PassStepDone["read"]) => {
      const before = current.steps[step];
      current.steps[step] = { ms: (before?.ms ?? 0) + Date.now() - since, note: [before?.note, note].filter(Boolean).join(", "), ...(held ? { held } : {}), ...(read ? { read } : {}), endedAt: new Date().toISOString() };
    };
    /** Every dossier that needs it, then the reports, then the team's meeting. */
    async function tidyEvening(failure: unknown): Promise<void> {
      const startedAt = new Date().toISOString();
      await writeBotState(db, EVENING_KEY, { startedAt, endedAt: null } satisfies EveningRound);
      try {
        await begin("rangement");
        const ids = await dossiersToTidy(db, OLD_DOSSIERS_PER_EVENING, selfId);
        const report = await tidyDossiers(deps, ids, "nightly", TIDY_BUDGET_USD, undefined, undefined, (index, of, memberId) => {
          current.tidy = { index, of, memberId, since: new Date().toISOString() };
          void publish("rangement");
        });
        delete current.tidy;
        log.info({ ...report, withoutReflection: failure !== null }, "evening tidy done");
        await deps.onTidied?.(report).catch((err: unknown) => {
          log.warn({ err }, "evening tidy not told");
        });
        // The day's fragments and the tidy's changes, in one rewrite per dossier: still the tidy.
        const stale = await staleSummaries(db);
        const budgetUsd = config.analysisBudgetUsd() - (await aiCostSince(db, ["analysis"], new Date(Date.now() - DAY)));
        let rewritten = 0;
        if (stale.length > 0 && budgetUsd > 0) {
          rewritten = await refreshSummaries(deps, stale, { costUsd: 0 }, { budgetUsd });
          log.info({ members: stale.length, rewritten }, "evening summaries rewritten");
        }
        end("rangement", `${plural(report.dossiers, "dossier")} rangé${report.dossiers > 1 ? "s" : ""}${rewritten ? `, ${plural(rewritten, "rapport")} réécrit${rewritten > 1 ? "s" : ""}` : ""}`);
        if (failure !== null) {
          const n = report.dossiers;
          await recordEvent(db, {
            kind: "tidy",
            summary: `${LEARNING_NOTES.tidyWithoutReflection} : ${String(n)} dossier${n > 1 ? "s" : ""} rangé${n > 1 ? "s" : ""}, la réflexion reprend à ${clock(new Date(reflectionRetryAt), deps.timezone)}`,
            data: { dossiers: n, of: ids.length, error: failure instanceof Error ? failure.message : JSON.stringify(failure), reflectionRetryAt: new Date(reflectionRetryAt).toISOString() },
          });
        }
        // Stopped by its budget: the journal says how far it got; the rest stay on the list for the next one.
        if (report.dossiers < ids.length && report.costUsd >= TIDY_BUDGET_USD) {
          const left = ids.length - report.dossiers;
          await recordEvent(db, {
            kind: "budget",
            summary: `Rangement arrêté par son budget : ${String(report.dossiers)} dossiers sur ${String(ids.length)}, ${left > 1 ? `les ${String(left)} autres` : "le dernier"} au prochain rangement`,
            data: { task: "tidy", dossiers: report.dossiers, of: ids.length, spent: report.costUsd, cap: TIDY_BUDGET_USD },
          });
        }
      } finally {
        await writeBotState(db, EVENING_KEY, { startedAt, endedAt: new Date().toISOString() } satisfies EveningRound);
        // Even after a round that failed. Several minutes of talk: the next pass doesn't wait for it.
        void deps.onEveningDone?.().catch((err: unknown) => {
          log.warn({ err }, "evening meeting not held");
        });
      }
    }
    try {
      current.reflection = now.getTime() >= reflectionRetryAt ? dueReflection(now, await lastReflections(db), deps.timezone, config.reflectionHours()) : null;
      const due = current.reflection;

      if (now.getTime() - lastPurgeAt >= PURGE_EVERY_MS) {
        await begin("purge");
        let purged = 0;
        if (config.retentionDays !== undefined) {
          purged = await purgeMessages(db, new Date(now.getTime() - config.retentionDays * DAY));
          if (purged > 0) log.info({ purged }, "old messages purged");
        }
        lastPurgeAt = now.getTime();
        await expirePlannedOperations(db, new Date(now.getTime() - 30 * DAY));
        await expireFollowUps(db, now);
        await purgeDeploySteps(db, new Date(now.getTime() - 30 * DAY));
        end("purge", purged > 0 ? `${plural(purged, "vieux message")} effacés, propositions et suivis expirés` : "propositions et suivis expirés");
      }

      if (config.embedding && (await vectorStoreReady(db))) {
        await begin("vecteurs");
        const embedded = await embedNew(config.embedding);
        end("vecteurs", embedded > 0 ? `${plural(embedded, "fragment")} indexé${embedded > 1 ? "s" : ""}` : "");
      }

      // Someone took facts off their profile: the model rereads the summary, rewritten only if it still says them.
      const corrected = await summariesToCheck(db);
      if (corrected.length > 0) {
        await begin("résumés");
        const { rewritten, kept } = await checkSummaries(deps, corrected, { costUsd: 0 });
        log.info({ members: corrected.length, rewritten, kept }, "summaries checked after corrections");
        end("résumés", `${plural(corrected.length, "rapport")} relu${corrected.length > 1 ? "s" : ""}${rewritten ? `, ${String(rewritten)} réécrit${rewritten > 1 ? "s" : ""}` : ""}${kept ? `, ${String(kept)} gardé${kept > 1 ? "s" : ""}` : ""}`);
      }

      // Dossiers from before the cards: their summary is rewritten once, with the card, within the analysis budget.
      const unfilled = await cardsToFill(db);
      if (unfilled.length > 0) {
        const budgetUsd = config.analysisBudgetUsd() - (await aiCostSince(db, ["analysis"], new Date(Date.now() - DAY)));
        if (budgetUsd > 0) {
          await begin("résumés");
          const filled = await refreshSummaries(deps, unfilled, { costUsd: 0 }, { budgetUsd });
          log.info({ members: unfilled.length, filled }, "cards filled");
          end("résumés", filled ? `${plural(filled, "fiche")} remplie${filled > 1 ? "s" : ""}` : "");
        }
      }

      // Finished conversations are analysed right away, long or heavy ones in part; a reflection pulls in the ongoing ones.
      if (await oldestPendingAt(db)) {
        packet = null;
        read = 0;
        reading = [];
        await begin("analyse");
        const report = await analyseNow(due !== null ? { rule: "reflection" } : null);
        if (typeof report === "string") end("analyse", "", report);
        else end("analyse", report.messages > 0 ? `${plural(report.messages, "message")} lu${report.messages > 1 ? "s" : ""}, ${plural(report.facts, "fragment")}${report.failed ? ", un paquet raté" : ""}` : report.failed ? "un paquet raté" : "", undefined, { messages: report.messages, facts: report.facts, failed: report.failed });
      }

      if (due) {
        // Reflection first: it reads the fragments learned today, before the tidy rewrites or merges them.
        await begin("réflexion");
        let done = false;
        let failure: unknown = null;
        try {
          const options = {
            retryMs: RETRY_MS,
            onRead: (reads: ReflectionReads) => {
              current.reflectionReads = reads;
              void publish("réflexion");
            },
            onStage: (stage: ReflectionStage, stages: ReflectionStage[]) => {
              current.reflectionStage = { stage, stages };
              void publish("réflexion");
            },
          };
          done = due === "evening" ? await runReflection(deps, options) : await runMiddayReflection(deps, options);
          // Nothing happened: look again in an hour.
          if (!done) reflectionRetryAt = now.getTime() + RETRY_MS;
        } catch (error) {
          failure = error;
          reflectionRetryAt = error instanceof ReflectionFailed ? error.retryAt.getTime() : now.getTime() + RETRY_MS;
          log.error({ err: error }, "reflection failed");
        }
        const kind = due === "evening" ? "réflexion du soir" : "réflexion de midi";
        end("réflexion", done ? kind : failure !== null ? `${kind} ratée, nouvel essai à ${clock(new Date(reflectionRetryAt), deps.timezone)}` : "");
        // The tidy doesn't wait for a failed reflection, and runs once an evening even when the reflection comes back later.
        if (due === "evening" && (done || failure !== null) && (await eveningRound()) !== "done") await tidyEvening(failure);
      } else {
        const round = await eveningRound();
        if (round === "cut" || (round === "due" && (await roundMissed()))) {
          log.info("evening tidy taken up again after a restart");
          await tidyEvening(null);
        }
      }
    } catch (error) {
      log.error({ err: error }, "learning job failed");
    } finally {
      running = false;
      lastPass = { startedAt: current.startedAt, ms: Date.now() - now.getTime(), steps: current.steps };
      pass = null;
      await publish(null);
    }
  }

  /** Gives new fragments their vector, a batch per tick, and drops those of replaced ones. Returns how many got one. */
  async function embedNew(embedding: EmbeddingConfig): Promise<number> {
    const dropped = await dropStaleEmbeddings(db);
    if (dropped > 0) log.info({ dropped }, "stale vectors dropped");
    const facts = await factsToEmbed(db, EMBED_BATCH);
    if (facts.length === 0) return 0;
    const outcome = await embedTexts(embedding, facts.map((f) => f.content));
    await recordAiUsage(db, [{ ...outcome.usage, runId: randomUUID(), detail: `${String(facts.length)} fragments` }]);
    if (!outcome.vectors) {
      log.warn({ error: outcome.usage.error }, "embedding failed");
      return 0;
    }
    await saveEmbeddings(db, embedding.model, facts.map((f, i) => ({ factId: f.id, vector: outcome.vectors?.[i] ?? [] })));
    return facts.length;
  }

  void publish(null);
  const first = setTimeout(() => void tick(), firstPassMs);
  const interval = setInterval(() => void tick(), TICK_MS);
  return () => {
    clearTimeout(first);
    clearInterval(interval);
  };
}
