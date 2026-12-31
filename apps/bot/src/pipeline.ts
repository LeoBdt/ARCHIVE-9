import { randomUUID } from "node:crypto";
import {
  INITIAL_SELF_STATE,
  pickOfflineLine,
  embedTexts,
  reply,
  shortModelName,
  SILENCE_TOOL,
  triage,
  type AiRuntime,
  type EmbeddingConfig,
  type ModelRef,
  type Participant,
  type UsageRecord,
} from "@archive-9/ai";
import {
  AGENTS_BOT_LOOP_LIMITS,
  AmbientBudget,
  BotLoopGuard,
  KeyedDebouncer,
  cleanOutgoing,
  mentionsFollowUp,
  splitWithTail,
  createMemberFinder,
  createNameMatcher,
  decideIngress,
  followUpDeclined,
  formatTranscript,
  selectSkills,
  type TargetFacts,
  targetNotes,
  type TranscriptFile,
  type TranscriptMessage,
} from "@archive-9/core";
import {
  activeSkills,
  aiCostSince,
  budgetSpent,
  dueFollowUps,
  markFollowUpsAsked,
  noteBudgetReached,
  claimDmNotice,
  dmPrivateIds,
  attachmentsByMessage,
  pendingImages,
  similarFacts,
  vectorStoreReady,
  currentSelfState,
  lastMessageAt,
  memberContexts,
  memberDirectory,
  optedOutIds,
  pendingFeedback,
  preferencesFor,
  recentMessages,
  recentWithMember,
  recordAiUsage,
  recordDecision,
  recordInteraction,
  recordSkillUse,
  type DecisionInput,
  type DecisionDetails,
  type AiUsageInput,
  type BotSettings,
  type Database,
  type DirectoryMember,
  type Introspector,
} from "@archive-9/db";
import type { Message, SendableChannels } from "discord.js";
import { during, type AtWork } from "./at-work.ts";
import { createSendTools, outgoing, type SendState } from "./discord/send-tools.ts";
import { keepTyping } from "./discord/typing.ts";
import { isInAgents } from "./discord/zone.ts";
import { loadServerContext, type ServerSource } from "./learning/server.ts";
import type { Logger } from "./logger.ts";
import { newWebUses, webSourcesLine } from "./web-sources.ts";
import type { SettingsStore } from "./settings.ts";
import type { SourceCode } from "./source.ts";
import type { UnitAccounts } from "./units/accounts.ts";
import type { Called, UnitDesk } from "./units/desk.ts";
import type { Meetings } from "./units/meeting.ts";
import type { Orders } from "./units/orders.ts";
import type { WebAccess } from "./web.ts";
import type { Word } from "./tools/context.ts";
import { createReplyTools } from "./tools/index.ts";
import { describeFile, loadFile, type LoadedFile } from "./files.ts";
import { attachmentsOf } from "./ingest.ts";
import { describeImage, describePending, visionAllowed, type VisionDeps } from "./vision.ts";
import { isWebhookPost } from "./webhooks.ts";

export interface PipelineDeps {
  db: Database;
  ai: AiRuntime;
  settings: SettingsStore;
  log: Logger;
  selfId: string;
  knownAiBotIds: Set<string>;
  aliases: string[];
  softAliases: string[];
  timezone: string;
  server: ServerSource;
  agentsCategoryId: string | null;
  /** « Novahe (a1b2c3d) », stored with every AI call. */
  version: string;
  startedAt: Date;
  /** The site's public address, given to the model so it links it in full. */
  siteUrl: string | null;
  /** The site's owner, an admin of the site whatever the table says. */
  siteOwnerId?: string | null;
  /** Read-only SQL on its own views; null when they couldn't be set up. */
  introspector?: Introspector | null;
  source?: SourceCode | null;
  /** Searching the web and reading pages. */
  web?: WebAccess | null;
  vision: VisionDeps;
  embedding?: EmbeddingConfig;
  /** Tells the site who works right now. */
  atWork?: AtWork;
  /** ARCHIVE-1 to 8 on Discord: what they answer and say themselves, their accounts, the orders they take, their meetings. */
  units?: { desk: UnitDesk; accounts: UnitAccounts; orders: Orders; meetings: Meetings };
}

/** Why it answers, and what the triage said of it. */
interface Run {
  addressed: boolean;
  runId: string;
  triageReason: string | null;
  usage: UsageRecord[];
  trigger?: string;
  interest?: number;
  triage?: TriageDetails;
  waiting?: Message[];
}

type TriageDetails = NonNullable<DecisionDetails["triage"]>;

/** What it saw of the target: images and files of a private DM, and the text of its files. */
interface Seen {
  images: string[];
  files: TranscriptFile[];
  texts: Map<string, string>;
}

const TRIAGE_WINDOW = 10;
/** Messages of one burst judged together by the triage; past that, the oldest are dropped. */
const MAX_BURST = 6;
const REPLY_WINDOW = 20;
const ACTIVE_CONVERSATION_MS = 3 * 60_000;
const DIRECT_FOLLOW_UP_MS = 2 * 60_000;
const SHORT_MEMORY_MS = 6 * 60 * 60_000;
const SHORT_MEMORY_MESSAGES = 10;
const DIRECTORY_TTL_MS = 10 * 60_000;
/** `-# noyau-<model>` under a reply: on every reply, only from a fallback model, or never. */
export function modelTag(ref: ModelRef, isFallback: boolean, settings: Pick<BotSettings, "showFallbackTag" | "showModelAlways">): string {
  return settings.showModelAlways || (isFallback && settings.showFallbackTag) ? `-# noyau-${shortModelName(ref)}` : "";
}

/** Messages kept waiting per channel while it answers; past that, the oldest go unanswered. */
const MAX_WAITING = 5;
/** People tagged or named in the conversation whose profile is added to the reply prompt. */
const MAX_MENTIONED = 5;
const DAY_MS = 24 * 60 * 60_000;
/** Images of the last half hour in the channel are looked at before replying. */
const FRESH_IMAGES_MS = 30 * 60_000;
const FRESH_IMAGES = 4;
/** Fragments recalled by meaning, on top of the dossier summaries. */
const RECALLED = 6;
/** Said once, in each person's first DM. */
export const DM_NOTICE = "-# Nos MP sont archivés comme le reste : j'en tire des fragments, visibles sur mon site. `/mp-prives` pour les garder hors de ma mémoire.";

export interface Directory {
  loadedAt: number;
  byId: Map<string, DirectoryMember>;
  names: Map<string, string>;
  find: (content: string, limit?: number) => string[];
}

/** Every member's names. Its units aren't members: they are added by their account. */
export async function loadDirectory(db: Database, selfId: string, team: readonly { unit: number; userId: string }[]): Promise<Directory> {
  const members = await memberDirectory(db);
  return {
    loadedAt: Date.now(),
    byId: new Map(members.map((m) => [m.id, m])),
    // Its own tag reads « @ARCHIVE-9 (toi) », so it knows when it is the one named.
    names: new Map([...members.map((m): [string, string] => [m.id, m.name]), ...team.map((t): [string, string] => [t.userId, `ARCHIVE-${String(t.unit)}`]), [selfId, "ARCHIVE-9 (toi)"]]),
    find: createMemberFinder(members),
  };
}

interface Exchange {
  at: number;
  withAuthorId: string;
  withName: string;
  interrupted: boolean;
  /** Names of those who wrote since ARCHIVE-9's last message. */
  since: string[];
}

function channelOf(message: Message): SendableChannels | null {
  return message.channel.isSendable() ? message.channel : null;
}

function channelName(message: Message): string | null {
  return "name" in message.channel ? message.channel.name : null;
}

function parentIdOf(message: Message): string | null {
  return "parentId" in message.channel ? message.channel.parentId : null;
}

function toTranscript(message: Message, selfId: string): TranscriptMessage {
  return {
    id: message.id,
    authorId: message.author.id,
    authorName: message.member?.displayName ?? message.author.globalName ?? message.author.username,
    authorIsBot: message.author.bot,
    isSelf: message.author.id === selfId,
    content: message.content,
    replyToId: message.reference?.messageId ?? null,
    replyToAuthorName: message.mentions.repliedUser?.globalName ?? message.mentions.repliedUser?.username ?? null,
    replyToIsSelf: message.mentions.repliedUser?.id === selfId,
    createdAt: message.createdAt,
  };
}

/** Decides what to do with each incoming message and produces ARCHIVE-9's replies. */
const SEND = new Set(["sendReply", "sendMessage"]);
/** A one-line glance at a tool's input or result; the whole value is kept beside it. Never cut. */
export function glance(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text.length <= 160) return text;
  if (value && typeof value === "object" && !Array.isArray(value)) return `{ ${Object.keys(value).join(", ")} }`;
  if (Array.isArray(value)) return `${String(value.length)} éléments`;
  return `${String(text.length)} caractères`;
}

/** The journal line of a file made, or a channel found by a name close to what was asked. */
export function toolSummary(toolName: string, output: unknown): string | null {
  if (typeof output !== "object" || output === null) return null;
  const o = output as Record<string, unknown>;
  if (o.ok !== true) return null;
  if (toolName === "makeFile") return `fichier ${String(o.file)} (${String(o.size)}) pour ${String(o.where)}`;
  if (toolName === "readChannel") {
    const found = o.foundByName === true ? `« ${String(o.asked)} » → #${String(o.channel)}` : `#${String(o.channel)}`;
    return typeof o.search === "string" ? `${found}, cherché : « ${o.search} »` : found;
  }
  return null;
}

/** The « why » of a reply, as the journal shows it: context, reasoning, steps, what was sent. */
export function describeRun(
  result: { steps: { toolCalls: { toolName: string; input: unknown }[]; toolResults?: { toolName: string; output: unknown }[] }[]; reasoningText?: string | undefined },
  ctx: {
    participants: Participant[];
    authorId: string;
    skills: string[];
    resolutions: string[];
    mentionNote: string | null;
    fallback: string | null;
    freeOnly: boolean;
  },
) {
  const context: string[] = [];
  const author = ctx.participants.find((p) => p.id === ctx.authorId);
  if (author) {
    const relation = author.affinity === null ? "aucune relation encore" : `affinité ${String(author.affinity)}, confiance ${String(author.trust ?? 25)}${author.feeling ? `, « ${author.feeling} »` : ""}`;
    context.push(`${author.name} : ${relation}`);
    if (author.preferences?.length) context.push(`Ses préférences : ${author.preferences.join(" ; ")}`);
  }
  if (ctx.skills.length) context.push(`Skills appliquées : ${ctx.skills.join(", ")}`);
  if (ctx.resolutions.length) context.push(`Mes résolutions : ${ctx.resolutions.join(" ; ")}`);
  if (ctx.mentionNote) context.push("Le message s'adressait d'abord à quelqu'un d'autre");
  if (ctx.fallback) context.push(ctx.fallback);
  if (ctx.freeOnly) context.push("Budget du jour atteint : modèles gratuits seulement");

  const steps: { tool: string; summary: string; input?: unknown; output?: unknown }[] = [];
  const sent: string[] = [];
  for (const step of result.steps) {
    for (const call of step.toolCalls) {
      const input = call.input as Record<string, unknown> | null;
      if (SEND.has(call.toolName) && typeof input?.content === "string") {
        // What Discord got, not the raw draft.
        sent.push(cleanOutgoing(input.content));
        steps.push({ tool: call.toolName, summary: "message envoyé", input });
        continue;
      }
      const output = step.toolResults?.find((r) => r.toolName === call.toolName)?.output;
      if (call.toolName === "addReaction" && typeof input?.emoji === "string") {
        steps.push({ tool: call.toolName, summary: input.emoji, input, output });
        continue;
      }
      // Why it kept quiet says more than « silent: true ».
      if (call.toolName === SILENCE_TOOL && typeof input?.reason === "string") {
        steps.push({ tool: call.toolName, summary: input.reason, input, output });
        continue;
      }
      steps.push({ tool: call.toolName, summary: toolSummary(call.toolName, output) ?? (output === undefined ? glance(input) : glance(output)), input, output });
    }
  }
  const reasoning = result.reasoningText?.trim();
  const people = ctx.participants
    .filter((p) => p.id === ctx.authorId || p.affinity !== null)
    .slice(0, 6)
    .map((p) => ({ id: p.id, name: p.name, affinity: p.affinity, trust: p.trust, feeling: p.feeling }));
  return { context, reasoning: reasoning?.length ? reasoning : null, steps, sent: sent.length ? sent.join("\n") : null, people, skills: ctx.skills };
}

export class Pipeline {
  private readonly deps: PipelineDeps;
  private readonly namesSelf: (content: string) => boolean;
  private readonly softNamesSelf: (content: string) => boolean;
  private readonly ambientBudget = new AmbientBudget();
  // Bots reach a reply in AGENTS or in DMs: past the replies in a row set in Admin, it stops until a human writes.
  private readonly loopGuard = new BotLoopGuard(() => ({ ...AGENTS_BOT_LOOP_LIMITS, maxConsecutive: this.deps.settings.value.botLoopMax }));
  private budgetWarnedAt = 0;
  private readonly busyChannels = new Set<string>();
  /** Messages bound for triage, per channel, until the channel goes quiet. */
  private readonly pending = new Map<string, Message[]>();
  /** Messages addressed to it while it was answering in the channel, answered right after. */
  private readonly waiting = new Map<string, Message[]>();
  private readonly lastExchange = new Map<string, Exchange>();
  /** Messages from the person just answered, with the seconds since that answer. */
  private readonly followUps = new WeakMap<Message, number>();
  private readonly debouncer: KeyedDebouncer;
  private cachedDirectory: Directory | null = null;

  constructor(deps: PipelineDeps) {
    this.deps = deps;
    this.namesSelf = createNameMatcher(deps.aliases);
    this.softNamesSelf = createNameMatcher(deps.softAliases);
    this.debouncer = new KeyedDebouncer(deps.settings.value.debounceMs, (channelId) => {
      void this.flushBurst(channelId);
    });
  }

  stop(): void {
    this.debouncer.clear();
  }

  async handle(message: Message): Promise<void> {
    // Webhooks are not read at all: no answer, no triage, nothing kept.
    if (isWebhookPost(message.webhookId, message.applicationId)) return;
    const { settings, selfId, knownAiBotIds } = this.deps;
    const isDm = message.guildId === null;
    const desk = this.deps.units?.desk;
    // What its own units say is read in the thread, never answered.
    if (desk?.isUnit(message.author.id)) return;
    if (!message.author.bot) {
      this.loopGuard.onHumanMessage(message.channelId);
      desk?.humanSpoke(message.channelId);
    }
    desk?.heard(message);
    const exchange = this.lastExchange.get(message.channelId);
    const unit = desk?.called(message);
    const see = async () => (await this.see(message)).texts;
    if (desk && unit) {
      // They turned to someone else: what they write next isn't a follow-up to it.
      if (exchange) exchange.interrupted = true;
      await desk.answer(message, unit, () => this.directory(), see);
      return;
    }
    if (desk && !this.namesSelf(message.content) && !this.softNamesSelf(message.content) && (await desk.followUp(message, () => this.directory(), see))) {
      if (exchange) exchange.interrupted = true;
      return;
    }
    const continuesExchange =
      exchange !== undefined &&
      !exchange.interrupted &&
      exchange.withAuthorId === message.author.id &&
      Date.now() - exchange.at < DIRECT_FOLLOW_UP_MS;
    if (continuesExchange) this.followUps.set(message, Math.round((Date.now() - exchange.at) / 1000));
    if (exchange && message.author.id !== selfId) {
      if (message.author.id !== exchange.withAuthorId) exchange.interrupted = true;
      const name = `${message.member?.displayName ?? message.author.username}${message.author.bot ? " [bot]" : ""}`;
      if (!exchange.since.includes(name)) exchange.since.push(name);
    }

    const optedOut = (await optedOutIds(this.deps.db, [message.author.id])).has(message.author.id);
    const inAgents = isInAgents(message.channel, this.deps.agentsCategoryId);
    const decision = decideIngress(
      {
        content: message.content,
        isDm,
        isFromSelf: message.author.id === selfId,
        authorIsBot: message.author.bot,
        // In AGENTS every bot is an AI agent, listed or not.
        authorIsKnownAiBot: knownAiBotIds.has(message.author.id) || (message.author.bot && inAgents),
        mentionsSelf: message.mentions.users.has(selfId),
        namesSelf: this.namesSelf(message.content),
        softNamesSelf: this.softNamesSelf(message.content),
        repliesToSelf: message.mentions.repliedUser?.id === selfId,
        repliesToOther: Boolean(message.mentions.repliedUser) && message.mentions.repliedUser?.id !== selfId,
        mentionsOther: message.mentions.users.some((u) => u.id !== selfId),
        continuesExchange,
      },
      {
        inAgents,
        paused: settings.value.paused,
        authorOptedOut: optedOut,
        channelListened: settings.isListened(message.channelId, parentIdOf(message)),
        spontaneity: settings.value.spontaneity,
        inActiveConversation: Date.now() - (exchange?.at ?? 0) < ACTIVE_CONVERSATION_MS,
      },
    );

    if (decision.action === "ignore") {
      // A mention that gets no answer is worth seeing in the normal logs.
      const level = message.mentions.users.has(selfId) && decision.reason !== "self" ? "info" : "trace";
      this.deps.log[level]({ messageId: message.id, channelId: message.channelId, reason: decision.reason }, "ignored");
      if (decision.reason !== "self") {
        const skipped = { messageId: message.id, channelId: message.channelId, channelName: channelName(message), guildId: message.guildId, authorId: message.author.id, inAgents };
        // The journal leaves ignored messages out; a silence right after an answer belongs in it.
        if (continuesExchange && decision.reason === "trivial") {
          this.decide({ ...skipped, outcome: "silent", reason: "suite de notre échange, simple réaction", content: message.content });
        } else {
          this.decide({ ...skipped, outcome: "ignored", reason: decision.reason });
        }
      }
      return;
    }
    // Bot to bot, in AGENTS too: a few replies in a row, then it waits for a human.
    if (decision.fromBot) {
      const check = this.loopGuard.check(message.channelId);
      if (!check.allowed) {
        this.deps.log.info({ channelId: message.channelId, reason: check.reason }, "bot loop guard");
        this.decide({ messageId: message.id, channelId: message.channelId, channelName: channelName(message), guildId: message.guildId, authorId: message.author.id, outcome: "ignored", reason: "bot_loop", inAgents });
        await desk?.closeDoor(message);
        return;
      }
    }
    if (decision.action === "reply") {
      this.debouncer.cancel(message.channelId);
      this.pending.delete(message.channelId);
      const trigger = message.guildId === null
        ? "message privé"
        : message.mentions.users.has(selfId)
          ? "mention @ARCHIVE-9"
          : message.mentions.repliedUser?.id === selfId
            ? "réponse à un de mes messages"
            : "mon nom dans le message";
      await this.respond(message, { addressed: true, runId: randomUUID(), triageReason: null, usage: [], trigger });
      return;
    }
    // The whole burst is judged at once, so a message isn't lost because another one followed it.
    const burst = (this.pending.get(message.channelId) ?? []).filter((m) => m.id !== message.id);
    burst.push(message);
    this.pending.set(message.channelId, burst.slice(-MAX_BURST));
    this.debouncer.schedule(message.channelId);
  }

  private async flushBurst(channelId: string): Promise<void> {
    const burst = this.pending.get(channelId);
    const last = burst?.at(-1);
    if (!burst || !last || this.deps.settings.value.paused) return;
    // Busy answering here: the burst is judged once the answer is out.
    if (this.busyChannels.has(channelId)) {
      this.debouncer.schedule(channelId);
      return;
    }
    this.pending.delete(channelId);

    const { db, ai, selfId, log } = this.deps;
    try {
      const runId = randomUUID();
      const names = (await this.directory()).names;
      const history: TranscriptMessage[] = await recentMessages(db, channelId, selfId, TRIAGE_WINDOW);
      for (const m of burst) if (!history.some((h) => h.id === m.id)) history.push(toTranscript(m, selfId));
      const targetIds = burst.map((m) => m.id);
      const note = await this.conversationNote(burst);
      const freeOnly = await budgetSpent(db, "triage", this.deps.settings.budgets().triage);
      const outcome = await during(this.deps.atWork, { unit: 1, kind: "triage", channelId, guildId: last.guildId, memberId: last.author.id }, () => triage(ai, {
        transcript: formatTranscript(history, { targetIds, maxContentLength: 300, targetMaxContentLength: 1_500, timeZone: this.deps.timezone, names }),
        targetIds,
        channelName: "name" in last.channel ? last.channel.name : null,
        conversationNote: note,
      }, { freeOnly }));

      const { decision } = outcome;
      const detail = decision
        ? `adressé : ${decision.addressed.length ? `${String(decision.addressed.length)}/${String(burst.length)}` : "non"} · intérêt ${String(decision.interest)}/10 · ${decision.reason}`
        : "tri impossible";
      await this.saveUsage(runId, outcome.usage, { detail });
      log.debug({ channelId, decision }, "triage");
      const used = outcome.usage.at(-1);
      const shown = formatTranscript(history.slice(-8), { targetIds, maxContentLength: 200, targetMaxContentLength: 600, timeZone: this.deps.timezone, names });
      if (!decision) {
        // Nobody could judge: the journal says so, instead of a silence that looks like a choice.
        log.warn({ channelId, failure: outcome.failure }, "triage failed");
        this.decide({
          runId,
          messageId: last.id,
          channelId,
          channelName: channelName(last),
          guildId: last.guildId,
          authorId: last.author.id,
          outcome: "silent",
          reason: "tri en panne",
          inAgents: isInAgents(last.channel, this.deps.agentsCategoryId),
          content: last.content,
          details: {
            triage: {
              transcript: shown,
              reasoning: null,
              addressed: false,
              interest: 0,
              reason: "aucun modèle n'a pu juger",
              model: used ? (used.servedModel ?? used.model) : null,
              fallbackReason: null,
              durationMs: used?.durationMs ?? null,
              inputTokens: null,
              outputTokens: null,
              failed: outcome.failure,
            },
          },
        });
        return;
      }
      const triageInfo: TriageDetails = {
        transcript: shown,
        reasoning: outcome.reasoning,
        addressed: decision.addressed.length > 0,
        interest: decision.interest,
        reason: decision.reason,
        model: used ? (used.servedModel ?? used.model) : null,
        fallbackReason: used?.fallbackReason ?? null,
        durationMs: used?.durationMs ?? null,
        inputTokens: used?.inputTokens ?? null,
        outputTokens: used?.outputTokens ?? null,
      };

      const addressed = burst.filter((m) => decision.addressed.includes(m.id));
      const answer = addressed.at(-1);
      if (answer) {
        await this.respond(answer, {
          addressed: true,
          runId,
          triageReason: decision.reason,
          usage: [],
          trigger: this.followUps.has(answer) ? `suite de notre échange, confirmée par le tri : ${decision.reason}` : `le tri : ${decision.reason}`,
          triage: triageInfo,
          waiting: addressed.slice(0, -1),
        });
        return;
      }
      // Speaking up unprompted, it picks up on the last human, not on a bot that answered them.
      const target = burst.findLast((m) => !m.author.bot) ?? last;
      const level = this.deps.settings.value.spontaneity;
      // The person just answered is talking to someone else: it doesn't jump back in.
      const declined = this.followUps.has(target);
      if (declined || !this.ambientBudget.allows(channelId, level, decision.interest)) {
        this.decide({
          runId,
          messageId: target.id,
          channelId,
          channelName: channelName(target),
          guildId: target.guildId,
          authorId: target.author.id,
          outcome: "silent",
          reason: declined ? followUpDeclined(this.targetFacts(target), decision.reason) : decision.reason,
          interest: decision.interest,
          inAgents: isInAgents(target.channel, this.deps.agentsCategoryId),
          content: target.content,
          details: { triage: triageInfo },
        });
        return;
      }
      const spoke = await this.respond(target, {
        addressed: false,
        runId,
        // The score stays out of its prompt: « 8/10 » reads like an order to speak.
        triageReason: decision.reason,
        usage: [],
        trigger: `intervention spontanée, intérêt ${String(decision.interest)}/10 : ${decision.reason}`,
        interest: decision.interest,
        triage: triageInfo,
      });
      if (spoke) this.ambientBudget.record(channelId);
    } catch (error) {
      log.error({ err: error, channelId }, "triage failed");
    }
  }

  /** Facts the code knows for sure, so the triage model doesn't have to guess them. */
  private async conversationNote(burst: Message[]): Promise<string> {
    const target = burst.at(-1);
    if (!target) return "";
    const notes: string[] = [];
    const exchange = this.lastExchange.get(target.channelId);
    if (exchange && Date.now() - exchange.at < ACTIVE_CONVERSATION_MS) {
      const seconds = Math.round((Date.now() - exchange.at) / 1000);
      const since = exchange.since.length ? ` Depuis, ont écrit : ${exchange.since.join(", ")}.` : "";
      notes.push(`ARCHIVE-9 est dans la conversation : il a parlé il y a ${String(seconds)} s, en répondant à ${exchange.withName}.${since}`);
    } else {
      const last = await lastMessageAt(this.deps.db, target.channelId, this.deps.selfId);
      notes.push(
        last
          ? `ARCHIVE-9 n'est pas dans la conversation (dernière intervention ici il y a ${String(Math.round((Date.now() - last.getTime()) / 60_000))} min).`
          : "ARCHIVE-9 n'a encore jamais parlé dans ce salon.",
      );
    }
    burst.forEach((m, i) => {
      notes.push(...targetNotes(i + 1, this.targetFacts(m)));
      if (this.softNamesSelf(m.content)) notes.push(`Le mot « archive » apparaît dans la cible ${String(i + 1)} : son nom, ou un simple verbe ?`);
    });
    return notes.join(" ");
  }

  private targetFacts(m: Message): TargetFacts {
    const { selfId } = this.deps;
    const replied = m.mentions.repliedUser;
    const repliesTo = replied && replied.id !== selfId ? (replied.globalName ?? replied.username) : null;
    const mentions = m.mentions.users.has(selfId) ? [] : m.mentions.users.filter((u) => u.id !== replied?.id).map((u) => u.globalName ?? u.username);
    return { followUpSeconds: this.followUps.get(m) ?? null, repliesTo, mentions };
  }

  private async respond(target: Message, run: Run): Promise<boolean> {
    // Busy here already: it only takes its turn, nothing starts.
    if (this.busyChannels.has(target.channelId)) return this.respondNow(target, run);
    return during(this.deps.atWork, { unit: 9, kind: "reply", channelId: target.channelId, guildId: target.guildId, memberId: target.author.id }, () => this.respondNow(target, run));
  }

  private async respondNow(target: Message, run: Run): Promise<boolean> {
    const channel = channelOf(target);
    if (!channel) return false;
    if (this.busyChannels.has(target.channelId)) {
      // Spoken to while answering someone else: it answers right after, nobody is skipped.
      if (run.addressed) this.wait(target);
      return false;
    }
    this.busyChannels.add(target.channelId);
    const waiting = run.waiting ?? [];
    // An unprompted intervention may end in silence, so it doesn't announce itself.
    const stopTyping = run.addressed ? keepTyping(channel) : () => undefined;
    // An order given here starts being told once this answer is out.
    const answered = Promise.withResolvers<boolean>();
    let spoke = false;

    try {
      const { db, ai, selfId, settings, log } = this.deps;
      const isDm = target.guildId === null;
      const inAgents = isInAgents(target.channel, this.deps.agentsCategoryId);
      // As it stood when they wrote: opening their DMs meanwhile doesn't open this one.
      const dmPrivate = isDm && (await dmPrivateIds(db, [target.author.id])).has(target.author.id);
      const base = (): DecisionInput => ({
        runId: run.runId,
        messageId: target.id,
        channelId: target.channelId,
        channelName: channelName(target),
        guildId: target.guildId,
        authorId: target.author.id,
        outcome: "silent",
        addressed: run.addressed,
        inAgents,
        interest: run.interest ?? null,
        reason: run.trigger ?? null,
        content: target.content,
        details: run.triage ? { triage: run.triage } : null,
        private: dmPrivate,
      });
      const spent = await aiCostSince(db, ["reply"], new Date(Date.now() - DAY_MS));
      const budget = this.deps.settings.budgets().reply;
      const overBudget = spent >= budget;
      if (overBudget) {
        await noteBudgetReached(db, "reply", spent, budget);
        if (Date.now() - this.budgetWarnedAt > 60 * 60_000) {
          this.budgetWarnedAt = Date.now();
          log.warn({ spent, budget }, "reply budget spent: humans only, free models only");
        }
        if (!run.addressed || target.author.bot) {
          this.decide({ ...base(), outcome: "silent", reason: "budget du jour atteint" });
          return false;
        }
      }
      const seen = await this.see(target, dmPrivate ? run.runId : undefined);
      const history = isDm
        ? [...(await target.channel.messages.fetch({ limit: REPLY_WINDOW })).values()].map((m) => toTranscript(m, selfId))
        : await recentMessages(db, target.channelId, selfId, REPLY_WINDOW);
      for (const m of [...waiting, target]) if (!history.some((h) => h.id === m.id)) history.push(toTranscript(m, selfId));
      if (isDm) {
        const attached = await attachmentsByMessage(db, history.map((m) => m.id));
        for (const m of history) {
          const found = attached.get(m.id) ?? (m.id === target.id ? seen : undefined);
          m.images = found?.images ?? [];
          m.files = found?.files ?? [];
        }
      }
      for (const f of history.find((m) => m.id === target.id)?.files ?? []) {
        const text = seen.texts.get(f.id);
        if (text) f.text = text;
      }

      const directory = await this.directory();
      const participants = await this.participants(history, target, directory);
      const elsewhere = await this.elsewhere(target, history);
      const selfState = await currentSelfState(db, INITIAL_SELF_STATE);
      const desk = this.deps.units?.desk;
      const send: SendState = { sentMessageIds: [], reacted: false, silenced: false };
      const sourcesUnder = (content: string) => (settings.value.showWebSources ? webSourcesLine(webUses, content) : null);
      // Shared by every model of the chain: a fallback doesn't get two more lookups.
      const webUses = newWebUses();
      const word: Word | undefined = desk && inAgents && !target.author.bot ? { to: await desk.callable(target), given: [] } : undefined;
      const skills = selectSkills(await activeSkills(db), target.content, { channelId: target.channelId, parentId: parentIdOf(target), authorId: target.author.id });
      const recalled = await this.recall(target, participants.map((p) => p.id), run.runId);
      // A date they told it about has passed: it asks how it went, when replying to them.
      const followUps = target.author.bot || dmPrivate ? [] : await dueFollowUps(db, target.author.id, isDm);
      const notice = isDm && !dmPrivate && !target.author.bot && run.addressed && (await claimDmNotice(db, target.author.id));
      const outcome = await reply(
        ai,
        {
          now: new Date(),
          timezone: this.deps.timezone,
          channelName: "name" in target.channel ? target.channel.name : null,
          isDm,
          inAgents,
          addressed: run.addressed,
          targetId: target.id,
          targetAuthorId: target.author.id,
          triageReason: run.triageReason,
          mentionNote: this.mentionNote(target, directory),
          waiting: waiting.length,
          // Earlier messages are read whole up to 1,500 characters: « t'en penses quoi ? » is often about a long one.
          transcript: formatTranscript(history, { targetId: target.id, waitingIds: waiting.map((m) => m.id), maxContentLength: 1_500, timeZone: this.deps.timezone, names: directory.names }),
          names: directory.names,
          participants,
          elsewhere,
          server: isDm || target.guildId === this.deps.server.id ? await loadServerContext(db, this.deps.server) : undefined,
          selfState,
          // Until the evening reflection has weighed it, recent feedback is shown as is.
          feedback: (await pendingFeedback(db)).slice(-8),
          skills: skills.map((k) => ({
            ...k,
            until: k.expiresAt?.toLocaleTimeString("fr-FR", { timeZone: this.deps.timezone, hour: "2-digit", minute: "2-digit" }) ?? null,
          })),
          version: { label: this.deps.version, since: this.deps.startedAt },
          siteUrl: this.deps.siteUrl,
          team: desk?.team(),
          recalled,
          dmPrivate,
          followUps,
        },
        (ref, isFallback) => {
          // Whom a model called before it failed doesn't speak: the next one answers, or calls again.
          if (word) word.given = [];
          return {
          ...createSendTools(
            channel,
            target,
            send,
            (content) =>
              [sourcesUnder(content), modelTag(ref, isFallback, settings.value), notice ? DM_NOTICE : ""].filter(Boolean).join("\n") || undefined,
            waiting,
            this.deps.timezone,
          ),
          ...createReplyTools({
            db,
            ai,
            log,
            settings,
            target,
            channel,
            send,
            selfId,
            guildId: this.deps.server.id,
            agentsCategoryId: this.deps.agentsCategoryId,
            addressed: run.addressed,
            waiting,
            siteOwnerId: this.deps.siteOwnerId ?? null,
            introspector: this.deps.introspector ?? null,
            source: this.deps.source ?? null,
            web: this.deps.web ?? null,
            webUses,
            timezone: this.deps.timezone,
            names: directory.names,
            directory: directory.byId,
            findMembers: directory.find,
            saveUsage: (usage, detail) => this.saveUsage(run.runId, usage, { detail }),
            embedding: this.deps.embedding,
            atWork: this.deps.atWork,
            accounts: this.deps.units?.accounts,
            orders: this.deps.units?.orders,
            meetings: this.deps.units?.meetings,
            siteUrl: this.deps.siteUrl,
            answered: answered.promise,
            word,
          }),
          };
        },
        // A model that spoke then failed ends the reply: the next one would answer a second time.
        { freeOnly: overBudget, spoke: () => send.sentMessageIds.length > 0 },
      );

      if (!outcome.ok) {
        spoke = send.sentMessageIds.length > 0;
        await this.callUnits(target, waiting, undefined, null);
        if (run.addressed && !spoke) {
          const sent = await target.reply(outgoing(pickOfflineLine()));
          send.sentMessageIds.push(sent.id);
        }
        await this.saveUsage(run.runId, outcome.usage, { replyMessageIds: send.sentMessageIds, detail: spoke ? "réponse envoyée, puis erreur" : "offline" });
        if (spoke) {
          this.decide({ ...base(), outcome: "replied", details: { context: ["réponse envoyée, puis le modèle a planté : pas de second essai", ...outcome.usage.map((u) => `${u.model} : ${(u.error ?? u.status).slice(0, 160)}`)] } });
          return true;
        }
        const why = [
          ...(overBudget ? ["budget du jour atteint : modèles gratuits seulement"] : []),
          ...outcome.skipped.map((s) => `sauté : ${s}`),
          ...outcome.usage.map((u) => `${u.model} : ${(u.error ?? u.status).slice(0, 160)}`),
        ];
        this.decide({ ...base(), outcome: "offline", details: { context: ["tous mes modèles étaient indisponibles : réponse toute faite", ...why] } });
        return send.sentMessageIds.length > 0;
      }

      // Safety net: when addressed, text written outside the tools is still what it meant to say.
      const strayText = outcome.result.text.trim();
      const straySent = run.addressed && strayText !== "" && send.sentMessageIds.length === 0 && !send.silenced;
      if (straySent) {
        const tag = [sourcesUnder(strayText), modelTag(outcome.ref, outcome.isFallback, settings.value), notice ? DM_NOTICE : ""].filter(Boolean).join("\n");
        for (const [i, part] of splitWithTail(cleanOutgoing(strayText), tag || undefined).entries()) {
          const sent = i === 0 ? await target.reply(outgoing(part, send)) : await channel.send(outgoing(part));
          send.sentMessageIds.push(sent.id);
        }
      }

      // A file made but not sent with a message (same step, or it forgot): it goes out on its own.
      if (send.files?.length && !send.silenced) {
        const sent = await target.reply(outgoing("", send));
        send.sentMessageIds.push(sent.id);
      }

      spoke = send.sentMessageIds.length > 0;
      const said = describeRun(outcome.result, { participants: [], authorId: target.author.id, skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly: false }).sent ?? strayText;
      const [firstId] = send.sentMessageIds;
      await this.callUnits(target, waiting, word, firstId ? { id: firstId, text: said } : null);

      const toolsCalled = outcome.result.steps.flatMap((step) => step.toolCalls.map((call) => call.toolName));
      // Every step must call a tool now: text sent outside them is a slip worth seeing in the journal.
      await this.saveUsage(run.runId, outcome.usage, {
        replyMessageIds: send.sentMessageIds,
        detail: [toolsCalled.length ? toolsCalled.join(", ") : "silence", straySent ? "texte hors outil" : ""].filter(Boolean).join(" · "),
      });

      if (send.sentMessageIds.length > 0 || send.reacted) {
        this.lastExchange.set(target.channelId, {
          at: Date.now(),
          withAuthorId: target.author.id,
          withName: target.member?.displayName ?? target.author.username,
          interrupted: false,
          since: [],
        });
        await recordInteraction(db, target.author.id);
        await recordSkillUse(db, skills.map((k) => k.id));
        const said = describeRun(outcome.result, { participants, authorId: target.author.id, skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly: false }).sent ?? "";
        const asked = followUps.filter((f) => mentionsFollowUp(f.about, said));
        await markFollowUpsAsked(db, asked.map((f) => f.id), send.sentMessageIds[0] ?? null);
        if (target.author.bot) this.loopGuard.recordReplyToBot(target.channelId);
      }
      this.decide({
        ...base(),
        outcome: send.sentMessageIds.length > 0 ? "replied" : send.reacted ? "reacted" : "silent",
        details: { ...(run.triage ? { triage: run.triage } : {}), ...describeRun(outcome.result, {
          participants,
          authorId: target.author.id,
          skills: skills.map((k) => k.name),
          resolutions: selfState.resolutions ?? [],
          mentionNote: this.mentionNote(target, directory),
          fallback: outcome.isFallback ? `modèle de secours : ${shortModelName(outcome.ref)}` : null,
          freeOnly: overBudget,
        }),
        memory: { messages: elsewhere.reduce((n, p) => n + p.messages.length, 0), places: elsewhere.map((p) => p.where), mood: selfState.mood },
        },
      });
      log.info(
        { channelId: target.channelId, model: outcome.ref.id, fallback: outcome.isFallback, sent: send.sentMessageIds.length },
        send.sentMessageIds.length ? "replied" : "stayed silent",
      );
      return send.sentMessageIds.length > 0 || send.reacted;
    } catch (error) {
      this.deps.log.error({ err: error, messageId: target.id }, "reply failed");
      return false;
    } finally {
      answered.resolve(spoke);
      stopTyping();
      this.busyChannels.delete(target.channelId);
      this.answerWaiting(target.channelId);
    }
  }

  private wait(message: Message): void {
    const list = (this.waiting.get(message.channelId) ?? []).filter((m) => m.id !== message.id);
    list.push(message);
    this.waiting.set(message.channelId, list.slice(-MAX_WAITING));
    this.deps.log.debug({ channelId: message.channelId, messageId: message.id, waiting: list.length }, "waits for its turn");
  }

  /** One run for everything addressed to it in the meantime: the latest is the target, the others are marked. */
  private answerWaiting(channelId: string): void {
    const list = this.waiting.get(channelId);
    this.waiting.delete(channelId);
    const target = list?.at(-1);
    if (!list || !target || this.deps.settings.value.paused) return;
    const others = list.slice(0, -1);
    void this.respond(target, {
      addressed: true,
      runId: randomUUID(),
      triageReason: null,
      usage: [],
      trigger: others.length ? `${String(list.length)} messages arrivés pendant une réponse` : "message arrivé pendant une réponse",
      waiting: others,
    });
  }

  /** Its answer is out: those of its team it called speak, and those the messages @mentioned with it. */
  private async callUnits(target: Message, waiting: readonly Message[], word: Word | undefined, said: { id: string; text: string } | null): Promise<void> {
    const desk = this.deps.units?.desk;
    if (!desk) return;
    try {
      const words = word ? desk.wordsIn(word, said?.text ?? "") : [];
      const by = (w: Called) => w.message ?? target;
      for (const m of [target, ...waiting]) {
        for (const w of await desk.alsoCalled(m)) if (!words.some((given) => given.unit === w.unit && by(given) === m)) words.push({ ...w, message: m });
      }
      for (const asker of new Set(words.map(by))) {
        const theirs = words.filter((w) => by(w) === asker);
        void desk.giveWord(asker, theirs, asker === target ? said : null, () => this.directory(), async () => (await this.see(asker)).texts);
      }
    } catch (err) {
      this.deps.log.error({ err, messageId: target.id }, "units not called");
    }
  }

  /**
   * « @Bot fais ceci avec @ARCHIVE-9 »: the request is for the first person tagged, and
   * ARCHIVE-9 is only named. The model is told, so it doesn't answer in their place.
   */
  private mentionNote(target: Message, directory: Directory): string | null {
    const first = /<@!?(\d+)>/.exec(target.content)?.[1];
    if (!first || first === this.deps.selfId || target.mentions.repliedUser?.id === this.deps.selfId) return null;
    if (!target.mentions.users.has(this.deps.selfId)) return null;
    // One of its own units: called together, it answers for both.
    if (this.deps.units?.desk.isUnit(first)) return "Le message cite aussi quelqu'un de ton équipe : tu réponds pour toi, et ceux qu'il mentionne répondront juste après, tout seuls.";
    const name = directory.names.get(first) ?? target.mentions.users.get(first)?.username ?? "quelqu'un d'autre";
    return `Le message interpelle d'abord ${name} : la demande s'adresse à lui, toi tu es seulement cité. Ne réponds pas à sa place ; réagis à ce qui te concerne, ou tais-toi.`;
  }

  /** Stores what it decided about a message, for the journal and the backstage page. Never blocks. */
  private decide(input: DecisionInput): void {
    recordDecision(this.deps.db, input).catch((err: unknown) => {
      this.deps.log.warn({ err }, "could not record decision");
    });
  }

  /**
   * Looks at the images and reads the files it hasn't seen yet: the target's first, then the
   * channel's last half hour. The target's files are also read whole, for this reply only.
   * A private DM isn't stored: its images and files are looked at on the spot and returned, never kept,
   * and those calls go with the answer's run (`privateRun`).
   */
  private async see(target: Message, privateRun?: string): Promise<Seen> {
    const { vision, db } = this.deps;
    const seen: Seen = { images: [], files: [], texts: new Map() };
    try {
      const attachments = attachmentsOf(target);
      const files = attachments.filter((a) => a.kind === "file");
      const loaded = new Map<string, LoadedFile>();
      const problems = new Map<string, string>();
      await Promise.all(
        files.map(async (f) => {
          try {
            if (f.error) throw new Error(f.error);
            loaded.set(f.id, await loadFile(f.url, f.name));
          } catch (error) {
            problems.set(f.id, error instanceof Error ? error.message.slice(0, 200) : "erreur inconnue");
          }
        }),
      );
      for (const [id, file] of loaded) seen.texts.set(id, file.text);
      if (privateRun !== undefined) {
        const allowed = attachments.length > 0 && (await visionAllowed(vision));
        const looked = allowed ? await Promise.all(attachments.filter((a) => a.kind !== "file").map((i) => describeImage(vision, { ...i, content: target.content }, privateRun))) : [];
        seen.images = looked.filter((d): d is string => Boolean(d));
        seen.files = await Promise.all(
          files.map(async (f) => {
            const file = loaded.get(f.id);
            const summary = file && allowed ? await describeFile(vision, { ...f, content: target.content }, { loaded: file, privateRun }) : null;
            return { id: f.id, name: f.name ?? "sans nom", summary, problem: problems.get(f.id) ?? null };
          }),
        );
        return seen;
      }
      const own = await pendingImages(db, { messageIds: [target.id] }, 8);
      const recent = await pendingImages(db, { channelId: target.channelId, since: new Date(Date.now() - FRESH_IMAGES_MS) }, FRESH_IMAGES);
      const pending = [...own, ...recent.filter((r) => !own.some((o) => o.id === r.id))];
      if (pending.length) await describePending(vision, pending, loaded);
    } catch (err) {
      this.deps.log.warn({ err }, "images not seen");
    }
    return seen;
  }

  /** Fragments of the people here that are closest in meaning to the message, old ones included. */
  private async recall(target: Message, peopleIds: string[], runId: string) {
    const { embedding, db } = this.deps;
    const text = target.content.trim();
    if (!embedding || text.length < 12 || peopleIds.length === 0 || !(await vectorStoreReady(db))) return [];
    const outcome = await embedTexts(embedding, [text]);
    await this.saveUsage(runId, [outcome.usage], { detail: "souvenirs par le sens" });
    const vector = outcome.vectors?.[0];
    if (!vector) return [];
    const facts = await similarFacts(db, vector, { memberIds: peopleIds, limit: RECALLED, min: 0.55 });
    return facts.map((f) => ({ id: f.ref, who: f.memberName, nature: f.nature, confidence: f.confidence, content: f.content }));
  }

  /** Short memory: what the target author said lately outside this conversation. */
  private async elsewhere(target: Message, history: TranscriptMessage[]) {
    const recent = await recentWithMember(this.deps.db, this.deps.selfId, target.author.id, {
      since: new Date(Date.now() - SHORT_MEMORY_MS),
      excludeIds: history.map((m) => m.id),
      limit: SHORT_MEMORY_MESSAGES,
    });
    const places = new Map<string, { where: string; messages: TranscriptMessage[] }>();
    for (const message of recent) {
      let place = places.get(message.channelId);
      if (!place) {
        const channel = target.client.channels.cache.get(message.channelId);
        const name = channel && "name" in channel ? channel.name : null;
        const where =
          message.guildId === null ? "en message privé" : message.channelId === target.channelId ? "plus tôt ici" : `#${name ?? "un autre salon"}`;
        place = { where, messages: [] };
        places.set(message.channelId, place);
      }
      place.messages.push(message);
    }
    return [...places.values()];
  }

  /** Names of every member, refreshed every few minutes, to resolve tags and nicknames. */
  private async directory(): Promise<Directory> {
    if (this.cachedDirectory && Date.now() - this.cachedDirectory.loadedAt < DIRECTORY_TTL_MS) return this.cachedDirectory;
    this.cachedDirectory = await loadDirectory(this.deps.db, this.deps.selfId, this.deps.units?.desk.team() ?? []);
    return this.cachedDirectory;
  }

  /**
   * Everyone who wrote in the window, plus the people the target message tags or names
   * ("parle-moi de jp") and those tagged earlier, so their profile is at hand.
   */
  private async participants(history: TranscriptMessage[], target: Message, directory: Directory): Promise<Participant[]> {
    const { selfId } = this.deps;
    const people = new Map<string, { name: string; isBot: boolean }>();
    // Its units have no dossier: nothing to say of them here.
    for (const m of history) if (!m.isSelf && !this.deps.units?.desk.isUnit(m.authorId)) people.set(m.authorId, { name: m.authorName, isBot: m.authorIsBot });
    people.set(target.author.id, { name: target.member?.displayName ?? target.author.username, isBot: target.author.bot });
    const mentioned = [
      ...target.mentions.users.keys(),
      ...directory.find(target.content, MAX_MENTIONED),
      ...history.flatMap((m) => ("mentionedIds" in m && Array.isArray(m.mentionedIds) ? (m.mentionedIds as string[]) : [])),
    ];
    let added = 0;
    for (const id of mentioned) {
      const member = directory.byId.get(id);
      if (added >= MAX_MENTIONED || id === selfId || people.has(id) || !member) continue;
      people.set(id, { name: member.name, isBot: member.isBot });
      added += 1;
    }
    const [contexts, preferences] = await Promise.all([memberContexts(this.deps.db, [...people.keys()]), preferencesFor(this.deps.db, [...people.keys()])]);
    return [...people].map(([id, info]) => {
      const ctx = contexts.get(id);
      return {
        id,
        name: info.name,
        isBot: info.isBot,
        summary: ctx?.summary ?? null,
        card: ctx?.card ?? null,
        affinity: ctx?.affinity ?? null,
        trust: ctx?.trust ?? null,
        feeling: ctx?.feeling ?? null,
        introduced: ctx?.introduced ?? false,
        preferences: preferences.get(id) ?? [],
      };
    });
  }

  private async saveUsage(
    runId: string,
    usage: UsageRecord[],
    extra: { replyMessageIds?: string[]; detail?: string | null },
  ): Promise<void> {
    const rows: AiUsageInput[] = usage.map((record, index) => ({
      ...record,
      runId,
      detail: record.status === "ok" ? (extra.detail ?? null) : null,
      replyMessageIds: index === usage.length - 1 ? (extra.replyMessageIds ?? []) : [],
      version: this.deps.version,
    }));
    if (rows.length === 0 && extra.replyMessageIds?.length) {
      rows.push({
        runId,
        task: "reply",
        provider: "none",
        model: "offline",
        upstreamProvider: null,
        fallbackReason: "all providers unavailable",
        inputTokens: 0,
        outputTokens: 0,
        reasoningTokens: 0,
        costUsd: 0,
        durationMs: 0,
        status: "error",
        error: null,
        detail: extra.detail ?? null,
        replyMessageIds: extra.replyMessageIds,
        version: this.deps.version,
      });
    }
    await recordAiUsage(this.deps.db, rows).catch((err: unknown) => {
      this.deps.log.warn({ err }, "could not record AI usage");
    });
  }
}
