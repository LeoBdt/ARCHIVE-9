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
});
