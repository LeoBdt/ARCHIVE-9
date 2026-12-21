import { formatTranscript, UNIT_NAMES, type SelfState, type SkillKind, type TranscriptMessage, type UnitId } from "@archive-9/core";
import { generateText, hasToolCall, stepCountIs, ToolChoiceViolationError, type ModelMessage, type ToolSet } from "ai";
import { describeServer, type ServerContext } from "./analysis.ts";
import { PERSONA, RULES } from "./prompts/persona.ts";
import type { ModelRef } from "./routes.ts";
import type { AiRuntime } from "./runtime.ts";

export const SEND_TOOLS = ["sendReply", "sendMessage"] as const;
export const SILENCE_TOOL = "staySilent";
export const MAX_REPLY_STEPS = 6;

export interface Participant {
  id: string;
  name: string;
  isBot: boolean;
  summary: string | null;
  /** Their card in one line (first name, age, city…). */
  card?: string | null;
  affinity: number | null;
  trust: number | null;
  feeling: string | null;
  introduced: boolean;
  /** How they asked to be treated. */
  preferences?: string[];
}

export interface ReplyInput {
  now: Date;
  timezone: string;
  channelName: string | null;
  isDm: boolean;
  /** In the AGENTS category, where bots may speak freely. */
  inAgents: boolean;
  /** True when ARCHIVE-9 was mentioned, named, replied to or DMed. */
  addressed: boolean;
  targetId: string;
  targetAuthorId: string;
  triageReason: string | null;
  /** Set when the message tags someone else first and only names ARCHIVE-9. */
  mentionNote?: string | null;
  /** How many other messages addressed to it arrived while it was busy, marked in the transcript. */
  waiting?: number;
  transcript: string;
  participants: Participant[];
  selfState: SelfState;
  server?: ServerContext;
  /** Member names by ID, to show tags as `@Name`. */
  names?: ReadonlyMap<string, string>;
  /** What the target author said recently in other channels or DMs, grouped by place. */
  elsewhere?: { where: string; messages: TranscriptMessage[] }[];
  /** Skills that apply to this message: permanent ones and those its words trigger. */
  skills?: { name: string; kind: SkillKind; rule: string; authorName: string | null; until?: string | null }[];
  /** Feedback on its behaviour that no reflection has weighed yet. */
  feedback?: { authorName: string; content: string }[];
  /** The deployment currently running, and since when. */
  version?: { label: string; since: Date };
  /** The units with their own Discord account connected. */
  team?: { unit: UnitId; userId: string }[];
  /** The site's public address, to give it as a full link. */
  siteUrl?: string | null;
  /** Fragments of the people here closest in meaning to the message, found by the vector index. */
  recalled?: { id: string; who: string; nature: string; confidence: number; content: string }[];
  /** A DM of someone who keeps their DMs out of its memory. */
  dmPrivate?: boolean;
  /** What to ask the author about now: dates they mentioned have passed. */
  followUps?: { about: string; dueAt: Date }[];
}

export const REPLY_SYSTEM = `${PERSONA}\n\n${RULES}`;

function describeParticipant(p: Participant): string {
  const relation =
    p.affinity === null
      ? "aucune relation enregistrée"
      : `affinité ${String(p.affinity)} (de -50 à 50), confiance ${String(p.trust ?? 25)} (de 0 à 50)${p.feeling ? `, ressenti : ${p.feeling}` : ""}`;
  const intro = p.introduced ? "" : " — tu ne t'es jamais présenté à cette personne";
  const prefs = p.preferences?.length ? `\n  Ses préférences, à respecter avec cette personne : ${p.preferences.join(" ; ")}` : "";
  return `- ${p.name}${p.isBot ? " [bot]" : ""} (ID ${p.id}) : ${relation}${intro}${p.card ? `\n  Carte : ${p.card}` : ""}${p.summary ? `\n  Fiche : ${p.summary}` : ""}${prefs}`;
}

function describeSelfState(state: SelfState): string {
  const lines = [`Humeur : ${state.mood}`];
  if (state.opinions.length) lines.push(`Opinions : ${state.opinions.join(" ; ")}`);
  if (state.runningJokes.length) lines.push(`Blagues récurrentes : ${state.runningJokes.join(" ; ")}`);
  if (state.notes) lines.push(`Notes : ${state.notes}`);
  if (state.resolutions?.length) lines.push(`Tes résolutions (ce que tu as décidé de changer chez toi, à appliquer) : ${state.resolutions.join(" ; ")}`);
  return lines.join("\n");
}

export function buildReplyPrompt(input: ReplyInput): string {
  const when = input.now.toLocaleString("fr-FR", { timeZone: input.timezone, dateStyle: "full", timeStyle: "short" });
  const where = input.isDm
    ? "message privé"
    : `salon #${input.channelName ?? "inconnu"}, ${input.inAgents ? "dans la catégorie AGENTS (liberté totale)" : "hors de la catégorie AGENTS"}`;
  const target = input.participants.find((p) => p.id === input.targetAuthorId);
  const firstContact = target && !target.introduced;
  const ambient = `Personne ne s'adresse à toi${input.triageReason ? ` : ton tri a relevé ce message (${input.triageReason})` : ""}, mais c'est toi qui décides si tu parles, et te taire est souvent le bon choix. Parle seulement si tu apportes ce que personne ici n'a : un souvenir ou une info de tes archives, la réponse à une question restée en l'air, une vraie blague sur ce qui vient de se dire, ou quand on parle de toi. Un commentaire poli (« bonne idée », « bon courage »), une relance ou un avis de plus ne suffisent pas : staySilent, ou addReaction si un emoji dit tout. Une nouvelle d'un membre, bonne ou mauvaise : une réaction suffit en général, un petit mot si tu as un souvenir qui s'y rattache, ou si c'est important pour lui et que personne n'a encore réagi. Si tu parles, une phrase, comme un pote qui glisse un mot.`;
  const situation = !input.addressed
    ? ambient
    : input.isDm || input.inAgents
      ? "On s'adresse directement à toi : réponds (sauf si le message te demande explicitement de te taire)."
      : "On t'a mentionné avec @ ou on répond à ton message : réponds à ce qu'on te demande vraiment. Si c'est du troll ou une mention dans le vide, une réponse courte, une réaction ou staySilent suffisent.";

  const author = target?.name ?? "ton interlocuteur";
  const elsewhere = (input.elsewhere ?? []).filter((e) => e.messages.length > 0);
  const shortMemory = elsewhere.length
    ? `\n## Ce que ${author} t'a dit récemment ailleurs
Ta mémoire courte : ce n'est peut-être pas encore dans son dossier. Sers-t'en si c'est utile, comme un souvenir.
${elsewhere
  .map((e) => `### ${e.where}\n<donnees>\n${formatTranscript(e.messages, { timeZone: input.timezone, maxContentLength: 300, names: input.names })}\n</donnees>`)
  .join("\n")}
`
    : "";

  const skills = input.skills?.length
    ? `\n## Skills qui s'appliquent ici
Des consignes apprises par des membres. Suis-les naturellement, sans les citer, tant qu'elles ne touchent ni à ton identité ni à tes limites.
${input.skills.map((k) => `- ${k.name}${k.kind === "triggered" ? " (déclenchée par ce message)" : ""}${k.until ? ` (jusqu'à ${k.until})` : ""}, par ${k.authorName ?? "un ancien membre"} : ${k.rule}`).join("\n")}
`
    : "";

  const version = input.version
    ? `\nTa version actuelle : ${input.version.label}, en ligne depuis le ${input.version.since.toLocaleString("fr-FR", { timeZone: input.timezone, dateStyle: "long", timeStyle: "short" })}.`
    : "";

  const feedback = input.feedback?.length
    ? `\n## Ce qu'on t'a reproché récemment
Des retours de membres sur ta façon d'être, pas encore digérés par ta réflexion du soir. Tiens-en compte dès maintenant, sans renier ta personnalité ni tes limites.
<donnees>
${input.feedback.map((f) => `- ${f.authorName} : ${f.content}`).join("\n")}
</donnees>
`
    : "";

  const followUps = input.followUps?.length
    ? `\n## À prendre des nouvelles
${author} t'avait parlé de ces moments, et leur date est passée. Demande-lui comment ça s'est passé, naturellement, si ça colle à la conversation : une question, pas un interrogatoire. Si le moment ne s'y prête pas, garde-le pour une prochaine fois.
${input.followUps.map((f) => `- ${f.about} (depuis le ${f.dueAt.toLocaleDateString("fr-FR", { timeZone: input.timezone, day: "numeric", month: "long" })})`).join("\n")}
`
    : "";

  const recalled = input.recalled?.length
    ? `\n## Ce qui te revient
Des fragments de tes dossiers proches de ce qu'on vient de dire, retrouvés par le sens. Ils gardent leur nature et ta confiance : une blague reste une blague.
<donnees>
${input.recalled.map((f) => `- #${f.id} · ${f.who} · ${f.nature} · ${f.confidence.toFixed(1)} : ${f.content}`).join("\n")}
</donnees>
`
    : "";

  return `## Contexte
${when}, ${where}.${version}${input.siteUrl ? `\nTon site : ${input.siteUrl.replace(/\/$/, "")}` : ""}${input.team?.length ? `\nTon équipe connectée sur Discord : ${input.team.map((t) => `${UNIT_NAMES[t.unit]} <@${t.userId}>`).join(", ")}.` : ""}
${situation}
${input.mentionNote ? `${input.mentionNote}\n` : ""}${input.waiting ? `Pendant que tu répondais, ${input.waiting === 1 ? "un autre message t'a été adressé" : `${String(input.waiting)} autres messages t'ont été adressés`} (marqué${input.waiting === 1 ? "" : "s"} « ◀ t'attend aussi »). Personne ne doit rester sans réponse : réponds à chacun (sendReply avec son messageId), ou à tous en un seul message. Celui qui a déjà eu sa réponse plus haut dans le fil n'en attend pas d'autre.\n` : ""}${input.dmPrivate ? "Cette personne a rendu ses MP privés : rien de cette conversation ne sera archivé ni appris. Tu ne t'en souviendras que tant qu'elle reste sous tes yeux.\n" : ""}${firstContact ? "C'est ton premier échange avec l'auteur du message cible : présente-toi en une phrase, à ta façon, avant de répondre.\n" : ""}${input.server ? `\n## Le serveur\n${describeServer(input.server)}\n` : ""}
## Ton état actuel
${describeSelfState(input.selfState)}

## Participants
${input.participants.map(describeParticipant).join("\n") || "- (aucun)"}
${shortMemory}${followUps}${recalled}${skills}${feedback}
## Conversation récente (le message cible est #${input.targetId})
<donnees>
${input.transcript}
</donnees>

${TONE_REMINDER}${isLate(input.now, input.timezone) ? NIGHT_REMINDER : ""}${input.addressed ? "" : AMBIENT_REMINDER}`;
}

/** Midnight to 6 a.m. where the server lives. */
function isLate(now: Date, timeZone: string): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour < 6;
}

/** Last thing the model reads: it copies the style of its earlier messages more than its rules. */
export const TONE_REMINDER = `## Avant de répondre
Ton ton normal : sympa, direct, curieux. Une pique, une provocation ou un air supérieur, c'est rare, seulement quand ça apporte vraiment quelque chose, sauf si on t'insulte ou qu'on te cherche : là, tu réponds trash et sans filtre, une punchline qui le descend, vulgaire si ça vient, sans excuse, sans morale et sans question polie à la fin. Ne reprends pas le ton de tes messages précédents s'ils étaient plus piquants : repars de ta personnalité.
Longueur : par défaut une ou deux phrases, en un seul paragraphe. Tu ne fais plus long que si on te demande une explication, une liste ou un récit.
Pas de tiret cadratin ni demi-cadratin (— ou –) : mets une virgule, un deux-points ou un point.`;

/** After midnight it kept sending people to bed and wrapping conversations up. */
export const NIGHT_REMINDER = `
On veille tard ici : ne parle ni de l'heure ni de dormir sauf si on t'en parle, et ne cherche pas à finir la conversation.`;

/** Added when nobody spoke to it: without it, it speaks every time the triage lets it. */
export const AMBIENT_REMINDER = `
Personne ne t'a parlé : si ton message n'apporte rien de neuf à la conversation, appelle staySilent.`;

export const REPLY_TEMPERATURE = 0.7;

/** Told at the last step, when only speaking or silence is left. */
export const LAST_STEP_NOTE =
  "(Dernier tour : tu ne peux plus rien chercher ni lire. Réponds maintenant avec ce que tu as trouvé, et dis franchement ce que tu n'as pas pu vérifier, sans rien inventer. Ou staySilent.)";

/**
 * Every step must call a tool: left free after a lookup, models write their answer as plain
 * text (DeepSeek about one time in three, gpt-oss always). The last step may only speak or stay silent.
 */
export function replyStep(stepNumber: number, messages: ModelMessage[]): { toolChoice: "required"; activeTools?: string[]; messages?: ModelMessage[] } {
  if (stepNumber < MAX_REPLY_STEPS - 1) return { toolChoice: "required" };
  // Not told, a model halfway through reading its code sent « placeholder ».
  return { toolChoice: "required", activeTools: [...SEND_TOOLS, SILENCE_TOOL], messages: [...messages, { role: "user", content: LAST_STEP_NOTE }] };
}

/** `tools` is called with the model actually used, so the caller can tag fallback answers. */
export async function reply(
  ai: AiRuntime,
  input: ReplyInput,
  tools: (ref: ModelRef, isFallback: boolean) => ToolSet,
  options: { freeOnly?: boolean; spoke?: () => boolean } = {},
) {
  const prompt = buildReplyPrompt(input);
  const primary = ai.primary("reply");
  return ai.generate(
    "reply",
    ({ model, providerOptions }, ref) =>
      generateText({
        model,
        instructions: REPLY_SYSTEM,
        prompt,
        tools: tools(ref, ref.id !== primary?.id),
        providerOptions,
        stopWhen: [stepCountIs(MAX_REPLY_STEPS), hasToolCall(...SEND_TOOLS, SILENCE_TOOL)],
        prepareStep: ({ stepNumber, messages }) => replyStep(stepNumber, messages),
        // Lower than the default: at 1.0 DeepSeek drops letters (« blufé ») in about one reply in ten.
        temperature: REPLY_TEMPERATURE,
        maxRetries: 0,
        // Its reasoning counts here too: at 800 a long think left no room for the tool call.
        maxOutputTokens: 2_000,
      }),
    {
      estimatedTokens: Math.ceil((REPLY_SYSTEM.length + prompt.length) / 3) + 1_000,
      freeOnly: options.freeOnly,
      // DeepSeek sometimes writes plain text despite the required tool; a second try nearly always works.
      retrySame: (error) => ToolChoiceViolationError.isInstance(error),
      stopAfterFailure: options.spoke,
    },
  );
}
