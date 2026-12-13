import { describe, expect, it } from "vitest";
import { exchangeFromError, exchangeFromResult } from "./usage.ts";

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
