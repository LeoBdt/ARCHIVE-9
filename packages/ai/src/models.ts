import { createGateway } from "@ai-sdk/gateway";
import { createGroq } from "@ai-sdk/groq";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { wrapLanguageModel, type JSONValue, type LanguageModel, type LanguageModelMiddleware } from "ai";
import { generationFetch } from "./generations.ts";
import type { ModelRef } from "./routes.ts";

export interface ProviderConfig {
  openrouterApiKey: string;
  groqApiKey: string;
  /** Vercel AI Gateway, scoped to the Token Pass. Unset: gateway links are dropped from the chains. */
  gatewayApiKey?: string | undefined;
  /** Upstream providers tried first behind OpenRouter, e.g. `["deepinfra", "coreweave"]`. */
  openrouterProviderOrder: string[];
  /** Upstream providers OpenRouter never uses. */
  openrouterProviderIgnore?: string[];
}

export interface ResolvedModel {
  model: LanguageModel;
  providerOptions: Record<string, Record<string, JSONValue>>;
}

export type ModelResolver = (ref: ModelRef) => ResolvedModel;

/** Where the Token Pass is served: a request routed elsewhere would bill credits instead. */
export const TOKEN_PASS_PROVIDER = "token-pass";

const disabled = (options: unknown) =>
  (options as { openrouter?: { reasoning?: { enabled?: unknown } } } | undefined)?.openrouter?.reasoning?.enabled === false;

/**
 * Low reasoning, as DeepSeek gets on OpenRouter; none where a task turns it off for OpenRouter
 * (tidy, summary, welcome), so a route moved to the gateway keeps its setting.
 */
const gatewayReasoning: LanguageModelMiddleware = {
  transformParams: ({ params }) => {
    if (!disabled(params.providerOptions)) return Promise.resolve({ ...params, reasoning: params.reasoning ?? "low" });
    // `reasoning: "none"` alone is ignored by the pass (GLM still thought 1,750 tokens): only its own switch works.
    return Promise.resolve({ ...params, reasoning: "none", providerOptions: { ...params.providerOptions, tokenPass: { thinking: { type: "disabled" } } } });
  },
};

/** Models whose weights are public, served by many hosts at various precisions. */
const openWeights = (model: string) => !/^(google|anthropic|x-ai)\//.test(model) && !/^openai\/(?!gpt-oss)/.test(model);

export function createModelResolver(config: ProviderConfig): ModelResolver {
  const openrouter = createOpenRouter({ apiKey: config.openrouterApiKey, fetch: generationFetch() });
  const groq = createGroq({ apiKey: config.groqApiKey });
  const gateway = config.gatewayApiKey ? createGateway({ apiKey: config.gatewayApiKey, fetch: generationFetch() }) : null;

  return (ref): ResolvedModel => {
    if (ref.provider === "gateway") {
      if (!gateway) throw new Error(`${ref.id} needs AI_GATEWAY_API_KEY`);
      // Only the pass: even a key that could spend credits never does.
      return { model: wrapLanguageModel({ model: gateway(ref.model), middleware: gatewayReasoning }), providerOptions: { gateway: { only: [TOKEN_PASS_PROVIDER] } } };
    }
    if (ref.provider === "groq") {
      return { model: groq(ref.model), providerOptions: { groq: { reasoningEffort: "low" } } };
    }
    return {
      model: openrouter(ref.model, {
        usage: { include: true },
        reasoning: { effort: "low" },
        provider: {
          // A route that names its hosts uses them and nothing else, whatever their quantisation.
          ...(ref.hosts ? { order: ref.hosts, allow_fallbacks: false } : { order: config.openrouterProviderOrder, allow_fallbacks: true }),
          ...(config.openrouterProviderIgnore?.length ? { ignore: config.openrouterProviderIgnore } : {}),
          // Hosts that would drop a parameter are skipped: some answer in plain text when a tool call is required.
          // The free router picks its own model, so it can't promise anything.
          require_parameters: ref.model !== "openrouter/free",
          data_collection: "deny",
          // gpt-oss ships in 4-bit: for it, fp4 is the real model, not a degraded copy.
          // Closed models (Gemini…) are served by their maker, with no quantization listed: a filter would leave no host.
          ...(ref.hosts || !openWeights(ref.model) ? {} : { quantizations: ref.model.startsWith("openai/gpt-oss") ? ["fp4", "fp8", "fp16", "bf16"] : ["fp8", "fp16", "bf16"] }),
        },
      }),
      providerOptions: {},
    };
  };
}
