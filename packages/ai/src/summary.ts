import { hasCjk, type FactCategory, type FactNature } from "@archive-9/core";
import { generateText, Output } from "ai";
import { z } from "zod";
import { SERVER_SUMMARY_SYSTEM, SUMMARY_SYSTEM } from "./prompts/analysis.ts";
import type { ModelRef } from "./routes.ts";
import type { AiRuntime } from "./runtime.ts";
import { readStructured, structuredProblem } from "./structured.ts";
import type { UsageRecord } from "./usage.ts";

export interface SummaryFact {
  category: FactCategory;
  nature: FactNature;
  confidence: number;
  content: string;
  reportedByName: string | null;
}

export interface SummaryInput {
  name: string;
  isBot: boolean;
  /** The server's own profile. */
  isServer?: boolean;
  feeling: string | null;
  /** Most recent first. */
  facts: SummaryFact[];
}

export const summarySchema = z.object({
  summary: z.string(),
  tagline: z.string(),
});

export interface Summary {
  summary: string;
  tagline: string;
}

export interface SummaryOutcome {
  summary: Summary | null;
  ref: ModelRef | null;
  usage: UsageRecord[];
}

const NATURES: Record<FactNature, string> = {
  fact: "fait",
  reported: "rapporté",
  probable_joke: "blague probable",
  inference: "déduction",
};

export function buildSummaryPrompt(input: SummaryInput): string {
  const facts = input.facts.map((f) => {
    const nature = f.nature === "reported" && f.reportedByName ? `rapporté par ${f.reportedByName}` : NATURES[f.nature];
    return `- [${f.category} · ${nature} · ${f.confidence.toFixed(1)}] ${f.content}`;
  });
  const header = input.isServer
    ? `Serveur : ${input.name}\n`
    : `Membre : ${input.name}${input.isBot ? " (un autre bot IA du serveur)" : ""}
${input.feeling ? `Ce qu'ARCHIVE-9 ressent pour lui : ${input.feeling}\n` : ""}`;
  return `${header}
<donnees>
${facts.join("\n")}
</donnees>`;
}

export async function summarise(ai: AiRuntime, input: SummaryInput): Promise<SummaryOutcome> {
  const prompt = buildSummaryPrompt(input);
  const instructions = input.isServer ? SERVER_SUMMARY_SYSTEM : SUMMARY_SYSTEM;
  const outcome = await ai.generate(
    "analysis",
    ({ model, providerOptions }) =>
      generateText({
        model,
        instructions,
        prompt,
        output: Output.object({ schema: summarySchema }),
        // No reasoning: on real dossiers DeepSeek thought 3,000 to 8,000 tokens and sometimes never wrote the JSON.
        // Without it the summary is as good, in 2 s instead of 20.
        providerOptions: { ...providerOptions, openrouter: { reasoning: { enabled: false } } },
        include: { requestBody: true },
        maxRetries: 2,
        maxOutputTokens: 2_000,
        temperature: 0.7,
      }),
    {
      estimatedTokens: Math.ceil((instructions.length + prompt.length) / 3) + 600,
      // A summary that slipped into Chinese is tried again, unless the facts hold some.
      accept: (result) => {
        const raw = readStructured(result, summarySchema);
        return raw !== null && (!hasCjk(raw.summary + raw.tagline) || hasCjk(prompt));
      },
      explain: (result) => (readStructured(result, summarySchema) ? "écrit en partie en chinois" : structuredProblem(result, summarySchema)),
    },
  );
  if (!outcome.ok) return { summary: null, ref: null, usage: outcome.usage };
  const raw = readStructured(outcome.result, summarySchema);
  // The lengths are asked in the prompt; the text is kept whole.
  const summary = raw ? { summary: raw.summary.trim(), tagline: raw.tagline.trim() } : null;
  return { summary: summary?.summary ? summary : null, ref: outcome.ref, usage: outcome.usage };
}
