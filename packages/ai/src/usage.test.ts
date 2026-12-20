import { GatewayRateLimitError } from "@ai-sdk/gateway";
import { NoObjectGeneratedError } from "ai";
import { describe, expect, it } from "vitest";
import { exchangeFromError, exchangeFromResult, stepsCost, usageFromError, usageFromResult } from "./usage.ts";

describe("exchanges", () => {
  it("keeps the first request and every step, whole", () => {
    const request = { body: JSON.stringify({ messages: [{ role: "system", content: "persona" }, { role: "user", content: "yo" }] }) };
    const exchange = exchangeFromResult({
      steps: [
        { request, text: "", reasoningText: "je cherche", toolCalls: [{ toolName: "searchWeb", input: { q: "météo" } }], toolResults: [{ toolName: "searchWeb", output: { results: [] } }] },
        { request: { body: "{}" }, text: "Il pleut.", toolCalls: [], toolResults: [] },
      ],
    });
    expect(exchange.request).toEqual({ messages: [{ role: "system", content: "persona" }, { role: "user", content: "yo" }] });
    expect(exchange.steps).toEqual([
      { text: null, reasoning: "je cherche", toolCalls: [{ tool: "searchWeb", input: { q: "météo" } }], toolResults: [{ tool: "searchWeb", output: { results: [] } }] },
      { text: "Il pleut.", reasoning: null, toolCalls: [], toolResults: [] },
    ]);
  });

  it("reads a single call without steps", () => {
    expect(exchangeFromResult({ text: '{"ok":true}', request: { body: "pas du json" } })).toMatchObject({ request: "pas du json", steps: [{ text: '{"ok":true}' }] });
  });

  it("keeps what a failed call sent and got back", () => {
    expect(exchangeFromError({ requestBodyValues: { model: "m" }, responseBody: "rate limited" })).toEqual({ request: { model: "m" }, steps: [], errorBody: "rate limited" });
    expect(exchangeFromError(new Error("boom"))).toBeNull();
  });
});

describe("costs", () => {
  const ref = { id: "openrouter:m", provider: "openrouter" as const, model: "m" };
  const totalUsage = { inputTokens: 300, inputTokenDetails: { cacheReadTokens: 200 }, outputTokens: 40, outputTokenDetails: { reasoningTokens: 0 } } as never;
  const step = (id: string, cost?: number) => ({ response: { id }, providerMetadata: { openrouter: { usage: cost === undefined ? {} : { cost } } } });

  it("sums every step, not only the last one", () => {
    const result = { totalUsage, ...step("gen-3", 0.003), steps: [step("gen-1", 0.001), step("gen-2", 0.002), step("gen-3", 0.003)] };
    expect(stepsCost(result)).toBeCloseTo(0.006);
    expect(usageFromResult("reply", ref, result, 10, null)).toMatchObject({ costSource: "reported", generationIds: ["gen-1", "gen-2", "gen-3"] });
  });

  it("leaves the cost unknown when a step didn't give it", () => {
    const result = { totalUsage, ...step("gen-2", 0.002), steps: [step("gen-1"), step("gen-2", 0.002)] };
    expect(usageFromResult("reply", ref, result, 10, null)).toMatchObject({ costUsd: null, costSource: null, generationIds: ["gen-1", "gen-2"] });
  });

  it("keeps the id of an answer that didn't parse, to price it afterwards", () => {
    const error = new NoObjectGeneratedError({ message: "No object generated", text: "{", response: { id: "gen-9", timestamp: new Date(), modelId: "m" }, usage: totalUsage, finishReason: "stop" });
    expect(usageFromError("reflection", ref, "error", error, 10)).toMatchObject({ costUsd: null, costSource: null, generationIds: ["gen-9"], inputTokens: 300 });
  });

  it("calls Groq free", () => {
    const result = { totalUsage, response: { id: "chatcmpl-1" } };
    expect(usageFromResult("triage", { id: "groq:g", provider: "groq", model: "g" }, result, 10, null)).toMatchObject({ costUsd: 0, costSource: "free", generationIds: [] });
  });

  it("keeps the cached part of the input, whatever the provider", () => {
    expect(usageFromResult("reply", ref, { totalUsage, ...step("gen-1", 0.001) }, 10, null)).toMatchObject({ inputTokens: 300, cachedInputTokens: 200 });
  });

  describe("Token Pass", () => {
    const pass = { id: "gateway:zai/glm-5.3", provider: "gateway" as const, model: "zai/glm-5.3" };
    const gwStep = (id: string, marketCost: string) => ({ response: { id: "aitxt-1" }, providerMetadata: { gateway: { cost: "0.0001", marketCost, generationId: id, routing: { finalProvider: "token-pass" } } } });

    it("costs no real money and keeps its value at the public price apart", () => {
      const result = { totalUsage, ...gwStep("gen_2", "0.002"), steps: [gwStep("gen_1", "0.001"), gwStep("gen_2", "0.002")] };
      expect(usageFromResult("reply", pass, result, 10, null)).toMatchObject({
        costUsd: 0,
        costSource: "token-pass",
        passUsd: 0.003,
        upstreamProvider: "token-pass",
        generationIds: ["gen_1", "gen_2"],
        cachedInputTokens: 200,
      });
    });

    it("takes nothing from the pass when it refuses, and says it as a rate limit", () => {
      const refused = new GatewayRateLimitError({ message: "Your Vercel Token Pass 5-hour limit is used up.", generationId: "gen_3" });
      expect(usageFromError("reply", pass, "pass_window", refused, 10)).toMatchObject({ costUsd: 0, costSource: "token-pass", passUsd: 0, status: "rate_limited", generationIds: ["gen_3"] });
    });
  });
});
