const API = "https://openrouter.ai/api/v1";

export interface GenerationCost {
  id: string;
  /** What OpenRouter billed for it, in USD. */
  costUsd: number;
}

/** What a generation really cost; null while OpenRouter doesn't know it yet (it answers 404 for a little while). */
export async function generationCost(apiKey: string, id: string, fetchImpl: typeof fetch = fetch): Promise<GenerationCost | null> {
  const response = await fetchImpl(`${API}/generation?id=${encodeURIComponent(id)}`, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`openrouter generation ${String(response.status)}: ${(await response.text()).slice(0, 200)}`);
  const body = (await response.json()) as { data?: { total_cost?: unknown } };
  const cost = body.data?.total_cost;
  return typeof cost === "number" ? { id, costUsd: cost } : null;
}

export interface AccountSnapshot {
  /** What the key spent since it was made. */
  keyUsageUsd: number;
  /** Credits bought and spent on the account: null when the key may not read them. */
  creditsUsd: number | null;
  creditsUsedUsd: number | null;
}

/** OpenRouter's own count: the key's spending, and the account's credits when it may read them. */
export async function accountSnapshot(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<AccountSnapshot> {
  const get = (path: string) => fetchImpl(`${API}${path}`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000) });
  const key = await get("/key");
  if (!key.ok) throw new Error(`openrouter key ${String(key.status)}: ${(await key.text()).slice(0, 200)}`);
  const usage = ((await key.json()) as { data?: { usage?: unknown } }).data?.usage;
  if (typeof usage !== "number") throw new Error("openrouter key: no usage in the answer");
  // Some keys may not read the account's credits (403): the balance is then left out.
  const credits = await get("/credits").catch(() => null);
  const data = credits?.ok ? ((await credits.json()) as { data?: { total_credits?: unknown; total_usage?: unknown } }).data : undefined;
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  return { keyUsageUsd: usage, creditsUsd: num(data?.total_credits), creditsUsedUsd: num(data?.total_usage) };
}
