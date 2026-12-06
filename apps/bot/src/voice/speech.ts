import type { UsageRecord } from "@archive-9/ai";
import { readSpeech } from "@archive-9/core";

const OPENROUTER = "https://openrouter.ai/api/v1";
const PRICE_TTL_MS = 6 * 60 * 60_000;

export interface SpeechConfig {
  /** Speech through OpenRouter, paid per character. Null: Piper only. */
  openrouter: { apiKey: string; model: string; voice: string } | null;
  /** The Piper service, free and local: the fallback, or the only voice. */
  piperUrl: string | null;
}

interface Audio {
  rate: number;
  channels: number;
  samples: Int16Array;
}

/** The audio and what spoke (the OpenRouter model, or `piper`), or why nothing could. */
export type Spoken = ({ audio: Audio; engine: string } | { audio: null; error: string }) & {
  /** One per paid synthesis tried; Piper is free and left out. */
  usage: UsageRecord[];
};

/** Turns text into speech: OpenRouter first, unless `freeOnly`; Piper when it can't. */
export class Speech {
  private readonly config: SpeechConfig;
  private price: { perChar: number | null; at: number } | null = null;

  constructor(config: SpeechConfig) {
    this.config = config;
  }

  async say(text: string, options: { freeOnly: boolean }): Promise<Spoken> {
    const usage: UsageRecord[] = [];
    const { openrouter, piperUrl } = this.config;
    let error = openrouter ? "voix payante coupée : budget de la voix atteint" : "aucune voix branchée";
    if (openrouter && !options.freeOnly) {
      const started = Date.now();
      try {
        const audio = await this.openrouter(text, openrouter);
        usage.push(this.record(openrouter.model, text, Date.now() - started, null, await this.perChar(openrouter)));
        return { audio, engine: openrouter.model, usage };
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
        usage.push(this.record(openrouter.model, text, Date.now() - started, error, null));
      }
    }
    if (!piperUrl) return { audio: null, error, usage };
    try {
      return { audio: await this.piper(text, piperUrl), engine: "piper", usage };
    } catch (err) {
      return { audio: null, error: `${error} ; piper : ${err instanceof Error ? err.message : String(err)}`, usage };
    }
  }

  private async openrouter(text: string, c: NonNullable<SpeechConfig["openrouter"]>) {
    const response = await fetch(`${OPENROUTER}/audio/speech`, {
      method: "POST",
      headers: { authorization: `Bearer ${c.apiKey}`, "content-type": "application/json" },
      // Only hosts that don't keep or train on what they read.
      body: JSON.stringify({ model: c.model, voice: c.voice, input: text, response_format: "pcm", provider: { data_collection: "deny" } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`openrouter speech ${String(response.status)}: ${(await response.text()).slice(0, 200)}`);
    return readSpeech(new Uint8Array(await response.arrayBuffer()), response.headers.get("content-type"));
  }

  private async piper(text: string, url: string) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`piper ${String(response.status)}`);
    return readSpeech(new Uint8Array(await response.arrayBuffer()), response.headers.get("content-type"));
  }

  /** The model's price per character, from OpenRouter's list, refreshed a few times a day. */
  private async perChar(c: NonNullable<SpeechConfig["openrouter"]>): Promise<number | null> {
    if (this.price && Date.now() - this.price.at < PRICE_TTL_MS) return this.price.perChar;
    try {
      const response = await fetch(`${OPENROUTER}/models?output_modalities=speech`, { headers: { authorization: `Bearer ${c.apiKey}` }, signal: AbortSignal.timeout(10_000) });
      const body = (await response.json()) as { data?: { id: string; pricing?: { prompt?: string } }[] };
      const price = Number(body.data?.find((m) => m.id === c.model)?.pricing?.prompt);
      this.price = { perChar: Number.isFinite(price) ? price : null, at: Date.now() };
    } catch {
      this.price = { perChar: this.price?.perChar ?? null, at: Date.now() };
    }
    return this.price.perChar;
  }

  private record(model: string, text: string, durationMs: number, error: string | null, perChar: number | null): UsageRecord {
    const chars = text.length;
    return {
      task: "voice",
      provider: "openrouter",
      model,
      upstreamProvider: null,
      fallbackReason: null,
      // Speech is billed per character: they stand in for tokens.
      inputTokens: chars,
      outputTokens: 0,
      reasoningTokens: 0,
      costUsd: error ? 0 : perChar === null ? null : chars * perChar,
      durationMs,
      status: error ? "error" : "ok",
      error: error?.slice(0, 1_000) ?? null,
    };
  }
}
