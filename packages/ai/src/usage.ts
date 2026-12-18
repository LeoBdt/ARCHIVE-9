import type { AiCallStatus, AiTask } from "@archive-9/core";
import { ToolChoiceViolationError, type LanguageModelUsage } from "ai";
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
  reasoningText?: string | undefined;
  toolCalls?: readonly { toolName: string; input: unknown }[];
  toolResults?: readonly { toolName: string; output: unknown }[];
  request?: { body?: unknown };
}

interface ResultLike extends StepLike {
  totalUsage: LanguageModelUsage;
  providerMetadata?: Record<string, unknown> | undefined;
  response?: { modelId?: string | undefined };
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

function openrouterMeta(result: ResultLike): OpenRouterMeta | undefined {
  const meta: unknown = result.providerMetadata?.openrouter;
  return typeof meta === "object" && meta !== null ? meta : undefined;
}

export function usageFromResult(
  task: AiTask,
  ref: ModelRef,
  result: ResultLike,
  durationMs: number,
  fallbackReason: string | null,
): UsageRecord {
  const meta = openrouterMeta(result);
  const cost = meta?.usage?.cost;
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
    costUsd: typeof cost === "number" ? cost : ref.provider === "groq" ? 0 : null,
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
  return {
    task,
    provider: ref.provider,
    model: ref.model,
    upstreamProvider: null,
    fallbackReason: null,
    inputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    costUsd: null,
    durationMs,
    status: reason === "rate_limited" ? "rate_limited" : "error",
    error: `${error instanceof Error ? error.message : String(error)}${finishNote(error)}`,
    exchange: exchangeFromError(error),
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

/** A tool call that never came is often an answer cut short: say how the model stopped. */
function finishNote(error: unknown): string {
  return ToolChoiceViolationError.isInstance(error) ? ` (fin : ${error.finishReason})` : "";
}
