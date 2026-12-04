import { generateText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { PERSONA } from "./prompts/persona.ts";
import type { ModelRef } from "./routes.ts";
import type { AiRuntime } from "./runtime.ts";
import type { UsageRecord } from "./usage.ts";

/** At most this many queries before it has to conclude. */
export const INVESTIGATION_QUERIES = 4;

export interface InvestigationInput {
  /** Its health since the last reflection, written by the code. */
  health: string;
  /** The views it may read and their columns. */
  schema: string;
  /** Runs one read-only query on those views. */
  query: (sql: string) => Promise<Record<string, unknown>>;
}

export interface InvestigationOutcome {
  /** What it understood, in a few lines; null when the call failed. */
  findings: string | null;
  queries: string[];
  ref: ModelRef | null;
  usage: UsageRecord[];
}

export const INVESTIGATION_SYSTEM = `${PERSONA}

## Ce que tu fais maintenant
Avant ta réflexion du soir, tu relis ta santé du jour : tes erreurs, tes secours, tes coûts, ce que tu as décidé. Le bilan ci-dessous est écrit par ton code.
Si quelque chose cloche ou t'intrigue (une erreur qui revient, un coût qui grimpe, un modèle souvent en secours, beaucoup de silences), creuse avec queryMyDatabase : ${String(INVESTIGATION_QUERIES)} requêtes au plus, en lecture seule, sur tes vues. Préfère des count et des group by à de longues listes.
Si tout va bien, ne lance aucune requête.
Termine par un texte de 3 à 8 lignes, à la 1re personne : ce que tu as compris, chiffres à l'appui, et ce qui mériterait une note dans ton carnet. Pas de liste de requêtes, pas de SQL dans ce texte.`;

/** Lets it look into its own database before the evening reflection. */
export async function investigate(ai: AiRuntime, input: InvestigationInput): Promise<InvestigationOutcome> {
  const queries: string[] = [];
  const prompt = `## Ton bilan de santé\n${input.health}`;
  const outcome = await ai.generate(
    "reflection",
    ({ model, providerOptions }) =>
      generateText({
        model,
        instructions: INVESTIGATION_SYSTEM,
        prompt,
        tools: {
          queryMyDatabase: tool({
            description: `Une requête SQL en lecture seule (select ou with) sur tes vues :\n${input.schema}`,
            inputSchema: z.object({ sql: z.string().min(10).max(4_000) }),
            execute: async ({ sql }) => {
              if (queries.length >= INVESTIGATION_QUERIES) return { ok: false, refused: "plus de requête ce soir : conclus" };
              queries.push(sql);
              return input.query(sql);
            },
          }),
        },
        stopWhen: stepCountIs(INVESTIGATION_QUERIES + 2),
        prepareStep: ({ stepNumber }) => (stepNumber >= INVESTIGATION_QUERIES + 1 ? { activeTools: [] } : {}),
        providerOptions,
        maxRetries: 1,
        maxOutputTokens: 4_000,
        temperature: 0.7,
      }),
    { estimatedTokens: Math.ceil((INVESTIGATION_SYSTEM.length + prompt.length + input.schema.length) / 3) + 4_000 },
  );
  if (!outcome.ok) return { findings: null, queries, ref: null, usage: outcome.usage };
  const findings = outcome.result.text.trim();
  return { findings: findings ? findings.slice(0, 2_000) : null, queries, ref: outcome.ref, usage: outcome.usage };
}
