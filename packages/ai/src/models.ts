import { createGroq } from "@ai-sdk/groq";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModel } from "ai";
import { generationFetch } from "./generations.ts";
import type { ModelRef } from "./routes.ts";

export interface ProviderConfig {
  openrouterApiKey: string;
  groqApiKey: string;
  /** Upstream providers tried first behind OpenRouter, e.g. `["deepinfra", "coreweave"]`. */
  openrouterProviderOrder: string[];
  /** Upstream providers OpenRouter never uses. */
  openrouterProviderIgnore?: string[];
}

export interface ResolvedModel {
  model: LanguageModel;
  providerOptions: Record<string, Record<string, string | number | boolean>>;
}

export type ModelResolver = (ref: ModelRef) => ResolvedModel;

export function createModelResolver(config: ProviderConfig): ModelResolver {
  const openrouter = createOpenRouter({ apiKey: config.openrouterApiKey, fetch: generationFetch() });
  const groq = createGroq({ apiKey: config.groqApiKey });

  return (ref): ResolvedModel => {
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
          ...(ref.hosts ? {} : { quantizations: ref.model.startsWith("openai/gpt-oss") ? ["fp4", "fp8", "fp16", "bf16"] : ["fp8", "fp16", "bf16"] }),
        },
      }),
      providerOptions: {},
    };
  };
}
