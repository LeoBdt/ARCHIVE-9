import { describe, expect, it } from "vitest";
import { createModelResolver } from "./models.ts";
import { parseModelRef } from "./routes.ts";

describe("createModelResolver", () => {
  const resolve = createModelResolver({ openrouterApiKey: "k1", groqApiKey: "k2", openrouterProviderOrder: ["deepinfra"], openrouterProviderIgnore: ["baidu"] });
  const routing = (id: string) => (resolve(parseModelRef(id)).model as unknown as { settings: { provider: Record<string, unknown> } }).settings.provider;

  it("skips ignored hosts and those that would drop a parameter", () => {
    expect(routing("openrouter:deepseek/deepseek-v4.1-flash")).toMatchObject({ order: ["deepinfra"], ignore: ["baidu"], require_parameters: true });
  });

  it("uses only the hosts a route names, in its order", () => {
    const provider = routing("openrouter:openai/gpt-oss-120b@cerebras|google-vertex");
    expect(provider).toMatchObject({ order: ["cerebras", "google-vertex"], allow_fallbacks: false, ignore: ["baidu"], require_parameters: true });
    expect(provider).not.toHaveProperty("quantizations");
  });

  it("filters precision only for open models: Gemini lists none and would find no host", () => {
    expect(routing("openrouter:google/gemini-3.1-flash-lite")).not.toHaveProperty("quantizations");
    expect(routing("openrouter:deepseek/deepseek-v4.1-flash")).toHaveProperty("quantizations", ["fp8", "fp16", "bf16"]);
    expect(routing("openrouter:openai/gpt-oss-20b")).toHaveProperty("quantizations", ["fp4", "fp8", "fp16", "bf16"]);
  });

  it("lets the free router pick any host", () => {
    expect(routing("openrouter:openrouter/free")).toMatchObject({ require_parameters: false });
  });

  it("builds Groq models with low reasoning effort", () => {
    const { model, providerOptions } = resolve(parseModelRef("groq:openai/gpt-oss-20b"));
    expect(typeof model === "object" && model.modelId).toBe("openai/gpt-oss-20b");
    expect(providerOptions).toEqual({ groq: { reasoningEffort: "low" } });
  });

  it("builds OpenRouter models", () => {
    const { model, providerOptions } = resolve(parseModelRef("openrouter:deepseek/deepseek-v4.1-flash"));
    expect(typeof model === "object" && model.provider).toContain("openrouter");
    expect(providerOptions).toEqual({});
  });

  it("keeps the gateway on the Token Pass, with low reasoning unless a task turns it off", () => {
    const withKey = createModelResolver({ openrouterApiKey: "k1", groqApiKey: "k2", gatewayApiKey: "vck", openrouterProviderOrder: [] });
    const { model, providerOptions } = withKey(parseModelRef("gateway:zai/glm-5.3"));
    expect(providerOptions).toEqual({ gateway: { only: ["token-pass"] } });
    const wrapped = model as unknown as { modelId: string; middleware?: unknown; doGenerate: unknown };
    expect(wrapped.modelId).toBe("zai/glm-5.3");
    expect(() => resolve(parseModelRef("gateway:zai/glm-5.3"))).toThrow(/AI_GATEWAY_API_KEY/);
  });
});
