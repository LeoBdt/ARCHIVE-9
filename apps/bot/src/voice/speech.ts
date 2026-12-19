import { isGenerationId, type UsageRecord } from "@archive-9/ai";
import { readSpeech } from "@archive-9/core";

const OPENROUTER = "https://openrouter.ai/api/v1";
const PRICE_TTL_MS = 6 * 60 * 60_000;

export interface SpeechConfig {
  apiKey: string;
  /** OpenRouter speech model, paid per character. */
  model: string;
  voice: string;
}

interface Audio {
  rate: number;
  channels: number;
  samples: Int16Array;
}

/** The audio, or why there is none, with the call's usage either way. */
export type Spoken = ({ audio: Audio } | { audio: null; error: string }) & { usage: UsageRecord[] };

/** Turns text into speech through OpenRouter. */
export class Speech {
  private readonly config: SpeechConfig;
  private price: { perChar: number | null; at: number } | null = null;

  constructor(config: SpeechConfig) {
    this.config = config;
  }

  get model(): string {
    return this.config.model;
  }

  async say(text: string): Promise<Spoken> {
    const { apiKey, model, voice } = this.config;
    const started = Date.now();
    try {
      const response = await fetch(`${OPENROUTER}/audio/speech`, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        // Only hosts that don't keep or train on what they read.
        body: JSON.stringify({ model, voice, input: text, response_format: "pcm", provider: { data_collection: "deny" } }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`openrouter speech ${String(response.status)}: ${(await response.text()).slice(0, 200)}`);
      const audio = readSpeech(new Uint8Array(await response.arrayBuffer()), response.headers.get("content-type"));
      // The id, when OpenRouter sends it, gets the exact cost afterwards.
      const id = response.headers.get("x-generation-id");
      return { audio, usage: [{ ...this.record(text, Date.now() - started, null, await this.perChar()), generationIds: [id].filter(isGenerationId) }] };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { audio: null, error, usage: [this.record(text, Date.now() - started, error, null)] };
    }
  }

  /** The model's price per character, from OpenRouter's list, refreshed a few times a day. */
  private async perChar(): Promise<number | null> {
    if (this.price && Date.now() - this.price.at < PRICE_TTL_MS) return this.price.perChar;
    try {
      const response = await fetch(`${OPENROUTER}/models?output_modalities=speech`, { headers: { authorization: `Bearer ${this.config.apiKey}` }, signal: AbortSignal.timeout(10_000) });
      const body = (await response.json()) as { data?: { id: string; pricing?: { prompt?: string } }[] };
      const price = Number(body.data?.find((m) => m.id === this.config.model)?.pricing?.prompt);
      this.price = { perChar: Number.isFinite(price) ? price : null, at: Date.now() };
    } catch {
      this.price = { perChar: this.price?.perChar ?? null, at: Date.now() };
    }
    return this.price.perChar;
  }

  private record(text: string, durationMs: number, error: string | null, perChar: number | null): UsageRecord {
    const chars = text.length;
    return {
      task: "voice",
      provider: "openrouter",
      model: this.config.model,
      upstreamProvider: null,
      fallbackReason: null,
      // Speech is billed per character: they stand in for tokens.
      inputTokens: chars,
      outputTokens: 0,
      reasoningTokens: 0,
      costUsd: error ? 0 : perChar === null ? null : chars * perChar,
      costSource: error || perChar !== null ? "estimated" : null,
      durationMs,
      status: error ? "error" : "ok",
      error: error?.slice(0, 1_000) ?? null,
    };
  }
}
