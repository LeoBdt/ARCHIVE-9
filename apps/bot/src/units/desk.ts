import { randomUUID } from "node:crypto";
import { unitAnswer, type AiRuntime, type EmbeddingConfig, type PassPause, type UsageRecord } from "@archive-9/ai";
import { cleanOutgoing, doorLine, formatTranscript, healthLine, isTrivialContent, passLine, releaseLine, tidyLine, unitCalled, unitDetail, unitsTagged, type TranscriptMessage, type UnitId } from "@archive-9/core";
import { budgetSpent, healthReport, optedOutIds, readBotStateKey, recentMessages, recordAiUsage, recordDecision, writeBotState, type Database, type DecisionInput, type Introspector, type UnitTask } from "@archive-9/db";
import type { ToolSet } from "ai";
import type { Client, Message } from "discord.js";
import { during, type AtWork } from "../at-work.ts";
import { createSendTools, type SendState } from "../discord/send-tools.ts";
import { isInAgents } from "../discord/zone.ts";
import type { TidyReport } from "../learning/tidy.ts";
import type { Logger } from "../logger.ts";
import { describeRun, loadDirectory, modelTag, type Directory } from "../pipeline.ts";
import type { SettingsStore } from "../settings.ts";
import type { SourceCode } from "../source.ts";
import type { ToolContext, Word } from "../tools/context.ts";
import { createHealthTools } from "../tools/health.ts";
import { createMemoryTools } from "../tools/memory.ts";
import { createColleagueTool, createOrderTool, createTeamTools } from "../tools/team.ts";
import { createWebTools } from "../tools/web.ts";
import { newWebUses, webSourcesLine } from "../web-sources.ts";
import type { WebAccess } from "../web.ts";
import type { UnitAccounts } from "./accounts.ts";
import { mindOf } from "./minds.ts";
import { agentsChannel, speak, unitLine, type Orders, type Situation } from "./orders.ts";

/**
 * What a unit reads of the channel before it answers: ARCHIVE-9's own window. They may talk among
 * themselves as long as the human's message still shows in it.
 */
const WINDOW = 20;
/** Whoever it just answered may go on without naming it: as long as for ARCHIVE-9. */
const FOLLOW_UP_MS = 2 * 60_000;
/** What it writes when a message that names nobody isn't for it. */
const NOT_FOR_ME = /^\W*silence\W*$/i;
const DAY_MS = 24 * 60 * 60_000;
const PASS_KEY = "unit_pass_told";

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

/** Looks at the images and files of a message; the whole text of each file, by attachment. */
export type See = () => Promise<ReadonlyMap<string, string>>;
/** Someone ARCHIVE-9 or a human wants to hear, and under whose message. */
export interface Called {
  unit: UnitId;
  what: string;
  /** Another person's message than the one being answered. */
  message?: Message;
}

/** One human message and what follows from it between units. The next one to them in the channel ends their chatter. */
interface Exchange {
  message: Message;
  directory: () => Promise<Directory>;
  see: See | undefined;
  /** It wasn't for the unit after all. */
  passed?: boolean;
  /** Those still to speak, in order. */
  next: Turn[];
  /** What was said here, which the archives may not hold yet. */
  said: TranscriptMessage[];
}

interface Turn {
  unit: UnitId;
  /** The message it answers. */
  replyTo: string;
  calledBy: { unit: UnitId; what: string } | null;
  /** Asked by a human or by ARCHIVE-9, which left it the answer: said whatever comes meanwhile. Between units, not. */
  owed: boolean;
  /** The human went on without naming it. */
  followUp?: boolean;
}

export interface PassNews {
  reason: PassPause;
  until: Date;
  /** The model that answers meanwhile. */
  next: string | null;
}

/** The tools of a unit's own job: they read, make a file, take an order or give the word. None of them acts on the server. */
export function unitTools(unit: UnitId, ctx: ToolContext, target: Message): ToolSet {
  const tools = jobTools(unit, ctx, target);
  // An order comes from a human: a colleague who gives the word can't pass one on.
  if (!ctx.addressed) delete tools.takeOrder;
  return ctx.word?.to.length ? { ...tools, ...createColleagueTool(ctx) } : tools;
}

function jobTools(unit: UnitId, ctx: ToolContext, target: Message): ToolSet {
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
      return { searchArchives: createMemoryTools(ctx).searchArchives, ...createOrderTool(ctx, 4) };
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
  private readonly queues = new Map<UnitId, Promise<void>>();
  /** Who spoke last in each channel, and to whom. */
  private readonly talks = new Map<string, { unit: UnitId; withId: string; at: number }>();
  /** Channels where 1 already closed the door, until a human writes there. */
  private readonly closed = new Set<string>();
  /** The exchange going on in each channel. */
  private readonly exchanges = new Map<string, Exchange>();
  /** One at a time: two models leaving the pass together are one piece of news. */
  private passNews: Promise<unknown> = Promise.resolve();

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

  /** A human speaks to a unit: it answers, then whoever it gives the word to. */
  async answer(message: Message, unit: UnitId, directory: () => Promise<Directory>, see?: See): Promise<void> {
    const { settings, db } = this.deps;
    const reason = message.author.bot
      ? "foreign_bot"
      : settings.value.paused
        ? "paused"
        : !this.listened(message)
          ? "not_listened"
          : (await optedOutIds(db, [message.author.id])).has(message.author.id)
            ? "opted_out"
            : null;
    if (reason) {
      this.decide({ ...this.about(message), outcome: "ignored", reason });
      return;
    }
    // Several @mentioned together: each answers, in order.
    const tagged = unitsTagged(message.content, this.deps.accounts.directory());
    const all = tagged.includes(unit) ? tagged : [unit];
    await this.follow({ message, directory, see, next: all.map((u) => ({ unit: u, replyTo: message.id, calledBy: null, owed: true })), said: [] });
  }

  /** Someone else than the person a unit just answered wrote here: what comes next isn't a follow-up. */
  heard(message: Message): void {
    if (this.talks.get(message.channelId)?.withId !== message.author.id) this.talks.delete(message.channelId);
  }

  /** Whoever a unit just answered in AGENTS goes on without naming it: it answers, unless it sees it isn't for it. False then. */
  async followUp(message: Message, directory: () => Promise<Directory>, see?: See): Promise<boolean> {
    const last = this.talks.get(message.channelId);
    if (last?.withId !== message.author.id || Date.now() - last.at > FOLLOW_UP_MS) return false;
    if (message.mentions.users.size > 0 || message.reference || this.deps.settings.value.paused) return false;
    if (isTrivialContent(message.content) && (message.content.trim() !== "" || message.attachments.size === 0)) return false;
    if (!(await this.callable(message)).includes(last.unit)) return false;
    const ex: Exchange = { message, directory, see, next: [{ unit: last.unit, replyTo: message.id, calledBy: null, owed: true, followUp: true }], said: [] };
    await this.follow(ex);
    return !ex.passed;
  }

  /** Units a human @mentioned together with ARCHIVE-9: they answer too, after it. */
  async alsoCalled(message: Message): Promise<Called[]> {
    const tagged = message.author.bot || message.guildId !== this.deps.guildId || !this.listened(message) ? [] : unitsTagged(message.content, this.deps.accounts.directory());
    if (tagged.length === 0 || (await optedOutIds(this.deps.db, [message.author.id])).has(message.author.id)) return [];
    return tagged.map((unit) => ({ unit, what: "la personne t'a mentionné avec lui dans son message : réponds à ce qui te concerne, sans redire ce qu'il a dit" }));
  }

  /** Those ARCHIVE-9 can give the word to, under this human's message. */
  async callable(message: Message): Promise<UnitId[]> {
    const optedOut = (await optedOutIds(this.deps.db, [message.author.id])).has(message.author.id);
    return message.author.bot || optedOut || !this.freeSpeech(message) || !this.listened(message) ? [] : this.deps.accounts.connected();
  }

  /** Those an answer of ARCHIVE-9 gives the word to: the one it called with its tool, and those it @mentions. */
  wordsIn(word: Word, text: string): Called[] {
    const tagged = unitsTagged(text, this.deps.accounts.directory()).filter((unit) => word.to.includes(unit) && !word.given.some((w) => w.unit === unit));
    return [...word.given, ...tagged.map((unit) => ({ unit, what: "il t'appelle dans son message : réponds à ce qu'il te dit à toi, ou à ce qu'il demande à tout le monde" }))];
  }

  /** ARCHIVE-9 gave the word: they speak under its answer, or under the message when it said nothing. */
  async giveWord(message: Message, words: readonly Called[], said: { id: string; text: string } | null, directory: () => Promise<Directory>, see?: See): Promise<void> {
    if (message.author.bot || words.length === 0) return;
    const ex: Exchange = { message, directory, see, next: words.map(({ unit, what }) => ({ unit, replyTo: said?.id ?? message.id, calledBy: { unit: 9, what }, owed: true })), said: [] };
    if (said) ex.said.push({ id: said.id, authorId: this.deps.selfId, authorName: "ARCHIVE-9", authorIsBot: true, isSelf: false, content: said.text, replyToId: message.id, createdAt: new Date() });
    await this.follow(ex);
  }

  /** One turn after the other, each in its unit's own queue: a unit never waits for a colleague while it holds its place. */
  private async follow(ex: Exchange): Promise<void> {
    const { channelId, guildId, author } = ex.message;
    this.exchanges.set(channelId, ex);
    for (let now = ex.next.shift(); now; now = ex.next.shift()) {
      const turn = now;
      const said = (this.queues.get(turn.unit) ?? Promise.resolve()).then(async () => {
        try {
          // Its turn may come late: the pause fell, or the human moved on.
          if (this.deps.settings.value.paused) {
            if (turn.owed) this.decide({ ...this.about(ex.message), outcome: "ignored", reason: "paused" });
            return;
          }
          if (!turn.owed && !this.goesOn(ex)) return;
          const called = await during(this.deps.atWork, { unit: turn.unit, kind: "reply", channelId, guildId, memberId: author.id }, () => this.takeTurn(ex, turn));
          // Whoever was just spoken to answers before those already waiting.
          ex.next.unshift(...called);
        } catch (err) {
          this.deps.log.error({ err, unit: turn.unit, messageId: turn.replyTo }, "unit answer failed");
        }
      });
      this.queues.set(turn.unit, said);
      await said;
    }
    if (this.exchanges.get(channelId) === ex) this.exchanges.delete(channelId);
  }

  private goesOn(ex: Exchange): boolean {
    return this.exchanges.get(ex.message.channelId) === ex;
  }

  /** Whom it may give the word to: anyone who isn't about to speak, while the human's message still shows to the next one. */
  private colleagues(ex: Exchange, speaker: UnitId): UnitId[] {
    if (!this.freeSpeech(ex.message) || !this.goesOn(ex) || ex.said.length + 2 > WINDOW) return [];
    return this.deps.accounts.connected().filter((unit) => unit !== speaker && !ex.next.some((t) => t.unit === unit));
  }

  /** One unit says one thing. Returns those it gives the word to. */
  private async takeTurn(ex: Exchange, turn: Turn): Promise<Turn[]> {
    const { db, ai, log, settings, accounts, timezone } = this.deps;
    const { message } = ex;
    const { unit, calledBy } = turn;
    const own = accounts.idOf(unit);
    if (!own || !message.channel.isSendable()) return [];
    // It may see that the message isn't for it: it doesn't show that it types.
    const stopTyping = turn.followUp ? () => undefined : accounts.typing(unit, message.channelId);
    const runId = randomUUID();
    const authorName = message.member?.displayName ?? message.author.globalName ?? message.author.username;
    const answered = Promise.withResolvers<boolean>();
    let sentId: string | null = null;
    try {
      const [known, texts] = await Promise.all([ex.directory(), ex.see?.()]);
      const names = new Map([...known.names, [this.deps.selfId, "ARCHIVE-9"], [own, `ARCHIVE-${String(unit)} (toi)`]]);
      const history: TranscriptMessage[] = await recentMessages(db, message.channelId, own, WINDOW);
      for (const f of history.find((m) => m.id === message.id)?.files ?? []) f.text = texts?.get(f.id) ?? f.text;
      for (const m of ex.said) if (!history.some((h) => h.id === m.id)) history.push({ ...m, isSelf: m.authorId === own });
      const transcript = formatTranscript(history, { targetId: turn.replyTo, maxContentLength: 1_500, timeZone: timezone, names, selfLabel: `ARCHIVE-${String(unit)} (toi)` });
      const send: SendState = { sentMessageIds: [], reacted: false, silenced: false };
      const word: Word = { to: this.colleagues(ex, unit), given: [] };
      const ctx = this.toolContext({ target: message, channel: message.channel, send, addressed: !calledBy, names, known, runId, unit, answered: answered.promise, word });
      const [freeOnly, mind] = await Promise.all([budgetSpent(db, "reply", settings.budgets().reply), mindOf({ db, timezone, accounts }, unit, { id: message.author.id, name: authorName, channelId: message.channelId })]);
      const outcome = await unitAnswer(
        ai,
        { unit, now: new Date(), timezone, channelName: "name" in message.channel ? message.channel.name : null, targetId: turn.replyTo, authorName, transcript, mind, colleagues: [...word.to], calledBy, followUp: turn.followUp },
        unitTools(unit, ctx, message),
        {
          freeOnly,
          // A model that failed midway leaves nothing to the next one: it would call someone twice, or send two files.
          onTry: () => {
            word.given = [];
            send.files = undefined;
          },
        },
      );
      await this.saveUsage(runId, outcome.usage, unitDetail(unit, calledBy ? "réponse à un collègue" : "réponse"));
      const heard = calledBy ? ex.said.find((m) => m.id === turn.replyTo) : undefined;
      const base = {
        ...this.about(message),
        ...(heard ? { messageId: heard.id, authorId: heard.authorId } : {}),
        runId,
        outcome: "unit" as const,
        addressed: true,
        content: heard?.content ?? message.content,
        reason: calledBy ? `ARCHIVE-${String(calledBy.unit)} lui donne la parole : ${calledBy.what}` : turn.followUp ? `suite de l'échange avec ARCHIVE-${String(unit)}` : `s'adresse à ARCHIVE-${String(unit)}`,
      };
      if (turn.followUp && (!outcome.ok || NOT_FOR_ME.test(outcome.result.text))) {
        ex.passed = true;
        return [];
      }
      if (!outcome.ok) {
        // A human waits for it, ARCHIVE-9 having left it the answer or not; under a colleague's message, nobody does.
        if (turn.replyTo === message.id) await accounts.react(unit, message.channelId, message.id, "💤");
        this.decide({ ...base, reason: `${base.reason} · aucun modèle disponible`, details: { unit, context: outcome.usage.map((u) => `${u.model} : ${(u.error ?? u.status).slice(0, 160)}`) } });
        return [];
      }
      const { steps, reasoning } = describeRun(outcome.result, { participants: [], authorId: message.author.id, skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly });
      const text = cleanOutgoing(outcome.result.text);
      const tail = [settings.value.showWebSources && ctx.webUses ? webSourcesLine(ctx.webUses, text) : null, modelTag(outcome.ref, outcome.isFallback, settings.value)].filter(Boolean).join("\n");
      sentId = await speak(accounts, unit, { channelId: message.channelId, text, tail: tail || undefined, replyTo: turn.replyTo, files: send.files });
      this.decide({ ...base, details: { unit, steps, reasoning, sent: sentId ? text : null } });
      log.info({ unit, channelId: message.channelId, model: outcome.ref.id, sent: sentId !== null, calledBy: calledBy?.unit ?? null }, "unit answered");
      if (!sentId) return [];
      const replyTo: string = sentId;
      this.talks.set(message.channelId, { unit, withId: message.author.id, at: Date.now() });
      ex.said.push({ id: sentId, authorId: own, authorName: `ARCHIVE-${String(unit)}`, authorIsBot: true, isSelf: false, content: text, replyToId: turn.replyTo, createdAt: new Date() });
      return this.wordsIn(word, text).map((w) => ({ unit: w.unit, replyTo, calledBy: { unit, what: w.what }, owed: false }));
    } finally {
      answered.resolve(sentId !== null);
      stopTyping();
    }
  }

  private toolContext(given: Pick<ToolContext, "target" | "channel" | "send" | "addressed" | "names" | "unit" | "answered" | "word"> & { known: Directory; runId: string }): ToolContext {
    const { db, ai, log, settings, selfId, guildId, agentsCategoryId, siteOwnerId, introspector, source, web, timezone, embedding, atWork, accounts, orders } = this.deps;
    const { known, runId, ...own } = given;
    return {
      ...own,
      db,
      ai,
      log,
      settings,
      selfId,
      guildId,
      agentsCategoryId,
      siteOwnerId,
      introspector,
      source,
      web,
      webUses: newWebUses(),
      timezone,
      directory: known.byId,
      findMembers: known.find,
      saveUsage: (usage, detail) => this.saveUsage(runId, usage, detail),
      embedding,
      atWork,
      accounts,
      orders,
    };
  }

  /** A human wrote: 1 may close that channel again. */
  humanSpoke(channelId: string): void {
    this.closed.delete(channelId);
  }

  /** Too many answers in a row between bots: 1 says so once, in AGENTS. */
  async closeDoor(message: Message): Promise<void> {
    const { channelId } = message;
    if (this.closed.has(channelId) || this.deps.settings.value.paused || !this.speaksHere(1, message)) return;
    this.closed.add(channelId);
    const bot = message.member?.displayName ?? message.author.username;
    const { text } = await this.line(1, {
      situation: `ARCHIVE-9 et ${bot}, un autre bot, se répondent en boucle. Tu fermes la porte entre eux jusqu'à ce qu'un humain écrive ici. ${bot} n'a rien fait de mal, c'est la règle de la maison.`,
      facts: [`le bot : ${bot}`, "la porte rouvre au prochain message d'un humain"],
      fallback: doorLine(bot),
      runId: randomUUID(),
      what: "porte fermée",
    });
    // A human wrote while it was finding its words: the door is open again.
    if (this.closed.has(channelId)) await speak(this.deps.accounts, 1, { channelId, text });
  }

  /** 3's report of the evening, where people talk in AGENTS: its usual round, on nobody's order. */
  async tidied(report: TidyReport): Promise<void> {
    if (report.dossiers === 0) return;
    const { dossiers, done, planned } = report;
    await this.announce(3, {
      situation:
        "Tu viens de finir ton tour habituel du soir, celui que tu fais tous les soirs sur tous les dossiers qui ont changé, plus quelques anciens. Personne ne te l'a demandé, ce n'est la réponse à aucun ordre : dis-le clairement, pour que personne ne croie que c'était sa demande.",
      facts: ["tour habituel du soir, fait sans ordre de personne", `dossiers relus : ${String(dossiers)}`, done ? `changements faits, tous dossiers confondus : ${String(done)}` : "aucun changement à faire", ...(planned ? [`propositions qui attendent un admin : ${String(planned)}`] : [])],
      fallback: tidyLine(report),
      what: "tour du soir",
    });
  }

  /** 8 tells a new version, once its notes are written. */
  async released(release: { label: string; items: string[] }): Promise<void> {
    if (release.items.length === 0) return;
    await this.announce(8, {
      situation: "Une nouvelle version d'ARCHIVE-9 vient de démarrer, tu l'as vue passer dans le moteur. Annonce-la, avec ce qu'elle change de plus parlant pour les gens du serveur.",
      facts: [`version : ${release.label}`, ...release.items],
      fallback: releaseLine(release.label, release.items),
      what: "nouvelle version",
    });
  }

  /** 8 tells that the Token Pass gave out. Every model of the pass notices it, a restart too: one message until it comes back. */
  passGone(news: PassNews): Promise<void> {
    const told = this.passNews.then(() => this.tellPass(news));
    this.passNews = told.catch(() => undefined);
    return told;
  }

  private async tellPass(news: PassNews): Promise<void> {
    const { db, timezone } = this.deps;
    const told = await readBotStateKey<{ reason: PassPause; until: string }>(db, PASS_KEY);
    if (told?.reason === news.reason && new Date(told.until) > new Date()) return;
    await writeBotState(db, PASS_KEY, { reason: news.reason, until: news.until.toISOString() });
    const month = news.reason === "pass_month";
    const until = month
      ? `jusqu'au ${news.until.toLocaleDateString("fr-FR", { timeZone: timezone, day: "numeric", month: "long" })}`
      : `jusqu'à ${news.until.toLocaleTimeString("fr-FR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" })}`;
    const fallback = passLine(month, news.next, until);
    await this.announce(8, {
      situation: "Le Token Pass, le forfait qui fait tourner les modèles principaux, vient de se vider : un autre modèle prend le relais. ARCHIVE-9 répond toujours, peut-être un peu autrement. Explique-le simplement.",
      facts: [fallback],
      fallback,
      what: "Token Pass vidé",
    });
  }

  /** What a planned task has to say, on the task's own run. Not ok: why it stays quiet. */
  async compose(task: UnitTask, channelId: string): Promise<{ ok: boolean; text: string; tail?: string }> {
    return during(this.deps.atWork, { unit: task.unit, kind: "reply", channelId, guildId: this.deps.guildId }, () => {
      if (task.kind === "web_search") return this.composeSearch(task, channelId);
      return task.kind === "health_check" ? this.composeHealth(task) : this.composeTalk(task);
    });
  }

  private async composeTalk(task: UnitTask): Promise<{ ok: boolean; text: string }> {
    const about = task.target.about ?? "";
    if (!about) return { ok: false, text: "Rien à dire : le plan ne donne pas de sujet." };
    const line = await this.line(task.unit, {
      situation: "À la dernière réunion, il a été prévu que tu parles de ça dans le salon, maintenant. Lance le sujet à ta façon, pour qu'on ait envie de te répondre.",
      facts: [`le sujet : ${about}`, ...(task.why ? [`pourquoi : ${task.why}`] : [])],
      fallback: about,
      runId: task.id,
      what: "message prévu",
    });
    // The subject alone isn't a message.
    return line.written ? { ok: true, text: line.text } : { ok: false, text: "Aucun modèle n'a trouvé quoi dire." };
  }

  private async composeHealth(task: UnitTask): Promise<{ ok: boolean; text: string }> {
    const report = await healthReport(this.deps.db, new Date(Date.now() - DAY_MS));
    const sum = (key: "calls" | "errors" | "fallbacks") => report.byTask.reduce((n, t) => n + t[key], 0);
    const resting = this.deps.ai.cooling();
    const fallback = healthLine({ calls: sum("calls"), failed: sum("errors"), resting: resting.length, pending: report.pendingMessages });
    const { text } = await this.line(8, {
      situation: "Tu viens de faire le contrôle des machines prévu au plan. Dis dans le salon comment elles vont, simplement, pour des gens qui n'y connaissent rien.",
      facts: [
        fallback,
        `appels passés par un modèle de secours : ${String(sum("fallbacks"))}`,
        ...resting.map((c) => `au repos : ${c.id}`),
        ...report.errors.map((e) => `erreur vue ${String(e.count)} fois sur ${e.model} (${e.recovered ? "un secours a répondu" : "sans secours"}) : ${e.error.slice(0, 160)}`),
        ...(task.why ? [`pourquoi ce contrôle : ${task.why}`] : []),
      ],
      fallback,
      runId: task.id,
      what: "contrôle des machines",
    });
    return { ok: true, text };
  }

  /** 5 goes out with its own tools; nothing is posted unless it really looked. */
  private async composeSearch(task: UnitTask, channelId: string): Promise<{ ok: boolean; text: string; tail?: string }> {
    const { db, ai, discord, guildId, settings, accounts, timezone, selfId } = this.deps;
    const about = task.target.about ?? "";
    const channel = discord.channels.cache.get(channelId);
    if (!about || !channel?.isSendable()) return { ok: false, text: "Rien à chercher : le plan ne donne pas de sujet." };
    const known = await loadDirectory(db, selfId, this.team());
    const own = accounts.idOf(task.unit);
    // Nobody wrote: its tools see ARCHIVE-9 as the author, whose names a search may never hold are the members'.
    const target = { id: task.id, author: discord.user, member: null, reference: null, content: about, channel, channelId, guildId, client: discord } as unknown as Message;
    const ctx = this.toolContext({ target, channel, send: { sentMessageIds: [], reacted: false, silenced: false }, addressed: false, names: known.names, known, runId: task.id, unit: task.unit });
    const [history, mind, freeOnly] = await Promise.all([recentMessages(db, channelId, own ?? "", WINDOW), mindOf({ db, timezone, accounts }, task.unit, null), budgetSpent(db, "reply", settings.budgets().reply)]);
    const outcome = await unitAnswer(
      ai,
      {
        unit: task.unit,
        now: new Date(),
        timezone,
        channelName: "name" in channel ? channel.name : null,
        targetId: history.at(-1)?.id ?? task.id,
        authorName: "ARCHIVE-9",
        transcript: formatTranscript(history, { maxContentLength: 400, timeZone: timezone, names: known.names }),
        mind,
        colleagues: [],
        calledBy: { unit: 9, what: `C'est l'heure de la recherche prévue à la réunion : ${about}. Cherche avec searchWeb, puis raconte ici ce que tu as trouvé, avec le nom du site. Personne ne vient de te parler.` },
      },
      unitTools(task.unit, ctx, target),
      { freeOnly },
    );
    await this.saveUsage(task.id, outcome.usage, unitDetail(task.unit, "recherche prévue"));
    if (!outcome.ok) return { ok: false, text: "Aucun modèle disponible pour chercher." };
    if (!ctx.webUses || ctx.webUses.results.length + ctx.webUses.pages.length === 0) return { ok: false, text: "Rien trouvé sur le web, ou le web n'était pas disponible." };
    const text = cleanOutgoing(outcome.result.text);
    return { ok: true, text, tail: settings.value.showWebSources ? (webSourcesLine(ctx.webUses, text) ?? undefined) : undefined };
  }

  /** Something a unit says of itself, where people talk in AGENTS. */
  private async announce(unit: UnitId, say: Omit<Situation, "runId">): Promise<void> {
    const { settings, accounts } = this.deps;
    if (settings.value.paused || !accounts.has(unit)) return;
    const channelId = await agentsChannel(this.deps);
    if (!channelId) return;
    const { text } = await this.line(unit, { ...say, runId: randomUUID() });
    await speak(accounts, unit, { channelId, text });
  }

  private line(unit: UnitId, say: Situation): Promise<{ text: string; written: boolean }> {
    return unitLine(this.deps, unit, say);
  }

  /** Whether this unit speaks for itself here: AGENTS only, with its account connected. */
  speaksHere(unit: UnitId, message: Message): boolean {
    return this.freeSpeech(message) && this.deps.accounts.has(unit);
  }

  private listened(message: Message): boolean {
    return this.deps.settings.isListened(message.channelId, "parentId" in message.channel ? message.channel.parentId : null);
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
