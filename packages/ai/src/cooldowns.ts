import { APICallError, NoObjectGeneratedError, ToolChoiceViolationError } from "ai";

/** Parses Groq-style reset durations: `1m26.4s`, `7.66s`, `2h3m`, `450ms`. */
export function parseResetDuration(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const pattern = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (const [, amount, unit] of value.matchAll(pattern)) {
    matched = true;
    const n = Number(amount);
    total += unit === "h" ? n * 3_600_000 : unit === "m" ? n * 60_000 : unit === "s" ? n * 1_000 : n;
  }
  return matched ? Math.ceil(total) : undefined;
}

type Headers = Record<string, string | undefined>;

interface TokenBudget {
  remaining: number;
  resetsAt: number;
}

/** The most a model takes in one minute, and how our estimates compare with what it counts. */
interface TokenCeiling {
  limit: number;
  /** Its count divided by our estimate, learned from a refusal; 1 until then. */
  scale: number;
}

/** « Limit 8000, Requested 12510 », as Groq words a request bigger than a minute's budget. */
function tooLarge(error: { statusCode?: number | undefined; message: string; responseBody?: string | undefined }): { limit: number; requested: number } | null {
  const text = `${error.message} ${error.responseBody ?? ""}`;
  const match = /Limit (\d+), Requested (\d+)/.exec(text);
  if (!match) return null;
  if (error.statusCode !== 413 && !/too large/i.test(text)) return null;
  return { limit: Number(match[1]), requested: Number(match[2]) };
}

export const DEFAULT_COOLDOWNS = {
  rateLimitedMs: 60_000,
  paymentRequiredMs: 60 * 60_000,
  unavailableMs: 60 * 60_000,
  serverErrorMs: 30_000,
  networkErrorMs: 15_000,
};

/** Remembers which models are temporarily unusable, from rate-limit headers and errors. */
export class CooldownTracker {
  private readonly now: () => number;
  private readonly until = new Map<string, { at: number; reason: string }>();
  private readonly tokens = new Map<string, TokenBudget>();
  private readonly ceilings = new Map<string, TokenCeiling>();

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** Null when the model can be called with `estimatedTokens`, otherwise why not. */
  blockedReason(id: string, estimatedTokens = 0): string | null {
    const cooldown = this.until.get(id);
    if (cooldown && cooldown.at > this.now()) return cooldown.reason;
    const ceiling = this.ceilings.get(id);
    if (ceiling && estimatedTokens * ceiling.scale > ceiling.limit) return "too_large";
    const budget = this.tokens.get(id);
    if (budget && budget.resetsAt > this.now() && budget.remaining < estimatedTokens) {
      return "token_budget";
    }
    return null;
  }

  /** Models resting right now, and until when. */
  cooling(): { id: string; reason: string; until: Date }[] {
    const now = this.now();
    return [...this.until.entries()].filter(([, c]) => c.at > now).map(([id, c]) => ({ id, reason: c.reason, until: new Date(c.at) }));
  }

  coolDown(id: string, ms: number, reason: string): void {
    const at = this.now() + ms;
    const current = this.until.get(id);
    if (!current || current.at < at) this.until.set(id, { at, reason });
  }

  /** Reads `x-ratelimit-*` headers from a successful response. */
  recordHeaders(id: string, headers: Headers | undefined): void {
    if (!headers) return;
    const remainingRequests = Number(headers["x-ratelimit-remaining-requests"]);
    if (headers["x-ratelimit-remaining-requests"] !== undefined && remainingRequests <= 0) {
      const ms = parseResetDuration(headers["x-ratelimit-reset-requests"]) ?? DEFAULT_COOLDOWNS.rateLimitedMs;
      this.coolDown(id, ms, "daily_quota");
    }
    const limitTokens = Number(headers["x-ratelimit-limit-tokens"]);
    if (limitTokens > 0) this.ceilings.set(id, { limit: limitTokens, scale: this.ceilings.get(id)?.scale ?? 1 });
    const remainingTokens = headers["x-ratelimit-remaining-tokens"];
    if (remainingTokens !== undefined) {
      const resetMs = parseResetDuration(headers["x-ratelimit-reset-tokens"]) ?? 60_000;
      this.tokens.set(id, { remaining: Number(remainingTokens), resetsAt: this.now() + resetMs });
    }
  }

  /**
   * Cools a model down after a failed call. Returns the reason that was recorded.
   * `estimatedTokens` is what the caller expected the request to weigh.
   */
  recordError(id: string, error: unknown, estimatedTokens?: number): string {
    // The model answered, just not in the expected shape: no reason to rest it.
    if (NoObjectGeneratedError.isInstance(error) || ToolChoiceViolationError.isInstance(error)) return "invalid_output";
    if (APICallError.isInstance(error)) {
      const status = error.statusCode;
      // Too big for the model's minute, whatever the wait: no cooldown, the next request this big skips it.
      const large = tooLarge(error);
      if (large) {
        const scale = estimatedTokens ? Math.max(1, large.requested / estimatedTokens) : this.ceilings.get(id)?.scale ?? 1;
        this.ceilings.set(id, { limit: large.limit, scale });
        return "too_large";
      }
      if (status === 429) {
        const headers = error.responseHeaders ?? {};
        const retryAfter = headers["retry-after"];
        const ms =
          (retryAfter !== undefined && Number.isFinite(Number(retryAfter)) ? Number(retryAfter) * 1_000 : undefined) ??
          parseResetDuration(headers["x-ratelimit-reset-requests"]) ??
          DEFAULT_COOLDOWNS.rateLimitedMs;
        this.coolDown(id, ms, "rate_limited");
        return "rate_limited";
      }
      // A passing outage, even worded « Service Unavailable »: checked before the 1 h case below.
      if (status !== undefined && status >= 500) {
        this.coolDown(id, DEFAULT_COOLDOWNS.serverErrorMs, "server_error");
        return "server_error";
      }
      // A model the provider no longer serves (a `:free` variant withdrawn…): no use asking again soon.
      if (status === 404 || /unavailable|no endpoints/i.test(`${error.message} ${error.responseBody ?? ""}`)) {
        this.coolDown(id, DEFAULT_COOLDOWNS.unavailableMs, "unavailable");
        return "unavailable";
      }
      if (status === 402) {
        this.coolDown(id, DEFAULT_COOLDOWNS.paymentRequiredMs, "no_credits");
        return "no_credits";
      }
      return `http_${String(status ?? "unknown")}`;
    }
    this.coolDown(id, DEFAULT_COOLDOWNS.networkErrorMs, "network_error");
    return "error";
  }
}
