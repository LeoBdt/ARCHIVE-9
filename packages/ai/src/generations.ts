import { AsyncLocalStorage } from "node:async_hooks";

/** OpenRouter's generation ids look like `gen-…`; other providers' ids mean nothing to it. */
export const isGenerationId = (id: unknown): id is string => typeof id === "string" && id.startsWith("gen-");
/** The AI Gateway's look like `gen_<ulid>`, and only it can price them. */
export const isGatewayGenerationId = (id: unknown): id is string => typeof id === "string" && id.startsWith("gen_");

const calls = new AsyncLocalStorage<Set<string>>();

/**
 * Runs one call and notes every OpenRouter generation it made: the SDK's own retries and
 * answers it then threw away (no tool call, broken JSON) are billed too, and only their id
 * lets us ask what they cost.
 */
export async function withGenerations<T>(run: () => Promise<T>): Promise<{ ids: string[]; outcome: { ok: true; value: T } | { ok: false; error: unknown } }> {
  const ids = new Set<string>();
  try {
    const value = await calls.run(ids, run);
    return { ids: [...ids], outcome: { ok: true, value } };
  } catch (error) {
    return { ids: [...ids], outcome: { ok: false, error } };
  }
}

/** The provider's fetch, reading the id of each answer before handing it on. */
export function generationFetch(inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const response = await inner(input, init);
    const ids = calls.getStore();
    if (!ids) return response;
    const header = response.headers.get("x-generation-id");
    if (isGenerationId(header)) {
      ids.add(header);
      return response;
    }
    if (response.headers.get("content-type")?.includes("application/json")) {
      const body = (await response.clone().json().catch(() => null)) as { id?: unknown; providerMetadata?: { gateway?: { generationId?: unknown } }; generationId?: unknown } | null;
      if (isGenerationId(body?.id)) ids.add(body.id);
      // The gateway puts it in its metadata, or beside the error.
      const gatewayId = body?.providerMetadata?.gateway?.generationId ?? body?.generationId;
      if (isGatewayGenerationId(gatewayId)) ids.add(gatewayId);
    }
    return response;
  };
}
