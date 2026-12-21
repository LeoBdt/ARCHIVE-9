import { randomUUID } from "node:crypto";
import { unitAnswer, type EmbeddingConfig, type UsageRecord } from "@archive-9/ai";
import { cleanOutgoing, doorLine, fileLine, formatTranscript, sourcesLine, splitWithTail, tidyLine, unitCalled, unitDetail, type UnitId } from "@archive-9/core";
import { budgetSpent, liveliestChannel, optedOutIds, recentMessages, recordAiUsage, recordDecision, type Database, type DecisionInput, type Introspector } from "@archive-9/db";
import type { ToolSet } from "ai";
import type { Client, Message } from "discord.js";
import { during, type AtWork } from "../at-work.ts";
import { createSendTools, type SendState } from "../discord/send-tools.ts";
import { isInAgents } from "../discord/zone.ts";
import type { AiRuntime } from "@archive-9/ai";
import type { TidyReport } from "../learning/tidy.ts";
import type { Logger } from "../logger.ts";
import { describeRun, modelTag, type Directory } from "../pipeline.ts";
import type { SettingsStore } from "../settings.ts";
import type { SourceCode } from "../source.ts";
import type { ToolContext } from "../tools/context.ts";
import { createHealthTools } from "../tools/health.ts";
import { createMemoryTools } from "../tools/memory.ts";
import { createOrderTool, createTeamTools } from "../tools/team.ts";
import { createWebTools } from "../tools/web.ts";
import { newWebUses, webSourcesLine } from "../web-sources.ts";
import type { WebAccess } from "../web.ts";
import type { UnitAccounts } from "./accounts.ts";
import type { Orders } from "./orders.ts";

/** What a unit reads of the channel before it answers: the triage's own window. */
const WINDOW = 10;
/** Messages a unit keeps waiting while it answers; past that they go unanswered, as for ARCHIVE-9. */
const MAX_WAITING = 5;

export interface UnitDeskDeps {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  settings: SettingsStore;
  accounts: UnitAccounts;
  orders: Orders;
  discord: Client;
  selfId: string;
  guildId: string;
  agentsCategoryId: string | null;
  siteOwnerId: string | null;
  timezone: string;
  version: string;
  introspector: Introspector | null;
  source: SourceCode | null;
  web: WebAccess;
  embedding?: EmbeddingConfig;
  atWork?: AtWork;
}

/** The tools of a unit's own job: they read, make a file or take an order. None of them acts on the server. */
export function unitTools(unit: UnitId, ctx: ToolContext, target: Message): ToolSet {
  const { myTeam } = createTeamTools(ctx);
  switch (unit) {
    case 1:
      return { myTeam, whyDidI: createHealthTools(ctx).whyDidI };
    case 2: {
      const { searchArchives, readFragment } = createMemoryTools(ctx);
      return { myTeam, searchArchives, readFragment, ...createOrderTool(ctx, 2) };
    }
    case 3:
      return { myTeam, ...createOrderTool(ctx, 3) };
    case 4:
      return createOrderTool(ctx, 4);
    case 5:
      return createWebTools(ctx);
    case 6:
      return { myTeam, searchArchives: createMemoryTools(ctx).searchArchives, makeFile: createSendTools(ctx.channel, target, ctx.send, undefined, [], ctx.timezone).makeFile };
    case 8: {
      const { myHealth, whyDidI } = createHealthTools(ctx);
      return { myTeam, myHealth, whyDidI };
    }
    default:
      return { myTeam };
  }
}

/** What ARCHIVE-1 to 8 say on Discord: their answers when spoken to, and a few lines of their own in AGENTS. */
export class UnitDesk {
  private readonly deps: UnitDeskDeps;
  private readonly queues = new Map<UnitId, { size: number; tail: Promise<void> }>();
  /** Channels where 1 already closed the door, until a human writes there. */
  private readonly closed = new Set<string>();

  constructor(deps: UnitDeskDeps) {
    this.deps = deps;
  }

  isUnit(userId: string): boolean {
    return this.deps.accounts.unitOf(userId) !== null;
  }

  team(): { unit: UnitId; userId: string }[] {
    return this.deps.accounts.connected().flatMap((unit) => {
      const userId = this.deps.accounts.idOf(unit);
      return userId ? [{ unit, userId }] : [];
    });
  }

  /** Whom a server message speaks to, among the connected units. */
  called(message: Message): UnitId | null {
    if (message.guildId !== this.deps.guildId) return null;
    return unitCalled(
      {
        content: message.content,
        mentionedIds: [...message.mentions.users.keys()],
        repliedToId: message.mentions.repliedUser?.id ?? null,
        inAgents: isInAgents(message.channel, this.deps.agentsCategoryId),
      },
      this.deps.accounts.directory(),
      this.deps.selfId,
    );
  }

  /** One message at a time per unit, in order. */
  async answer(message: Message, unit: UnitId, directory: () => Promise<Directory>): Promise<void> {
    const { settings, db } = this.deps;
    const parentId = "parentId" in message.channel ? message.channel.parentId : null;
    const queue = this.queues.get(unit) ?? { size: 0, tail: Promise.resolve() };
    const reason = message.author.bot
      ? "foreign_bot"
      : settings.value.paused
        ? "paused"
        : !settings.isListened(message.channelId, parentId)
          ? "not_listened"
          : (await optedOutIds(db, [message.author.id])).has(message.author.id)
            ? "opted_out"
            : queue.size >= MAX_WAITING
              ? "unit_busy"
              : null;
    if (reason) {
      this.decide({ ...this.about(message), outcome: "ignored", reason });
      return;
    }
    queue.size++;
    queue.tail = queue.tail.then(async () => {
      try {
        await during(this.deps.atWork, { unit, kind: "reply", channelId: message.channelId, guildId: message.guildId, memberId: message.author.id }, () => this.answerNow(message, unit, directory));
      } catch (err) {
        this.deps.log.error({ err, unit, messageId: message.id }, "unit answer failed");
      } finally {
        queue.size--;
      }
    });
    this.queues.set(unit, queue);
    await queue.tail;
  }

  private async answerNow(message: Message, unit: UnitId, directory: () => Promise<Directory>): Promise<void> {
    const { db, ai, log, settings, accounts, timezone } = this.deps;
    const own = accounts.idOf(unit);
    if (!own || !message.channel.isSendable()) return;
    // 4 never writes: no « écrit… » either.
    const stopTyping = unit === 4 ? () => undefined : accounts.typing(unit, message.channelId);
    const runId = randomUUID();
    const authorName = message.member?.displayName ?? message.author.globalName ?? message.author.username;
    try {
      const known = await directory();
      const names = new Map([...known.names, [this.deps.selfId, "ARCHIVE-9"], [own, `ARCHIVE-${String(unit)} (toi)`]]);
      const history = await recentMessages(db, message.channelId, own, WINDOW);
      const transcript = formatTranscript(history, { targetId: message.id, maxContentLength: 1_500, timeZone: timezone, names, selfLabel: `ARCHIVE-${String(unit)} (toi)` });
      const send: SendState = { sentMessageIds: [], reacted: false, silenced: false };
      const webUses = newWebUses();
      const ctx: ToolContext = {
        db,
        ai,
        log,
        settings,
        target: message,
        channel: message.channel,
        send,
        selfId: this.deps.selfId,
        guildId: this.deps.guildId,
        agentsCategoryId: this.deps.agentsCategoryId,
        addressed: true,
        siteOwnerId: this.deps.siteOwnerId,
        introspector: this.deps.introspector,
        source: this.deps.source,
        web: this.deps.web,
        webUses,
        timezone,
        names,
        directory: known.byId,
        findMembers: known.find,
        saveUsage: (usage, detail) => this.saveUsage(runId, usage, detail),
        embedding: this.deps.embedding,
        atWork: this.deps.atWork,
        accounts,
        orders: this.deps.orders,
      };
      const freeOnly = await budgetSpent(db, "reply", settings.budgets().reply);
      const outcome = await unitAnswer(
        ai,
        { unit, now: new Date(), timezone, channelName: "name" in message.channel ? message.channel.name : null, targetId: message.id, authorName, transcript },
        unitTools(unit, ctx, message),
        { freeOnly },
      );
      await this.saveUsage(runId, outcome.usage, unitDetail(unit, "réponse"));
      const base = { ...this.about(message), runId, outcome: "unit" as const, addressed: true, content: message.content, reason: `s'adresse à ARCHIVE-${String(unit)}` };
      if (!outcome.ok) {
        await accounts.react(unit, message.channelId, message.id, "💤");
        this.decide({ ...base, reason: "aucun modèle disponible", details: { unit, context: outcome.usage.map((u) => `${u.model} : ${(u.error ?? u.status).slice(0, 160)}`) } });
        return;
      }
      const { steps, reasoning } = describeRun(outcome.result, { participants: [], authorId: message.author.id, skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly });
      if (unit === 4) {
        const ordered = steps.find((s) => s.tool === "takeOrder")?.output as { ok?: boolean } | undefined;
        // An order taken already got its 🫡.
        if (!ordered?.ok) await accounts.react(4, message.channelId, message.id, ordered ? "🙅" : "👀");
        this.decide({ ...base, details: { unit, steps, reasoning } });
        return;
      }
      const text = cleanOutgoing(outcome.result.text);
      const tail = [settings.value.showWebSources ? webSourcesLine(webUses, text) : null, modelTag(outcome.ref, outcome.isFallback, settings.value)].filter(Boolean).join("\n");
      const parts = splitWithTail(text, tail || undefined);
      let sent = false;
      for (const [i, content] of parts.entries()) {
        const id = await accounts.say(unit, { channelId: message.channelId, content, ...(i === 0 ? { replyTo: message.id, files: send.files } : {}) });
        if (!id) break;
        sent = true;
      }
      this.decide({ ...base, details: { unit, steps, reasoning, sent: sent ? text : null } });
      log.info({ unit, channelId: message.channelId, model: outcome.ref.id, sent }, "unit answered");
    } finally {
      stopTyping();
    }
  }

  /** A human wrote: 1 may close that channel again. */
  humanSpoke(channelId: string): void {
    this.closed.delete(channelId);
  }

  /** Too many answers in a row between bots: 1 says so once, in AGENTS. */
  async closeDoor(message: Message): Promise<void> {
    if (this.closed.has(message.channelId) || this.deps.settings.value.paused || !this.freeSpeech(message)) return;
    this.closed.add(message.channelId);
    await this.deps.accounts.say(1, { channelId: message.channelId, content: doorLine(message.member?.displayName ?? message.author.username) });
  }

  /** 3's report of the evening, where people talk in AGENTS. */
  async tidied(report: TidyReport): Promise<void> {
    const { discord, settings, accounts, agentsCategoryId, guildId, db } = this.deps;
    if (report.dossiers === 0 || settings.value.paused || !agentsCategoryId || !accounts.has(3)) return;
    const channels = [...(discord.guilds.cache.get(guildId)?.channels.cache.values() ?? [])].filter((c) => c.parentId === agentsCategoryId && c.isTextBased() && settings.isListened(c.id, c.parentId));
    const channelId = await liveliestChannel(db, channels.map((c) => c.id));
    if (channelId) await accounts.say(3, { channelId, content: tidyLine(report) });
  }

  /** Whether this unit speaks for itself here: AGENTS only, with its account connected. */
  speaksHere(unit: UnitId, message: Message): boolean {
    return this.freeSpeech(message) && this.deps.accounts.has(unit);
  }

  /** 5 posts what it found, under ARCHIVE-9's answer. */
  sources(channelId: string, replyTo: string | undefined, line: string): Promise<string | null> {
    return this.deps.accounts.say(5, { channelId, content: sourcesLine(line), replyTo });
  }

  /** 6 drops the files itself, for whoever asked. */
  drop(message: Message, files: NonNullable<SendState["files"]>): Promise<string | null> {
    return this.deps.accounts.say(6, { channelId: message.channelId, content: fileLine(files.map((f) => f.name)), replyTo: message.id, files });
  }

  private freeSpeech(message: Message): boolean {
    return message.guildId === this.deps.guildId && isInAgents(message.channel, this.deps.agentsCategoryId);
  }

  private about(message: Message) {
    return {
      messageId: message.id,
      channelId: message.channelId,
      channelName: "name" in message.channel ? message.channel.name : null,
      guildId: message.guildId,
      authorId: message.author.id,
      inAgents: isInAgents(message.channel, this.deps.agentsCategoryId),
    };
  }

  private decide(input: DecisionInput): void {
    recordDecision(this.deps.db, input).catch((err: unknown) => {
      this.deps.log.warn({ err }, "could not record decision");
    });
  }

  private async saveUsage(runId: string, usage: UsageRecord[], detail: string): Promise<void> {
    await recordAiUsage(this.deps.db, usage.map((u) => ({ ...u, runId, detail, version: this.deps.version }))).catch((err: unknown) => {
      this.deps.log.warn({ err }, "could not record unit usage");
    });
  }
}
