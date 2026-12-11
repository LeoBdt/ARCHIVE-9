import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import { INITIAL_SELF_STATE } from "./canned.ts";
import { INVESTIGATION_QUERIES, INVESTIGATION_READS, investigate } from "./investigate.ts";
import { buildReflectionPrompt } from "./reflection.ts";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { mockModel, mockResolver, mockResult, text, toolCall } from "./test-utils.ts";

const route = parseRoute("openrouter:main");
const routes: Routes = { triage: route, reply: route, analysis: route, reflection: route, vision: route, embedding: route, voice: route };

describe("investigate", () => {
  it("digs a few queries at most, then concludes without tools", async () => {
    // A model that keeps querying whenever it may.
    const model = new MockLanguageModelV4({
      doGenerate: (options) =>
        Promise.resolve(options.tools?.length ? mockResult(toolCall("queryMyDatabase", { sql: "select count(*) from ai_calls" })) : mockResult(text("  Trois erreurs DeepInfra ce soir.  "))),
    });
    const query = vi.fn(() => Promise.resolve({ ok: true, rows: [{ count: 3 }] }));
    const outcome = await investigate(new AiRuntime(routes, mockResolver({ "openrouter:main": model })), { health: "3 erreurs", schema: "- ai_calls (…) : id", query });
    expect(query).toHaveBeenCalledTimes(INVESTIGATION_QUERIES);
    expect(outcome.queries).toHaveLength(INVESTIGATION_QUERIES);
    expect(outcome.findings).toBe("Trois erreurs DeepInfra ce soir.");
    expect(model.doGenerateCalls.at(-1)?.tools ?? []).toHaveLength(0);
    expect(model.doGenerateCalls[0]?.tools?.[0]).toMatchObject({ name: "queryMyDatabase", description: expect.stringContaining("ai_calls") as unknown });
  });

  it("reads its code a few times at most, with or without its database", async () => {
    const model = new MockLanguageModelV4({
      doGenerate: (options) => Promise.resolve(options.tools?.length ? mockResult(toolCall("myCode", { query: "staySilent" })) : mockResult(text("La règle est dans reply.ts."))),
    });
    const code = vi.fn(() => Promise.resolve({ ok: true, found: 1 }));
    const outcome = await investigate(new AiRuntime(routes, mockResolver({ "openrouter:main": model })), { health: "beaucoup de silences", code });
    expect(code).toHaveBeenCalledTimes(INVESTIGATION_READS);
    expect(outcome).toMatchObject({ findings: "La règle est dans reply.ts.", queries: [], reads: Array.from({ length: INVESTIGATION_READS }, () => "staySilent") });
    expect(model.doGenerateCalls[0]?.tools?.map((t) => t.name)).toEqual(["myCode"]);
    expect(model.doGenerateCalls.at(-1)?.tools ?? []).toHaveLength(0);
  });

  it("runs no query when all is well, and gives nothing when the model fails", async () => {
    const quiet = mockModel(mockResult(text("Rien à signaler.")));
    const query = vi.fn();
    expect(await investigate(new AiRuntime(routes, mockResolver({ "openrouter:main": quiet })), { health: "ok", schema: "", query })).toMatchObject({ findings: "Rien à signaler.", queries: [] });
    expect(query).not.toHaveBeenCalled();
    const broken = mockModel(new Error("down"));
    expect((await investigate(new AiRuntime(routes, mockResolver({ "openrouter:main": broken })), { health: "ok", schema: "", query })).findings).toBeNull();
  });
});

describe("the evening reflection", () => {
  const input = {
    now: new Date("2026-11-20T21:00:00Z"),
    timezone: "Europe/Paris",
    state: INITIAL_SELF_STATE,
    conversations: [],
    learned: [],
    relationshipChanges: [],
  };

  it("reads its health, its findings and the skills closed today", () => {
    const prompt = buildReflectionPrompt({
      ...input,
      health: "- réponses : 40 appels, 3 erreurs",
      findings: "DeepInfra a échoué trois fois.",
      closedSkills: [{ name: "Pirate", rule: "Parle comme un pirate.", by: "lea" }],
    });
    expect(prompt).toContain("## Ta santé aujourd'hui\n- réponses : 40 appels, 3 erreurs");
    expect(prompt).toContain("DeepInfra a échoué trois fois.");
    expect(prompt).toContain("- Pirate, fermée par lea : Parle comme un pirate.");
    const bare = buildReflectionPrompt(input);
    expect(bare).not.toContain("Ta santé aujourd'hui");
    expect(bare).not.toContain("en fouillant");
  });
});
