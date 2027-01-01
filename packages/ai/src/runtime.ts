import type { ModelTask } from "@archive-9/core";
import type { LanguageModelUsage } from "ai";
import { CooldownTracker } from "./cooldowns.ts";
import { withGenerations } from "./generations.ts";
import type { ModelResolver, ResolvedModel } from "./models.ts";
import type { ModelRef } from "./routes.ts";
import { usageFromError, usageFromResult, type UsageRecord } from "./usage.ts";

/** Groq is used on its free tier; on OpenRouter only `:free` models and the free router cost nothing. */
export function isPaidModel(ref: ModelRef): boolean {
  return ref.provider === "openrouter" && !ref.model.endsWith(":free") && ref.model !== "openrouter/free";
}

export type Routes = Record<ModelTask, ModelRef[]>;

interface CallResult {
  totalUsage: LanguageModelUsage;
  providerMetadata?: Record<string, unknown> | undefined;
  response: { headers?: Record<string, string> | undefined; modelId?: string | undefined };
}

export type GenerateOutcome<R> =
  | { ok: true; result: R; ref: ModelRef; isFallback: boolean; usage: UsageRecord[] }
  /** `skipped`: the models that weren't even called, and why (cooling down, too big, budget…). */
  | { ok: false; usage: UsageRecord[]; skipped: string[] };

export interface GenerateOptions {
  /** Rough size of the request, to skip a model whose minute budget is too low. */
  estimatedTokens?: number;
  /** Returns false when the result is unusable (e.g. invalid output) to try the next model. */
  accept?: (result: CallResult) => boolean;
  /** Why a rejected result was rejected, kept with the error. */
  explain?: (result: CallResult) => string;
  /** Only free models: the daily budget for this task is spent. */
  freeOnly?: boolean;
  /** Only the models it says yes to: what is sent was agreed to for one of them, not for the next in line. */
  only?: (ref: ModelRef) => boolean;
  /** Errors worth one more try on the same model before moving down the chain. */
  retrySame?: (error: unknown) => boolean;
  /** Once true, a failure ends the chain: a reply that already spoke must not speak twice. */
  stopAfterFailure?: () => boolean;
}

/** Runs AI tasks over their fallback chain, skipping models that are cooling down. */
export class AiRuntime {
  private readonly routes: Routes;
  private readonly resolve: ModelResolver;
  private readonly tracker: CooldownTracker;
  private readonly now: () => number;

  constructor(routes: Routes, resolve: ModelResolver, tracker = new CooldownTracker(), now: () => number = Date.now) {
    this.routes = routes;
    this.resolve = resolve;
    this.tracker = tracker;
    this.now = now;
  }

  primary(task: ModelTask): ModelRef | undefined {
    return this.routes[task][0];
  }

  /** Every task's chain, first model first: what it would call, and its fallbacks. */
  chains(): { task: ModelTask; models: string[] }[] {
    return (Object.entries(this.routes) as [ModelTask, ModelRef[]][]).map(([task, refs]) => ({ task, models: refs.map((r) => r.id) }));
  }

  /** Models resting right now, and until when. */
  cooling(): { id: string; reason: string; until: Date }[] {
    return this.tracker.cooling();
  }

  async generate<R extends CallResult>(
    task: ModelTask,
    call: (model: ResolvedModel, ref: ModelRef) => Promise<R>,
    options: GenerateOptions = {},
  ): Promise<GenerateOutcome<R>> {
    const usage: UsageRecord[] = [];
    const skipped: string[] = [];
    let firstProblem: string | null = null;

    for (const [index, ref] of this.routes[task].entries()) {
      if (options.only && !options.only(ref)) {
        skipped.push(`${ref.id} not_allowed`);
        continue;
      }
      if (options.freeOnly && isPaidModel(ref)) {
        firstProblem ??= `${ref.id} budget_spent`;
        skipped.push(`${ref.id} budget_spent`);
        continue;
      }
      const blocked = this.tracker.blockedReason(ref.id, options.estimatedTokens);
      if (blocked) {
        firstProblem ??= `${ref.id} ${blocked}`;
        skipped.push(`${ref.id} ${blocked}`);
        continue;
      }

      for (let attempt = 0; ; attempt++) {
        const startedAt = this.now();
        const { ids, outcome } = await withGenerations(() => call(this.resolve(ref), ref));
        // Every generation the call made, the SDK's retries and thrown-away answers included: the check afterwards prices them all.
        const record = (u: UsageRecord): UsageRecord => ({ ...u, generationIds: [...new Set([...(u.generationIds ?? []), ...ids])] });
        if (outcome.ok) {
          const result = outcome.value;
          this.tracker.recordHeaders(ref.id, result.response.headers);
          const fallbackReason = index > 0 ? firstProblem : null;
          if (options.accept && !options.accept(result)) {
            const why = options.explain?.(result);
            usage.push(record({ ...usageFromResult(task, ref, result, this.now() - startedAt, fallbackReason), status: "error", error: why ? `rejected output: ${why}` : "rejected output" }));
            firstProblem ??= `${ref.id} invalid_output`;
            break;
          }
          usage.push(record(usageFromResult(task, ref, result, this.now() - startedAt, fallbackReason)));
          return { ok: true, result, ref, isFallback: index > 0, usage };
        }
        const error = outcome.error;
        const reason = this.tracker.recordError(ref.id, error, options.estimatedTokens);
        usage.push(record(usageFromError(task, ref, reason, error, this.now() - startedAt)));
        if (options.stopAfterFailure?.()) return { ok: false, usage, skipped };
        if (attempt === 0 && options.retrySame?.(error)) continue;
        firstProblem ??= `${ref.id} ${reason}`;
        break;
      }
    }

    return { ok: false, usage, skipped };
  }
}
