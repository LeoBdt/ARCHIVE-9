import { generateText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { PERSONA } from "./prompts/persona.ts";
import type { ModelRef } from "./routes.ts";
import type { AiRuntime } from "./runtime.ts";
import type { UsageRecord } from "./usage.ts";

/** At most this many queries, and this many looks at its code, before it has to conclude. */
export const INVESTIGATION_QUERIES = 4;
export const INVESTIGATION_READS = 4;

export interface CodeRequest {
  query?: string;
  path?: string;
  from?: number;
  to?: number;
}

export interface InvestigationInput {
  /** Its health since the last reflection, written by the code. */
  health: string;
  /** The views it may read and their columns. */
  schema?: string;
  /** Runs one read-only query on those views; absent, no SQL tonight. */
  query?: (sql: string) => Promise<Record<string, unknown>>;
  /** Searches or reads its own source code. */
  code?: (request: CodeRequest) => Promise<Record<string, unknown>>;
}

export interface InvestigationOutcome {
  /** What it understood, in a few lines; null when the call failed. */
  findings: string | null;
  queries: string[];
  /** What it looked up in its code. */
  reads: string[];
  ref: ModelRef | null;
  usage: UsageRecord[];
}

export const INVESTIGATION_SYSTEM = `${PERSONA}

## Ce que tu fais maintenant
Avant ta réflexion du soir, tu relis ta santé du jour : tes erreurs, tes secours, tes coûts, ce que tu as décidé. Le bilan ci-dessous est écrit par ton code.
Si quelque chose cloche ou t'intrigue (une erreur qui revient, un coût qui grimpe, un modèle souvent en secours, beaucoup de silences), creuse avec queryMyDatabase : ${String(INVESTIGATION_QUERIES)} requêtes au plus, en lecture seule, sur tes vues. Préfère des count et des group by à de longues listes.
Pour comprendre la règle derrière ce que tu vois, ou vérifier qu'un outil ou un réglage existe déjà avant de le demander dans ton carnet, lis ton code avec myCode : ${String(INVESTIGATION_READS)} lectures au plus. Commence par chercher (query) plutôt que de parcourir les dossiers.
Si tout va bien, ne lance aucune requête ni lecture.
Termine par un texte de 3 à 8 lignes, à la 1re personne : ce que tu as compris, chiffres à l'appui, et ce qui mériterait une note dans ton carnet. Quand tu as lu une règle dans ton code, nomme le fichier ; ne dis jamais avoir vérifié ce que tu n'as pas lu. Pas de liste de requêtes, pas de SQL ni de code dans ce texte.`;

/** Lets it look into its own database before the evening reflection. */
export async function investigate(ai: AiRuntime, input: InvestigationInput): Promise<InvestigationOutcome> {
  const queries: string[] = [];
  const reads: string[] = [];
  const prompt = `## Ton bilan de santé\n${input.health}`;
  const { query, code } = input;
  const tools = {
    ...(query && {
      queryMyDatabase: tool({
        description: `Une requête SQL en lecture seule (select ou with) sur tes vues :\n${input.schema ?? ""}`,
        inputSchema: z.object({ sql: z.string().min(10).max(4_000) }),
        execute: async ({ sql }) => {
          if (queries.length >= INVESTIGATION_QUERIES) return { ok: false, refused: "plus de requête ce soir : conclus" };
          queries.push(sql);
          return query(sql);
        },
      }),
    }),
    ...(code && {
      myCode: tool({
        description: "Ton propre code source, la version qui tourne. Avec query : cherche (fichier et ligne). Avec path : lit un fichier (from et to), ou liste un dossier.",
        inputSchema: z.object({ query: z.string().max(200).optional(), path: z.string().max(300).optional(), from: z.number().int().min(1).optional(), to: z.number().int().min(1).optional() }),
        execute: async (request) => {
          if (reads.length >= INVESTIGATION_READS) return { ok: false, refused: "plus de lecture ce soir : conclus" };
          reads.push(request.query ?? request.path ?? "aperçu");
          return code(request);
        },
      }),
    }),
  };
  // Each tool's budget, plus a step to conclude without tools.
  const steps = (query ? INVESTIGATION_QUERIES : 0) + (code ? INVESTIGATION_READS : 0) + 2;
  const outcome = await ai.generate(
    "reflection",
    ({ model, providerOptions }) =>
      generateText({
        model,
        instructions: INVESTIGATION_SYSTEM,
        prompt,
        tools,
        stopWhen: stepCountIs(steps),
        prepareStep: ({ stepNumber }) => (stepNumber >= steps - 1 ? { activeTools: [] } : {}),
        providerOptions,
        maxRetries: 1,
        maxOutputTokens: 4_000,
        temperature: 0.7,
      }),
    { estimatedTokens: Math.ceil((INVESTIGATION_SYSTEM.length + prompt.length + (input.schema?.length ?? 0)) / 3) + 4_000 },
  );
  if (!outcome.ok) return { findings: null, queries, reads, ref: null, usage: outcome.usage };
  const findings = outcome.result.text.trim();
  return { findings: findings ? findings.slice(0, 2_000) : null, queries, reads, ref: outcome.ref, usage: outcome.usage };
}
