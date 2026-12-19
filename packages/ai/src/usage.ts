import type { AiCallStatus, AiTask, CostSource } from "@archive-9/core";
import { NoObjectGeneratedError, ToolChoiceViolationError, type LanguageModelUsage } from "ai";
import { isGenerationId } from "./generations.ts";
import type { ModelRef } from "./routes.ts";

export interface UsageRecord {
  task: AiTask;
  provider: string;
  model: string;
  upstreamProvider: string | null;
  /** The model a router really used (openrouter/free picks one), when it differs. */
  servedModel?: string | null;
  fallbackReason: string | null;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number | null;
  /** Null with a null cost: nobody said. */
  costSource?: CostSource | null;
  /** OpenRouter's id of each step, to ask for the exact cost afterwards. */
  generationIds?: string[];
  durationMs: number;
  status: AiCallStatus;
  error: string | null;
  /** What the model received and gave back, whole, for the journal. */
  exchange?: AiExchange | null;
}

export interface AiExchange {
  request: unknown;
  steps: { text: string | null; reasoning: string | null; toolCalls: { tool: string; input: unknown }[]; toolResults: { tool: string; output: unknown }[] }[];
  errorBody: string | null;
}

interface StepLike {
  text?: string;
  providerMetadata?: Record<string, unknown> | undefined;
  response?: { id?: string | undefined; modelId?: string | undefined };
  reasoningText?: string | undefined;
  toolCalls?: readonly { toolName: string; input: unknown }[];
  toolResults?: readonly { toolName: string; output: unknown }[];
  request?: { body?: unknown };
}

interface ResultLike extends StepLike {
  totalUsage: LanguageModelUsage;
  steps?: readonly StepLike[];
}

/** The request body as sent, parsed when it is JSON. */
function body(value: unknown): unknown {
  if (typeof value !== "string") return value ?? null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

const textOrNull = (value: string | undefined) => (value?.trim().length ? value : null);

/** The first request (later ones repeat it with the tool results) and every step's output. */
export function exchangeFromResult(result: StepLike & { steps?: readonly StepLike[] }): AiExchange {
  const steps = result.steps?.length ? result.steps : [result];
  return {
    request: body(steps[0]?.request?.body ?? result.request?.body),
    steps: steps.map((s) => ({
      text: textOrNull(s.text),
      reasoning: textOrNull(s.reasoningText),
      toolCalls: (s.toolCalls ?? []).map((c) => ({ tool: c.toolName, input: c.input })),
      toolResults: (s.toolResults ?? []).map((r) => ({ tool: r.toolName, output: r.output })),
    })),
    errorBody: null,
  };
}

/** What a failed call sent and got back, when the error carries it. */
export function exchangeFromError(error: unknown): AiExchange | null {
  if (typeof error !== "object" || error === null) return null;
  const e = error as { requestBodyValues?: unknown; responseBody?: unknown; text?: unknown };
  const errorBody = typeof e.responseBody === "string" ? e.responseBody : typeof e.text === "string" ? e.text : null;
  if (e.requestBodyValues === undefined && errorBody === null) return null;
  return { request: e.requestBodyValues ?? null, steps: [], errorBody };
}

interface OpenRouterMeta {
  provider?: unknown;
  usage?: { cost?: unknown };
}

function openrouterMeta(step: StepLike): OpenRouterMeta | undefined {
  const meta: unknown = step.providerMetadata?.openrouter;
  return typeof meta === "object" && meta !== null ? meta : undefined;
}

/**
 * What the call cost, every step summed: the result's own metadata is the last step's only,
 * so a reply with tools used to count its last step alone. Null when a step didn't say.
 */
export function stepsCost(result: ResultLike): number | null {
  const steps = result.steps?.length ? result.steps : [result];
  let total = 0;
  for (const step of steps) {
    const cost = openrouterMeta(step)?.usage?.cost;
    if (typeof cost !== "number") return null;
    total += cost;
  }
  return total;
}

export function generationIdsOf(result: ResultLike): string[] {
  const steps = result.steps?.length ? result.steps : [result];
  return steps.map((s) => s.response?.id).filter(isGenerationId);
}

export function usageFromResult(
  task: AiTask,
  ref: ModelRef,
  result: ResultLike,
  durationMs: number,
  fallbackReason: string | null,
): UsageRecord {
  const meta = openrouterMeta(result);
  const cost = ref.provider === "groq" ? 0 : stepsCost(result);
  const served = result.response?.modelId;
  return {
    task,
    provider: ref.provider,
    model: ref.model,
    servedModel: served && served !== ref.model && !ref.model.endsWith(served) ? served : null,
    upstreamProvider: typeof meta?.provider === "string" ? meta.provider : null,
    fallbackReason,
    inputTokens: result.totalUsage.inputTokens ?? 0,
    outputTokens: result.totalUsage.outputTokens ?? 0,
    reasoningTokens: result.totalUsage.outputTokenDetails.reasoningTokens ?? 0,
    costUsd: cost,
    costSource: ref.provider === "groq" ? "free" : cost === null ? null : "reported",
    generationIds: ref.provider === "openrouter" ? generationIdsOf(result) : [],
    durationMs,
    status: "ok",
    error: null,
    exchange: exchangeFromResult(result),
  };
}

export function usageFromError(
  task: AiTask,
  ref: ModelRef,
  reason: string,
  error: unknown,
  durationMs: number,
): UsageRecord {
  // An answer that didn't parse: the model did answer, and `generateText` throws with its usage and text.
  const unparsed = NoObjectGeneratedError.isInstance(error) ? error : null;
  const served = unparsed?.response?.modelId;
  return {
    task,
    provider: ref.provider,
    model: ref.model,
    servedModel: served && served !== ref.model && !ref.model.endsWith(served) ? served : null,
    upstreamProvider: null,
    fallbackReason: null,
    inputTokens: unparsed?.usage?.inputTokens ?? 0,
    outputTokens: unparsed?.usage?.outputTokens ?? 0,
    reasoningTokens: unparsed?.usage?.outputTokenDetails.reasoningTokens ?? 0,
    // The cost comes with the provider's metadata, which the error doesn't carry: it is asked for afterwards.
    costUsd: ref.provider === "groq" ? 0 : null,
    costSource: ref.provider === "groq" ? "free" : null,
    generationIds: ref.provider === "openrouter" ? errorGenerationIds(error) : [],
    durationMs,
    status: reason === "rate_limited" ? "rate_limited" : "error",
    error: `${error instanceof Error ? error.message : String(error)}${finishNote(error)}`,
    exchange: unparsed ? { request: null, steps: [{ text: textOrNull(unparsed.text), reasoning: null, toolCalls: [], toolResults: [] }], errorBody: null } : exchangeFromError(error),
  };
}

/**
 * The last call answered, but nothing usable came out: empty, cut short or broken JSON.
 * Unlike a network error, a smaller request can go through.
 */
export function isBadOutput(usage: readonly UsageRecord[]): boolean {
  const last = usage.at(-1);
  return last?.status === "error" && /^rejected output|^No object generated/.test(last.error ?? "");
}

/** The ids an error still carries: an answer that didn't parse, or a header of the failed response. */
function errorGenerationIds(error: unknown): string[] {
  if (NoObjectGeneratedError.isInstance(error)) return [error.response?.id].filter(isGenerationId);
  const headers = (error as { responseHeaders?: Record<string, string> } | null)?.responseHeaders;
  return [headers?.["x-generation-id"]].filter(isGenerationId);
}

/** A tool call that never came, or JSON that doesn't parse, is often an answer cut short: say how the model stopped. */
function finishNote(error: unknown): string {
  if (ToolChoiceViolationError.isInstance(error)) return ` (fin : ${error.finishReason})`;
  return NoObjectGeneratedError.isInstance(error) && error.finishReason ? ` (fin : ${error.finishReason})` : "";
}
