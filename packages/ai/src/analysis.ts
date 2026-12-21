import {
  BASE_CATEGORY_INFO,
  FACT_NATURES,
  FOLLOW_UP_LIMITS,
  formatTranscript,
  hasCjk,
  parseFragmentRef,
  type CategoryInfo,
  type FactCategory,
  type FactNature,
  type TranscriptMessage,
  type WithheldKind,
  WITHHELD_KINDS,
} from "@archive-9/core";
import { generateText, Output } from "ai";
import { z } from "zod";
import { ANALYSIS_SYSTEM } from "./prompts/analysis.ts";
import { methodBlock } from "./prompts/method.ts";
import type { ModelRef } from "./routes.ts";
import type { AiRuntime } from "./runtime.ts";
import { readStructured, structuredProblem } from "./structured.ts";
import { isBadOutput, type UsageRecord } from "./usage.ts";

export interface KnownFact {
  id: string;
  /** Its identifier, K7QX3M, shown to the model as #K7QX3M. */
  ref: string;
  category: FactCategory;
  nature: FactNature;
  confidence: number;
  content: string;
}

export interface AnalysisParticipant {
  id: string;
  name: string;
  isBot: boolean;
  /** The server's own profile, where group-level facts go. */
  isServer?: boolean;
  summary: string | null;
  affinity: number | null;
  trust: number | null;
  feeling: string | null;
  /** Current facts, most recent first. They get short references (F1, F2…) in the prompt. */
  facts: KnownFact[];
  /** What the person took off their own profile, with their reason. */
  removed?: { content: string; newContent?: string | null; reason: string }[];
}

export interface AnalysisConversation {
  channelName: string | null;
  /** A DM: what is noted there is only brought up there. */
  private?: boolean;
  /** Earlier messages, already analysed, shown only to understand the start. */
  context: TranscriptMessage[];
  messages: TranscriptMessage[];
}

export interface ServerContext {
  id: string;
  name: string;
  /** What ARCHIVE-9 learned about the server. */
  summary: string | null;
}

export interface AnalysisInput {
  selfId: string;
  timezone: string;
  server?: ServerContext;
  participants: AnalysisParticipant[];
  conversations: AnalysisConversation[];
  /** The drawers facts can go in; the starting ones when absent. A personal drawer only takes its member's facts. */
  categories?: Drawer[];
  /** What ARCHIVE-2 learned to do on top of the rules. */
  method?: string | null;
}

/** A drawer; a personal one only takes its member's facts. */
export type Drawer = CategoryInfo & { memberId?: string | null };

export const BASE_CATEGORIES: Drawer[] = Object.entries(BASE_CATEGORY_INFO).map(([key, info]) => ({ key, ...info }));

export const MAX_FACTS_PER_BATCH = 20;

export const analysisSchema = z.object({
  facts: z.array(
    z.object({
      memberId: z.string().describe("ID Discord de la personne concernée"),
      category: z.string().describe("clé d'un tiroir de la liste (games, tastes…)"),
      nature: z.enum(FACT_NATURES),
      confidence: z.number().describe("entre 0 et 1"),
      content: z.string().describe("une phrase courte, 3e personne, sans le nom"),
      sourceMessageIds: z.array(z.string()).describe("ID des messages sources, sans #"),
      reportedBy: z.string().nullable().describe("ID de celui qui rapporte l'info, si nature = reported"),
      replaces: z.string().nullable().describe("identifiant de l'info connue que celle-ci remplace (#K7QX3M), sinon null"),
    }),
  ).describe("12 au plus"),
  retractions: z.array(
    z.object({
      ref: z.string().describe("identifiant de l'info à oublier (#K7QX3M)"),
      reason: z.string(),
    }),
  ),
  relationships: z.array(
    z.object({
      memberId: z.string(),
      affinityDelta: z.number().describe("entre -0.5 et 0.5, par pas de 0.1 ; 0 si rien de notable"),
      trustDelta: z.number().describe("entre -0.5 et 0.5, par pas de 0.1 ; 0 si rien de notable"),
      reason: z.string(),
      sourceMessageId: z.string().nullable(),
      feeling: z.string().nullable().describe("ce qu'ARCHIVE-9 ressent pour cette personne, ou null"),
      howTheyTreatMe: z.string().nullable().describe("comment cette personne traite ARCHIVE-9, ou null"),
    }),
  ),
  // Optional: a model that leaves it out still gets its analysis through.
  followUps: z
    .array(
      z.object({
        memberId: z.string(),
        about: z.string().describe("de quoi prendre des nouvelles, quelques mots, 3e personne, sans le nom"),
        from: z.string().describe("date AAAA-MM-JJ à partir de laquelle demander"),
        sourceMessageId: z.string(),
      }),
    )
    .optional()
    .describe(`${String(FOLLOW_UP_LIMITS.perBatch)} au plus, souvent aucun`),
  // Optional too: only its kind and its message, never what it said.
  withheld: z
    .array(
      z.object({
        kind: z.enum(WITHHELD_KINDS).describe("password, key ou bank"),
        sourceMessageId: z.string().describe("ID du message, sans #"),
      }),
    )
    .optional()
    .describe("ce que tu n'as pas noté pour sécurité, sans son contenu ; souvent aucun"),
});

export type RawAnalysis = z.infer<typeof analysisSchema>;

export interface LearnedFact {
  memberId: string;
  category: FactCategory;
  nature: FactNature;
  confidence: number;
  content: string;
  sourceMessageIds: string[];
  reportedBy: string | null;
  /** The identifier of the known fragment it updates, without #. */
  replacesRef: string | null;
}

export interface Retraction {
  ref: string;
  memberId: string;
  reason: string;
}

export interface RelationshipUpdate {
  memberId: string;
  affinityDelta: number;
  trustDelta: number;
  reason: string;
  sourceMessageId: string | null;
  feeling: string | null;
  howTheyTreatMe: string | null;
}

/** Something to ask someone about once a date has passed (« son entretien chez Ubisoft »). */
export interface FollowUpNote {
  memberId: string;
  about: string;
  /** Asked from this day on, at midnight in the bot's time zone. */
  dueAt: Date;
  sourceMessageId: string;
  /** Born in a DM: only brought up there. */
  private: boolean;
}

export interface AnalysisResult {
  facts: LearnedFact[];
  retractions: Retraction[];
  relationships: RelationshipUpdate[];
  followUps?: FollowUpNote[];
  /** Facts dropped because the model slipped into Chinese, Japanese or Korean. */
  foreign?: number;
  /** What it didn't note for safety (a password, a key, bank details), one per message and kind. */
  withheld?: WithheldKind[];
}

export interface AnalysisOutcome {
  result: AnalysisResult | null;
  ref: ModelRef | null;
  usage: UsageRecord[];
  /** The model answered but with no usable JSON: a smaller packet may go through. */
  badOutput: boolean;
}

/** The known facts the model was shown, by identifier, with whose dossier they are in. */
export function knownFacts(participants: readonly AnalysisParticipant[]): Map<string, KnownFact & { memberId: string }> {
  const refs = new Map<string, KnownFact & { memberId: string }>();
  for (const p of participants) for (const fact of p.facts) refs.set(fact.ref, { ...fact, memberId: p.id });
  return refs;
}

const NATURE_LABELS: Record<FactNature, string> = {
  fact: "fait",
  reported: "rapporté",
  probable_joke: "blague probable",
  inference: "déduction",
};

function describeParticipant(p: AnalysisParticipant): string {
  const relation = p.isServer
    ? "le serveur lui-même, pour ce qui concerne tout le groupe"
    : p.affinity === null
      ? "aucune relation"
      : `affinité ${String(p.affinity)} (de -50 à 50), confiance ${String(p.trust ?? 25)} (de 0 à 50)${p.feeling ? `, ressenti : ${p.feeling}` : ""}`;
  const lines = [`- ${p.name}${p.isBot ? " [bot]" : ""} (ID ${p.id}) · ${relation}`];
  if (p.summary) lines.push(`  Fiche : ${p.summary}`);
  if (p.facts.length === 0) lines.push("  Aucune info connue.");
  for (const fact of p.facts) {
    lines.push(`  #${fact.ref} · ${fact.category} · ${NATURE_LABELS[fact.nature]} · ${fact.confidence.toFixed(1)} · ${fact.content}`);
  }
  if (p.removed?.length) {
    lines.push("  Corrigé ou retiré par la personne elle-même (ne réapprends pas l'ancienne version) :");
    for (const r of p.removed) {
      const why = r.reason ? ` (raison : ${r.reason})` : "";
      lines.push(r.newContent ? `  ✎ ${r.content} → ${r.newContent}${why}` : `  ✕ ${r.content}${why}`);
    }
  }
  return lines.join("\n");
}

export function buildAnalysisPrompt(input: AnalysisInput): string {
  const names = new Map(input.participants.map((p) => [p.id, p.name]));
  const options = { timeZone: input.timezone, selfLabel: "ARCHIVE-9", maxContentLength: 600, names };
  const conversations = input.conversations.map((c, index) => {
    const first = c.messages[0]?.createdAt ?? new Date(0);
    const day = first.toLocaleDateString("fr-FR", { timeZone: input.timezone, dateStyle: "full" });
    const context = c.context.length ? `(contexte, déjà analysé)\n${formatTranscript(c.context, options)}\n(à analyser)\n` : "";
    return `## Conversation ${String(index + 1)} · #${c.channelName ?? "inconnu"} · ${day}
<donnees>
${context}${formatTranscript(c.messages, options)}
</donnees>`;
  });

  const drawers = (input.categories ?? BASE_CATEGORIES)
    .map((c) => `- ${c.key} : ${c.label}${c.memberId ? ` (tiroir perso de ${names.get(c.memberId) ?? c.memberId}, seulement pour ses fragments)` : ""}`)
    .join("\n");
  return `${methodBlock(input.method)}ARCHIVE-9 a l'ID ${input.selfId}.
${input.server ? `\n## Le serveur\n${describeServer(input.server)}\n` : ""}
## Les tiroirs (category : la clé à gauche)
${drawers}

## Participants
${input.participants.map((p) => describeParticipant(p)).join("\n") || "- (aucun)"}

${conversations.join("\n\n")}`;
}

/** The learned part of the server, shared by the analysis, reply and reflection prompts. */
export function describeServer(server: ServerContext): string {
  const lines = [`Nom : ${server.name} (ID ${server.id}).`];
  if (server.summary) lines.push(`Ce que tu en as appris : ${server.summary}`);
  return lines.join("\n");
}

function cleanId(value: string): string {
  return value.trim().replace(/^(#|ID\s*)/i, "");
}

/** Trimmed, never cut: the lengths are asked in the prompt. */
function cleanText(value: string | null): string | null {
  const text = value?.trim();
  return text?.length ? text : null;
}

/** One of the allowed steps: 0, ±0.1 … ±0.5. The daily cap is applied when it is written. */
function clampDelta(value: number): number {
  return Number.isFinite(value) ? Math.max(-0.5, Math.min(0.5, Math.round(value * 10) / 10)) : 0;
}

/**
 * Keeps only what the model may legitimately write: facts about listed participants,
 * backed by messages of the batch, corrections of their own facts. Anything else is dropped.
 */
export function sanitiseAnalysis(raw: RawAnalysis, input: AnalysisInput): AnalysisResult {
  const members = new Set(input.participants.map((p) => p.id).filter((id) => id !== input.selfId));
  const serverIds = new Set(input.participants.filter((p) => p.isServer).map((p) => p.id));
  const refs = knownFacts(input.participants);
  const authorOf = new Map(input.conversations.flatMap((c) => c.messages.map((m) => [m.id, m.authorId] as const)));
  const textOf = new Map(input.conversations.flatMap((c) => c.messages.map((m) => [m.id, m.content] as const)));
  let foreign = 0;
  const drawerOwner = new Map<string, string | null>((input.categories ?? BASE_CATEGORIES).map((c) => [c.key, c.memberId ?? null]));

  const facts: LearnedFact[] = [];
  const seen = new Set<string>();
  for (const f of raw.facts) {
    const memberId = cleanId(f.memberId);
    const content = cleanText(f.content);
    if (!members.has(memberId) || !content || seen.has(`${memberId}:${content.toLowerCase()}`)) continue;
    const sources = [...new Set(f.sourceMessageIds.map(cleanId))].filter((id) => authorOf.has(id));
    // ARCHIVE-9's own words (jokes, delirium, mistakes) are never enough to learn something.
    if (!sources.some((id) => authorOf.get(id) !== input.selfId)) continue;
    // Chinese in French means the model slipped, unless someone really wrote some.
    if (hasCjk(content) && !sources.some((id) => hasCjk(textOf.get(id) ?? ""))) {
      foreign++;
      continue;
    }

    const sourceAuthors = sources.map((id) => authorOf.get(id) ?? "");
    // The server never writes: its facts are never "reported" by someone.
    const saidByThemself = serverIds.has(memberId) || sourceAuthors.includes(memberId);
    // A "fact" is something people say about themselves; anything else is reported.
    const nature: FactNature = f.nature === "fact" && !saidByThemself ? "reported" : f.nature;
    const claimedReporter = f.reportedBy ? cleanId(f.reportedBy) : null;
    const reportedBy =
      nature !== "reported" || serverIds.has(memberId)
        ? null
        : claimedReporter && claimedReporter !== memberId && members.has(claimedReporter)
          ? claimedReporter
          : (sourceAuthors.find((id) => id !== memberId && members.has(id)) ?? null);
    const replaced = f.replaces ? refs.get(parseFragmentRef(f.replaces) ?? "") : undefined;

    seen.add(`${memberId}:${content.toLowerCase()}`);
    facts.push({
      memberId,
      category: drawerOwner.has(f.category.trim()) && [null, memberId].includes(drawerOwner.get(f.category.trim()) ?? null) ? f.category.trim() : "other",
      nature,
      confidence: Number.isFinite(f.confidence) ? Math.max(0, Math.min(1, f.confidence)) : 0.5,
      content,
      sourceMessageIds: sources,
      reportedBy,
      replacesRef: replaced?.memberId === memberId ? replaced.ref : null,
    });
    if (facts.length === MAX_FACTS_PER_BATCH) break;
  }

  const retractions = new Map<string, Retraction>();
  for (const r of raw.retractions) {
    const fact = refs.get(parseFragmentRef(r.ref) ?? "");
    if (fact) retractions.set(fact.ref, { ref: fact.ref, memberId: fact.memberId, reason: r.reason.trim() });
  }

  const relationships = new Map<string, RelationshipUpdate>();
  for (const r of raw.relationships) {
    const memberId = cleanId(r.memberId);
    if (!members.has(memberId) || serverIds.has(memberId) || relationships.has(memberId)) continue;
    const sourceMessageId = r.sourceMessageId ? cleanId(r.sourceMessageId) : null;
    relationships.set(memberId, {
      memberId,
      affinityDelta: clampDelta(r.affinityDelta),
      trustDelta: clampDelta(r.trustDelta),
      reason: french(cleanText(r.reason)) ?? "sans précision",
      sourceMessageId: sourceMessageId && authorOf.has(sourceMessageId) ? sourceMessageId : null,
      feeling: french(cleanText(r.feeling)),
      howTheyTreatMe: french(cleanText(r.howTheyTreatMe)),
    });
  }

  const inDm = new Set(input.conversations.filter((c) => c.private).flatMap((c) => c.messages.map((m) => m.id)));
  const followUps: FollowUpNote[] = [];
  for (const f of raw.followUps ?? []) {
    const memberId = cleanId(f.memberId);
    const about = cleanText(f.about);
    const sourceMessageId = cleanId(f.sourceMessageId);
    const dueAt = parseDay(f.from, input.timezone);
    if (!members.has(memberId) || serverIds.has(memberId) || !about || hasCjk(about) || !authorOf.has(sourceMessageId) || authorOf.get(sourceMessageId) === input.selfId || !dueAt) continue;
    // Within the coming weeks: further away, it would be forgotten before it matters.
    const days = (dueAt.getTime() - Date.now()) / 86_400_000;
    if (days < -1 || days > FOLLOW_UP_LIMITS.aheadDays) continue;
    followUps.push({ memberId, about, dueAt, sourceMessageId, private: inDm.has(sourceMessageId) });
    if (followUps.length === FOLLOW_UP_LIMITS.perBatch) break;
  }

  // Only from a message of the batch, once per message and kind: the model can't make up a count.
  const withheld = new Map<string, WithheldKind>();
  for (const w of raw.withheld ?? []) {
    const id = cleanId(w.sourceMessageId);
    if (authorOf.has(id) && authorOf.get(id) !== input.selfId) withheld.set(`${id}:${w.kind}`, w.kind);
  }

  return { facts, retractions: [...retractions.values()], relationships: [...relationships.values()], followUps, foreign, withheld: [...withheld.values()] };
}

/** « 2026-12-18 » at midnight in the bot's time zone, or null. */
export function parseDay(value: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const utc = Date.UTC(y, m - 1, d);
  if (new Date(utc).getUTCDate() !== d) return null;
  // The offset of that zone on that day, so midnight there is midnight here.
  const local = new Date(new Date(utc).toLocaleString("en-US", { timeZone }));
  const offset = local.getTime() - new Date(new Date(utc).toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return new Date(utc - offset);
}

/** A note in Chinese, Japanese or Korean is dropped: nobody here reads it. */
function french(text: string | null): string | null {
  return text && hasCjk(text) ? null : text;
}

/** Reads a batch of finished conversations and extracts what ARCHIVE-9 learns from them. */
/** What a packet sends, in tokens, as the runtime estimates it: about 3 characters a token. */
export function analysisInputTokens(input: AnalysisInput): number {
  return Math.ceil((ANALYSIS_SYSTEM.length + buildAnalysisPrompt(input).length) / 3);
}

export async function analyse(ai: AiRuntime, input: AnalysisInput): Promise<AnalysisOutcome> {
  const prompt = buildAnalysisPrompt(input);
  const outcome = await ai.generate(
    "analysis",
    ({ model, providerOptions }) =>
      generateText({
        model,
        instructions: ANALYSIS_SYSTEM,
        prompt,
        output: Output.object({ schema: analysisSchema }),
        // It keeps its reasoning. No cap on it: every DeepSeek host ignores `reasoning.max_tokens` (lot 11 bench),
        // so the packets stay small instead, and one with no usable answer is cut in two.
        providerOptions,
        include: { requestBody: true },
        maxRetries: 2,
        maxOutputTokens: 16_000,
        temperature: 0.3,
      }),
    {
      estimatedTokens: Math.ceil((ANALYSIS_SYSTEM.length + prompt.length) / 3) + 3_000,
      accept: (result) => readStructured(result, analysisSchema) !== null,
      explain: (result) => structuredProblem(result, analysisSchema),
    },
  );
  if (!outcome.ok) return { result: null, ref: null, usage: outcome.usage, badOutput: isBadOutput(outcome.usage) };
  const raw = readStructured(outcome.result, analysisSchema);
  return { result: raw ? sanitiseAnalysis(raw, input) : null, ref: outcome.ref, usage: outcome.usage, badOutput: false };
}
