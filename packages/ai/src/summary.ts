import { hasCjk, parseFragmentRef, type FactCategory, type FactNature } from "@archive-9/core";
import { generateText, Output } from "ai";
import { z } from "zod";
import { SERVER_SUMMARY_SYSTEM, SUMMARY_CHECK_SYSTEM, SUMMARY_SYSTEM } from "./prompts/analysis.ts";
import { methodBlock } from "./prompts/method.ts";
import type { ModelRef } from "./routes.ts";
import type { AiRuntime } from "./runtime.ts";
import { readStructured, structuredProblem } from "./structured.ts";
import type { UsageRecord } from "./usage.ts";

export interface SummaryFact {
  /** #K7QX3M, cited by the card's values. */
  ref?: string;
  category: FactCategory;
  nature: FactNature;
  confidence: number;
  content: string;
  reportedByName: string | null;
  /** When it was first noted (its first version). */
  bornAt?: Date;
  /** Noted or rewritten since the card was last written: only these may move a value. */
  isNew?: boolean;
}

/** One field or line of the card, as it stands, for the summary to fill. */
export interface SummaryCardField {
  key: string;
  label: string;
  value: string | null;
  note: string | null;
  /** A line ARCHIVE-9 added: why. */
  reason: string | null;
  /** Written by the person or an admin on the site: kept unless a newer fragment says otherwise. */
  correctedAt: Date | null;
  /** The fragments the current value cites, so the model sees when they are gone. */
  refs?: string[];
}

export interface SummaryInput {
  name: string;
  isBot: boolean;
  /** The server's own profile. */
  isServer?: boolean;
  feeling: string | null;
  /** Most recent first. */
  facts: SummaryFact[];
  /** The card to fill with the summary; none for the server. */
  card?: SummaryCardField[];
  /** The card was written before: only what changed comes back. False fills it whole. */
  cardFilled?: boolean;
  /** What ARCHIVE-4 learned to do on top of the rules. */
  method?: string | null;
}

export const summarySchema = z.object({
  summary: z.string(),
  tagline: z.string(),
});

const cardValueSchema = z.object({
  key: z.string(),
  value: z.string().nullable().describe("la valeur, ou null si aucun fragment ne la dit"),
  note: z.string().nullable().describe("une précision courte, ou null"),
  refs: z.array(z.string()).describe("les fragments qui la disent"),
  unsure: z.boolean(),
});

export const summaryWithCardSchema = summarySchema.extend({ card: z.array(cardValueSchema) });

/** A value of the card the code accepted: its fragments are in the dossier. */
export interface CardValue {
  key: string;
  value: string | null;
  note: string | null;
  refs: string[];
  unsure: boolean;
  /** When its newest fragment was first noted. */
  saidAt: Date | null;
}

export interface Summary {
  summary: string;
  tagline: string;
  /** Only the values the code kept; a field left out keeps what it holds. */
  card?: CardValue[];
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

const day = (d: Date) => d.toISOString().slice(0, 10);

export function buildSummaryPrompt(input: SummaryInput): string {
  const facts = input.facts.map((f) => {
    const nature = f.nature === "reported" && f.reportedByName ? `rapporté par ${f.reportedByName}` : NATURES[f.nature];
    const id = !input.isServer && f.ref ? `#${f.ref} ` : "";
    const born = !input.isServer && f.bornAt ? ` · ${day(f.bornAt)}` : "";
    const fresh = !input.isServer && f.isNew ? "NOUVEAU " : "";
    return `- ${fresh}${id}[${f.category} · ${nature} · ${f.confidence.toFixed(1)}${born}] ${f.content}`;
  });
  const header = input.isServer
    ? `Serveur : ${input.name}\n`
    : `Membre : ${input.name}${input.isBot ? " (un autre bot IA du serveur)" : ""}
${input.feeling ? `Ce qu'ARCHIVE-9 ressent pour lui : ${input.feeling}\n` : ""}`;
  const card = !input.isServer
    ? `
${input.cardFilled ? "## Sa carte (clé : nom = valeur actuelle [infos qui la disent])" : "## Sa carte, jamais remplie : donne chaque valeur que les infos disent (clé : nom)"}
${(input.card ?? [])
  .map((c) => {
    const now = c.value ? `${c.value}${c.note ? ` (${c.note})` : ""}` : "inconnu";
    const fixed = c.correctedAt ? ` · corrigé sur le site le ${day(c.correctedAt)}` : "";
    const why = c.reason ? ` · ligne ajoutée : ${c.reason}` : "";
    const cites = c.value && c.refs?.length ? ` [${c.refs.map((r) => `#${r}`).join(", ")}]` : "";
    return `- ${c.key} : ${c.label} = ${now}${cites}${fixed}${why}`;
  })
  .join("\n")}
`
    : "";
  return `${methodBlock(input.method)}${header}${card}
<donnees>
${facts.join("\n")}
</donnees>`;
}

/**
 * Keeps the card values the dossier backs: a known key, at least one fragment of the list
 * (no fragment, no value), and a value corrected on the site only changed by a fragment noted
 * after the correction. A field left out keeps its value. On a card written before, a value its
 * fragments still back only changes for a fragment marked NOUVEAU.
 */
export function checkCard(raw: z.infer<typeof cardValueSchema>[], input: SummaryInput): CardValue[] {
  const fields = new Map((input.card ?? []).map((c) => [c.key, c]));
  const born = new Map(input.facts.flatMap((f) => (f.ref ? [[f.ref, f.bornAt ?? null] as const] : [])));
  const fresh = new Set(input.facts.flatMap((f) => (f.isNew && f.ref ? [f.ref] : [])));
  const seen = new Set<string>();
  const kept: CardValue[] = [];
  for (const r of raw) {
    const field = fields.get(r.key.trim());
    if (!field || seen.has(field.key)) continue;
    seen.add(field.key);
    const value = r.value?.trim() ? r.value.trim() : null;
    const note = r.note?.trim() ? r.note.trim() : null;
    const refs = [...new Set(r.refs.map((x) => parseFragmentRef(x)).filter((x): x is string => x !== null && born.has(x)))];
    const dates = refs.map((x) => born.get(x) ?? null).filter((d): d is Date => d !== null);
    const saidAt = dates.reduce<Date | null>((max, d) => (!max || d > max ? d : max), null);
    if (field.correctedAt) {
      // The person said it: only a fragment noted since may change it, and nothing clears it.
      if (value === null || !dates.some((d) => d > (field.correctedAt ?? d))) continue;
    }
    if (value !== null && refs.length === 0) continue;
    if (value === null && field.value === null) continue;
    if (input.cardFilled && field.value !== null && (field.refs ?? []).some((x) => born.has(x))) {
      // A value still backed by its fragments only moves for a NOUVEAU one, and is never cleared.
      if (value === null || !refs.some((x) => fresh.has(x))) continue;
    }
    kept.push({ key: field.key, value, note: value === null ? null : note, refs: value === null ? [] : refs, unsure: value !== null && r.unsure, saidAt: value === null ? null : saidAt });
  }
  return kept;
}

export async function summarise(ai: AiRuntime, input: SummaryInput): Promise<SummaryOutcome> {
  const prompt = buildSummaryPrompt(input);
  const withCard = !input.isServer;
  const instructions = input.isServer ? SERVER_SUMMARY_SYSTEM : SUMMARY_SYSTEM;
  const schema = withCard ? summaryWithCardSchema : summarySchema;
  const outcome = await ai.generate(
    "analysis",
    ({ model, providerOptions }) =>
      generateText({
        model,
        instructions,
        prompt,
        output: Output.object({ schema }),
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
        const raw = readStructured(result, schema);
        return raw !== null && (!hasCjk(raw.summary + raw.tagline) || hasCjk(prompt));
      },
      explain: (result) => (readStructured(result, schema) ? "écrit en partie en chinois" : structuredProblem(result, schema)),
    },
  );
  if (!outcome.ok) return { summary: null, ref: null, usage: outcome.usage };
  const raw = readStructured(outcome.result, schema);
  // The lengths are asked in the prompt; the text is kept whole.
  const full = withCard ? summaryWithCardSchema.safeParse(raw) : null;
  const card = full?.success ? checkCard(full.data.card, input) : undefined;
  const summary = raw ? { summary: raw.summary.trim(), tagline: raw.tagline.trim(), ...(card ? { card } : {}) } : null;
  return { summary: summary?.summary ? summary : null, ref: outcome.ref, usage: outcome.usage };
}

export interface SummaryCheckInput {
  name: string;
  summary: string;
  tagline: string | null;
  /** What was removed, corrected or merged since, one line each. */
  changes: string[];
}

export const summaryCheckSchema = z.object({
  rewrite: z.boolean(),
  why: z.string(),
});

export interface SummaryCheckOutcome {
  /** Null when no model answered: then the summary is rewritten, to be safe. */
  check: { rewrite: boolean; why: string } | null;
  usage: UsageRecord[];
}

export function buildSummaryCheckPrompt(input: SummaryCheckInput): string {
  return `Membre : ${input.name}

<donnees>
Fiche : ${input.summary}
Phrase : ${input.tagline ?? "(aucune)"}

Changements dans son dossier depuis :
${input.changes.map((c) => `- ${c}`).join("\n")}
</donnees>`;
}

/** Asks whether a summary still says something taken back since. Much cheaper than rewriting it. */
export async function checkSummary(ai: AiRuntime, input: SummaryCheckInput): Promise<SummaryCheckOutcome> {
  const prompt = buildSummaryCheckPrompt(input);
  const outcome = await ai.generate(
    "analysis",
    ({ model, providerOptions }) =>
      generateText({
        model,
        instructions: SUMMARY_CHECK_SYSTEM,
        prompt,
        output: Output.object({ schema: summaryCheckSchema }),
        // Same as the summary: without reasoning DeepSeek answers in 2 s and never loses the JSON.
        providerOptions: { ...providerOptions, openrouter: { reasoning: { enabled: false } } },
        include: { requestBody: true },
        maxRetries: 2,
        // A yes or no and one sentence: the summary's cap is far enough.
        maxOutputTokens: 2_000,
        temperature: 0,
      }),
    {
      estimatedTokens: Math.ceil((SUMMARY_CHECK_SYSTEM.length + prompt.length) / 3) + 150,
      accept: (result) => readStructured(result, summaryCheckSchema) !== null,
      explain: (result) => structuredProblem(result, summaryCheckSchema),
    },
  );
  if (!outcome.ok) return { check: null, usage: outcome.usage };
  const raw = readStructured(outcome.result, summaryCheckSchema);
  return { check: raw ? { rewrite: raw.rewrite, why: raw.why.trim() } : null, usage: outcome.usage };
}
