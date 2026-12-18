import { describe, expect, it } from "vitest";
import { describeRun, toolSummary } from "./pipeline.ts";

describe("describeRun", () => {
  it("tells what it had in mind, what it did and what it sent", () => {
    const details = describeRun(
      {
        reasoningText: "Elle demande une correction. ",
        steps: [
          { toolCalls: [{ toolName: "myFacts", input: {} }], toolResults: [{ toolName: "myFacts", output: { ok: true } }] },
          { toolCalls: [{ toolName: "sendReply", input: { content: "C'est fait." } }] },
        ],
      },
      {
        participants: [{ id: "1", name: "Léa", isBot: false, summary: null, affinity: 38, trust: 80, feeling: "curieuse", introduced: true, preferences: ["Vouvoie-moi."] }],
        authorId: "1",
        skills: ["Donut"],
        resolutions: ["je pique moins"],
        mentionNote: null,
        fallback: null,
        freeOnly: false,
      },
    );
    expect(details).toMatchObject({
      context: ["Léa : affinité 38, confiance 80, « curieuse »", "Ses préférences : Vouvoie-moi.", "Skills appliquées : Donut", "Mes résolutions : je pique moins"],
      reasoning: "Elle demande une correction.",
      steps: [
        { tool: "myFacts", summary: '{"ok":true}' },
        { tool: "sendReply", summary: "message envoyé" },
      ],
      sent: "C'est fait.",
    });
  });

  it("shows what Discord got and why it kept quiet", () => {
    const ctx = { participants: [], authorId: "1", skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly: false };
    const sent = describeRun({ steps: [{ toolCalls: [{ toolName: "sendReply", input: { content: "Bonne idée — tu verras." } }] }] }, ctx);
    expect(sent.sent).toBe("Bonne idée, tu verras.");
    const silent = describeRun(
      { steps: [{ toolCalls: [{ toolName: "staySilent", input: { reason: "rien à ajouter" } }], toolResults: [{ toolName: "staySilent", output: { silent: true } }] }] },
      ctx,
    );
    expect(silent.steps).toEqual([{ tool: "staySilent", summary: "rien à ajouter", input: { reason: "rien à ajouter" }, output: { silent: true } }]);
  });

  it("keeps a tool's whole result beside a short glance", () => {
    const ctx = { participants: [], authorId: "1", skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly: false };
    const page = { url: "https://exemple.fr", text: "x".repeat(5000) };
    const run = describeRun({ steps: [{ toolCalls: [{ toolName: "readPage", input: { url: page.url } }], toolResults: [{ toolName: "readPage", output: page }] }], reasoningText: "r".repeat(6000) }, ctx);
    expect(run.steps[0]).toEqual({ tool: "readPage", summary: "{ url, text }", input: { url: page.url }, output: page });
    expect(run.reasoning).toHaveLength(6000);
  });
});

describe("toolSummary", () => {
  it("names the file made and the channel found by a close name", () => {
    expect(toolSummary("makeFile", { ok: true, file: "commandes.csv", size: "1,2 Ko", where: "#commandes" })).toBe("fichier commandes.csv (1,2 Ko) pour #commandes");
    expect(toolSummary("readChannel", { ok: true, channel: "🦆・coin-coin", asked: "coin coin", foundByName: true, search: "Max" })).toBe("« coin coin » → #🦆・coin-coin, cherché : « Max »");
    expect(toolSummary("readChannel", { ok: true, channel: "général" })).toBe("#général");
    expect(toolSummary("readChannel", { ok: false, refused: "je n'archive pas #x" })).toBeNull();
  });
});
