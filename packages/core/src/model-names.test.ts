import { describe, expect, it } from "vitest";
import { modelLabel, routeLabel, undatedModel } from "./model-names.ts";

describe("modelLabel", () => {
  it("reads like the site writes it", () => {
    expect(modelLabel("deepseek/deepseek-v4.1-flash-1214")).toBe("DeepSeek V4.1 Flash -1214");
    expect(modelLabel("deepseek/deepseek-v4.1-flash")).toBe("DeepSeek V4.1 Flash");
    expect(modelLabel("google/gemini-3.1-flash-lite")).toBe("Gemini 3.1 Flash Lite");
    expect(modelLabel("zai/glm-5.3")).toBe("GLM 5.3");
    expect(modelLabel("openai/gpt-oss-120b")).toBe("gpt-oss-120b");
    expect(modelLabel("openrouter/free")).toBe("openrouter/free");
  });

  it("takes the date off", () => {
    expect(undatedModel("deepseek/deepseek-v4.1-flash-1214")).toBe("deepseek/deepseek-v4.1-flash");
    expect(undatedModel("deepseek/deepseek-v4.1-flash")).toBe("deepseek/deepseek-v4.1-flash");
  });
});

describe("routeLabel", () => {
  it("names the model, then who serves it", () => {
    expect(routeLabel("gateway:deepseek/deepseek-v4.1-flash-1214")).toBe("DeepSeek V4.1 Flash -1214 · Token Pass");
    expect(routeLabel("openrouter:openai/gpt-oss-120b@cerebras|google-vertex")).toBe("gpt-oss-120b · OpenRouter (Cerebras)");
  });
});
