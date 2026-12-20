const API = "https://ai-gateway.vercel.sh/v1";

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const date = (v: unknown): Date | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

export interface GatewayGenerationValue {
  id: string;
  /** What it is worth at the public price (`market_cost`). */
  marketUsd: number;
  /** What it took from the subscription (`total_cost`): Vercel's own count of the pass. */
  debitUsd: number;
}

/** A generation's value at the public price; null while the gateway doesn't know it yet (it answers 404 for a little while). */
export async function gatewayGenerationValue(apiKey: string, id: string, fetchImpl: typeof fetch = fetch): Promise<GatewayGenerationValue | null> {
  const response = await fetchImpl(`${API}/generation?id=${encodeURIComponent(id)}`, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`gateway generation ${String(response.status)}: ${(await response.text()).slice(0, 200)}`);
  const data = ((await response.json()) as { data?: { market_cost?: unknown; total_cost?: unknown } }).data;
  const market = num(data?.market_cost);
  const debit = num(data?.total_cost);
  return market === null || debit === null ? null : { id, marketUsd: market, debitUsd: debit };
}

export interface TokenPassAccount {
  /** In USD of the subscription: $5 a month for the $5 pass, which stands for $100 at the public price. */
  grantedUsd: number;
  remainingUsd: number;
  monthEndsAt: Date | null;
  windowLimitUsd: number | null;
  windowUsedUsd: number | null;
  windowStartedAt: Date | null;
  windowEndsAt: Date | null;
}

/** The gateway's own count of the pass (`/v1/credits`): the month left, and the 5-hour window. Null without a pass. */
export async function tokenPassAccount(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<TokenPassAccount | null> {
  const response = await fetchImpl(`${API}/credits`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`gateway credits ${String(response.status)}: ${(await response.text()).slice(0, 200)}`);
  const pass = ((await response.json()) as { token_pass?: { granted?: unknown; remaining?: unknown; resets_at?: unknown; window?: Record<string, unknown> | null } }).token_pass;
  const granted = num(pass?.granted);
  const remaining = num(pass?.remaining);
  if (!pass || granted === null || remaining === null) return null;
  const window = pass.window ?? null;
  return {
    grantedUsd: granted,
    remainingUsd: remaining,
    monthEndsAt: date(pass.resets_at),
    windowLimitUsd: num(window?.limit),
    windowUsedUsd: num(window?.used),
    windowStartedAt: date(window?.started_at),
    windowEndsAt: date(window?.resets_at),
  };
}

/** Every model id the gateway lists (`/v1/models`, public): the dated snapshots are among them. */
export async function gatewayModelIds(fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const response = await fetchImpl(`${API}/models`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`gateway models ${String(response.status)}`);
  const data = ((await response.json()) as { data?: { id?: unknown }[] }).data ?? [];
  return data.map((m) => m.id).filter((id): id is string => typeof id === "string");
}

/** The other dated snapshots of a pinned model (`…-1214`), its speed variants (`-fast`) left out. */
export function datedVersions(ids: string[], pinned: string): string[] {
  const base = pinned.replace(/-\d{4}$/, "");
  return ids.filter((id) => id.startsWith(`${base}-`) && /^-\d{4}$/.test(id.slice(base.length)));
}
