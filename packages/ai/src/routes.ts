export const PROVIDERS = ["openrouter", "groq", "gateway"] as const;
export type ProviderName = (typeof PROVIDERS)[number];

export interface ModelRef {
  provider: ProviderName;
  model: string;
  /** OpenRouter hosts to use, in order, and no others (`model@cerebras|deepinfra`). */
  hosts?: string[];
  /** `provider:model` (with its hosts), used as a key for cooldowns and logs. */
  id: string;
}

export function parseModelRef(value: string): ModelRef {
  const trimmed = value.trim();
  const separator = trimmed.indexOf(":");
  const provider = trimmed.slice(0, separator);
  const [model = "", hostList] = trimmed.slice(separator + 1).split("@");
  const hosts = hostList?.split("|").map((h) => h.trim()).filter(Boolean);
  if (separator <= 0 || !model || !(PROVIDERS as readonly string[]).includes(provider) || (hostList !== undefined && (provider !== "openrouter" || !hosts?.length))) {
    throw new Error(`Invalid model reference "${value}", expected provider:model or openrouter:model@host|host`);
  }
  return hosts ? { provider: provider as ProviderName, model, hosts, id: `${provider}:${model}@${hosts.join("|")}` } : { provider: provider as ProviderName, model, id: `${provider}:${model}` };
}

/** Parses a comma-separated fallback chain such as `openrouter:a,groq:b`. */
export function parseRoute(value: string): ModelRef[] {
  const refs = value.split(",").filter((part) => part.trim()).map(parseModelRef);
  if (refs.length === 0) throw new Error("A route needs at least one model");
  return refs;
}

/** Short model name for display, e.g. `gpt-oss-120b`. */
export function shortModelName(ref: ModelRef): string {
  return ref.model.split("/").pop() ?? ref.model;
}
