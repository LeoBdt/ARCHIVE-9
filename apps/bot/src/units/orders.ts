import { unitSays, type AiRuntime } from "@archive-9/ai";
import { cleanOutgoing, ofWhom, onBehalf, orderLine, splitWithTail, startLine, tallyTidy, taskWords, tidyWork, tookWords, unitDetail, type UnitId, type UnitTaskKind, type UnitTaskTarget } from "@archive-9/core";
import {
  addUnitTask,
  aiCostSince,
  budgetSpent,
  dossierFacts,
  endUnitTask,
  factCounts,
  isSiteAdmin,
  liveliestChannel,
  lookalikePairs,
  memberNames,
  notify,
  openUnitTasks,
  optedOutIds,
  pendingInChannel,
  readBotStateKey,
  recordAiUsage,
  recordEvent,
  resumeUnitTasks,
  staleSummaries,
  takeDueTask,
  withAdvisoryLock,
  type Database,
  type SqlClient,
  type UnitTask,
  type UnitTaskInput,
} from "@archive-9/db";
import { ChannelType, type Client, type Message } from "discord.js";
import { during } from "../at-work.ts";
import { outgoing } from "../discord/send-tools.ts";
import { refreshSummaries, runAnalysis, type LearningDeps } from "../learning/analyse.ts";
import { ANALYSIS_LOCK, type JobsState } from "../learning/jobs.ts";
import { tidyDossier } from "../learning/tidy.ts";
import type { Logger } from "../logger.ts";
import type { SettingsStore } from "../settings.ts";
import { isAdmin } from "../tools/context.ts";
import type { UnitAccounts, UnitMessage } from "./accounts.ts";
import { mindOf } from "./minds.ts";

const DAY_MS = 24 * 60 * 60_000;
/** The evening's pass or a catch-up holds the analysis: it tries again, for as long as a pass can take. */
const LOCK_WAIT_MS = 15_000;
const LOCK_TRIES = 40;
/** setTimeout fires at once past this. */
const LONGEST_TIMER_MS = 2_147_483_647;

export type Order = { unit: 2; channelId: string } | { unit: 3 | 4; memberId: string };

const KIND = { 2: "read_channel", 3: "tidy_dossier", 4: "rewrite_report" } as const;
/** These only end in a message: said the day after, they have lost their point. */
const ONLY_WORDS: readonly UnitTaskKind[] = ["talk", "web_search", "health_check"];

/** Who took the order, and when its own answer is out (true if it did say something). */
export interface OrderTaker {
  by: UnitId;
  answered?: Promise<boolean>;
}

export type Given =
  | {
      ok: true;
      state: "starts" | "waits";
      /** What it waits for. */
      behind: string | null;
      taskId: string;
      /** What it is about, to say in the answer. */
      facts: string[];
      /** The unit says itself that it starts; otherwise the answer to the order does. */
      announces: boolean;
    }
  | { ok: false; reason: string };

export interface OrdersDeps {
  learning: LearningDeps;
  client: SqlClient;
  settings: SettingsStore;
  accounts: UnitAccounts;
  discord: Client;
  guildId: string;
  agentsCategoryId: string | null;
  siteOwnerId: string | null;
  /** What a task that is only words has to say (a search, a check, a message); the desk writes it. */
  compose: (task: UnitTask, channelId: string) => Promise<{ ok: boolean; text: string; tail?: string }>;
  /** Before trying again what is held up; 15 s unless a test wants it sooner. */
  retryMs?: number;
}

interface VoiceDeps {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  timezone: string;
  settings: SettingsStore;
  accounts: UnitAccounts;
}

export interface Situation {
  situation: string;
  /** Every number it may write is in there. */
  facts: string[];
  /** Said instead when no model does it properly. */
  fallback: string;
  person?: { id: string; name: string } | null;
  runId: string;
  /** What this line is, for the call's detail. */
  what: string;
}

/** One line in the unit's own words, or the code's when that fails: it never throws. */
export async function unitLine(deps: VoiceDeps, unit: UnitId, say: Situation): Promise<{ text: string; written: boolean }> {
  const { db, ai, log, timezone, settings, accounts } = deps;
  try {
    const [mind, freeOnly] = await Promise.all([mindOf({ db, timezone, accounts }, unit, say.person ?? null), budgetSpent(db, "reply", settings.budgets().reply)]);
    const said = await unitSays(ai, { unit, now: new Date(), timezone, mind, situation: say.situation, facts: say.facts, fallback: say.fallback }, { freeOnly });
    await recordAiUsage(db, said.usage.map((u) => ({ ...u, runId: say.runId, detail: unitDetail(unit, say.what) }))).catch((err: unknown) => {
      log.warn({ err }, "could not record unit usage");
    });
    const text = cleanOutgoing(said.text);
    return text ? { text, written: said.written } : { text: say.fallback, written: false };
  } catch (err) {
    log.warn({ err, unit }, "unit line not written");
    return { text: say.fallback, written: false };
  }
}

/** Writes through the unit's account, in as many messages as it takes. The first one's ID, or null when none left. */
export async function speak(accounts: Pick<UnitAccounts, "say">, unit: UnitId, message: { channelId: string; text: string; tail?: string; replyTo?: string; files?: UnitMessage["files"] }): Promise<string | null> {
  let first: string | null = null;
  for (const [i, content] of splitWithTail(message.text, message.tail).entries()) {
    const id = await accounts.say(unit, { channelId: message.channelId, content, ...(i === 0 ? { replyTo: message.replyTo, files: message.files } : {}) });
    if (!id) break;
    first ??= id;
  }
  return first;
}

/** The listened AGENTS channel where a human wrote last. */
export async function agentsChannel(deps: { db: Database; discord: Client; settings: SettingsStore; guildId: string; agentsCategoryId: string | null }): Promise<string | null> {
  const { db, discord, settings, guildId, agentsCategoryId } = deps;
  if (!agentsCategoryId) return null;
  const channels = [...(discord.guilds.cache.get(guildId)?.channels.cache.values() ?? [])].filter((c) => c.parentId === agentsCategoryId && c.isTextBased() && settings.isListened(c.id, c.parentId));
  return (await liveliestChannel(db, channels.map((c) => c.id))) ?? channels[0]?.id ?? null;
}

/** What a task finds before it starts: its size, or why there is nothing to do. */
type Look = { ok: true; on: string; amount: number; facts: string[] } | { ok: false; reason: string; /** Someone did it already. */ done: boolean; at?: Date | null };

/** How a task ended: what the site keeps, and what the unit says of it. */
interface Outcome {
  status: "done" | "failed" | "cancelled";
  result: string;
  situation: string;
  facts: string[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n > 1 ? many : one}`;

/**
 * What members ask of the Greffier, the Concierge and the Portraitiste, and what the evening's
 * meeting planned for everyone: one queue, in the database, so a restart loses nothing. One task at
 * a time, members first. Rights are checked here, never by the model.
 */
export class Orders {
  private readonly deps: OrdersDeps;
  private started = false;
  private stopped = false;
  private pumping = false;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Orders are taken one at a time: two for the same dossier can't both pass the checks. */
  private taking: Promise<unknown> = Promise.resolve();
  /** The answer each order was taken in, and whether it stands for the unit's « I'm starting ». */
  private readonly answers = new Map<string, { answered: Promise<boolean>; announces: boolean }>();
  /** What each message's orders got, until its answer is out. */
  private readonly given = new Map<string, Promise<Given>>();
  /** Tasks a restart cut short, with when they first started: their start was told already. */
  private readonly resumed = new Map<string, Date>();

  constructor(deps: OrdersDeps) {
    this.deps = deps;
  }

  /** Takes up what a restart cut short, then what is due. */
  async start(): Promise<void> {
    const { learning } = this.deps;
    if (this.started || this.stopped) return;
    try {
      for (const t of await openUnitTasks(learning.db)) if (t.status === "running") this.resumed.set(t.id, t.startedAt ?? t.createdAt);
      await resumeUnitTasks(learning.db);
    } catch (err) {
      learning.log.error({ err }, "unit tasks not taken up again");
      this.timer = setTimeout(() => void this.start(), this.retryMs());
      return;
    }
    this.started = true;
    this.kick();
  }

  /** The task running now stays marked as running: the next start takes it up again. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  /** Something changed (a new task, the end of the evening round or of the pause): runs what can. */
  kick(): void {
    if (!this.started || this.stopped) return;
    if (this.pumping) {
      this.again = true;
      return;
    }
    this.pumping = true;
    void this.pump().finally(() => {
      this.pumping = false;
      if (this.again) this.kick();
    });
  }

  /** Stopped since: read afresh after each wait. */
  private over(): boolean {
    return this.stopped;
  }

  private retryMs(): number {
    return this.deps.retryMs ?? LOCK_WAIT_MS;
  }

  private async pump(): Promise<void> {
    const { db, log } = this.deps.learning;
    this.again = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    let wait: number | null = null;
    try {
      let held = await this.heldBy();
      while (!held && !this.stopped) {
        const task = await takeDueTask(db, new Date());
        if (!task) break;
        await this.run(task);
        held = await this.heldBy();
      }
      if (held) wait = this.retryMs();
      else {
        const next = (await openUnitTasks(db)).filter((t) => t.status === "waiting").map((t) => t.dueAt.getTime());
        // Due since a moment ago: a second later, not in a loop.
        if (next.length) wait = Math.max(1_000, Math.min(...next) - Date.now());
      }
    } catch (err) {
      if (this.stopped) return;
      log.error({ err }, "unit tasks stopped");
      // The database gave out, maybe in the middle of a task: taken up again as after a restart.
      this.started = false;
      this.timer = setTimeout(() => void this.start(), this.retryMs());
      return;
    }
    if (wait === null || this.stopped) return;
    this.timer = setTimeout(() => {
      this.kick();
    }, Math.min(wait, LONGEST_TIMER_MS));
  }

  /** The evening round goes over the same dossiers and reports; the pause stops everything said. */
  private async heldBy(): Promise<"round" | "pause" | null> {
    if (this.deps.settings.value.paused) return "pause";
    const { db } = this.deps.learning;
    const [jobs, evening] = await Promise.all([readBotStateKey<JobsState>(db, "jobs"), readBotStateKey<{ endedAt: string | null }>(db, "evening_tidy")]);
    return jobs?.step === "rangement" && !evening?.endedAt ? "round" : null;
  }

  /** The server's admins and the site's. */
  async isAdmin(message: Message): Promise<boolean> {
    if (message.author.bot) return false;
    if (await isSiteAdmin(this.deps.learning.db, message.author.id, this.deps.siteOwnerId)) return true;
    const guild = message.client.guilds.cache.get(this.deps.guildId);
    const member = await guild?.members.fetch(message.author.id).catch(() => null);
    return member ? isAdmin(member) : false;
  }

  /** Checks an order and puts it in the queue: it starts now, or waits behind something it names. */
  give(order: Order, message: Message, taker: OrderTaker = { by: 9 }): Promise<Given> {
    // The same message asks again: a model failed after giving the order, and the next one took over the answer.
    const key = [message.id, order.unit, order.unit === 2 ? order.channelId : order.memberId].join(":");
    const before = this.given.get(key);
    if (before) return before;
    const taken = this.taking.then(() => this.take(order, message, taker));
    this.taking = taken.catch(() => undefined);
    this.given.set(key, taken);
    void Promise.allSettled([taken, taker.answered]).then(() => this.given.delete(key));
    return taken;
  }

  private async take(order: Order, message: Message, taker: OrderTaker): Promise<Given> {
    const { learning, accounts } = this.deps;
    const { db, log } = learning;
    if (message.author.bot) return { ok: false, reason: "un ordre vient d'un humain, pas d'un bot" };
    // Everyone for their own dossier, admins for the rest.
    const own = order.unit !== 2 && order.memberId === message.author.id;
    if (!own && !(await this.isAdmin(message))) return { ok: false, reason: order.unit === 2 ? "faire lire un salon est réservé aux admins" : "chacun peut le demander pour son propre dossier ; pour celui d'un autre ou du serveur, il faut être admin" };
    const kind = KIND[order.unit];
    const target: UnitTaskTarget = order.unit === 2 ? { channelId: order.channelId } : { memberId: order.memberId };
    const open = await openUnitTasks(db);
    const twin = open.find((t) => sameTask(t, { kind, target }));
    if (twin) return { ok: false, reason: `${await this.words({ ...twin, private: false, channelId: null }, message.channelId)} : ${this.when(twin)}` };
    if ((await this.budgetLeft()) <= 0) return { ok: false, reason: "le plafond d'analyse du jour est atteint : à redemander plus tard" };
    const look = await this.look(kind, target);
    if (!look.ok) return { ok: false, reason: look.reason };

    const now = new Date();
    const held = await this.heldBy();
    const ahead = open.filter((t) => t.status === "running" || (t.origin === "order" && t.dueAt <= now));
    const others = ahead.length - 1;
    const behind =
      held === "round"
        ? "le tour du soir, qui passe dans tous les dossiers qui ont changé"
        : ahead[0]
          ? `${await this.words(ahead[0], message.channelId)}${others > 0 ? `, puis ${plural(others, "autre demande", "autres demandes")}` : ""}`
          : null;
    const state = behind ? "waits" : "starts";
    const inGuild = message.guildId !== null;
    // ARCHIVE-9 speaks for it here: its own answer says that it starts.
    const announces = state === "waits" || (taker.by !== order.unit && inGuild && accounts.has(order.unit));
    const task = await addUnitTask(db, { unit: order.unit, kind, target, origin: "order", askedBy: message.author.id, channelId: message.channelId, messageId: message.id, private: !inGuild, dueAt: now });
    this.answers.set(task.id, { answered: (taker.answered ?? Promise.resolve(true)).catch(() => false), announces });
    await recordEvent(db, {
      kind: "unit_order",
      memberId: message.author.id,
      summary: order.unit === 2 ? "Ordre : lire un salon tout de suite" : order.unit === 3 ? "Ordre : ranger un dossier" : "Ordre : réécrire un rapport",
      data: { unit: order.unit, taskId: task.id, ...(order.unit === 2 ? { channelId: order.channelId } : { targetId: order.memberId }) },
      private: !inGuild,
    }).catch((err: unknown) => {
      log.warn({ err, taskId: task.id }, "order not in the journal");
    });
    if (inGuild) void accounts.react(order.unit, message.channelId, message.id, "🫡");
    this.kick();
    return { ok: true, state, behind, taskId: task.id, facts: look.facts, announces };
  }

  /** Adds a planned task; null when the same one is already waiting. */
  async plan(input: UnitTaskInput): Promise<UnitTask | null> {
    const planned = this.taking.then(async () => {
      const { db } = this.deps.learning;
      if ((await openUnitTasks(db)).some((t) => sameTask(t, input))) return null;
      return addUnitTask(db, input);
    });
    this.taking = planned.catch(() => undefined);
    const task = await planned;
    this.kick();
    return task;
  }

  /** Asked in a DM or a channel not everyone sees. */
  private discreet(task: Pick<UnitTask, "private" | "channelId">): boolean {
    return task.private || (task.channelId !== null && !this.isPublic(task.channelId));
  }

  /** A task as a noun, for whoever reads it in this channel: a private order or channel isn't named elsewhere. */
  async words(task: Pick<UnitTask, "kind" | "target" | "private" | "channelId">, here: string | null): Promise<string> {
    if (task.private) return "une demande passée en message privé";
    if (task.channelId !== here && this.discreet(task)) return "une demande passée dans un salon privé";
    const { channelId, memberId, about } = task.target;
    const open = channelId !== undefined && (channelId === here || this.isPublic(channelId));
    return taskWords(task.kind, { whose: memberId ? await this.whose(memberId) : undefined, channel: open ? this.deps.learning.channelName(channelId) : null, about });
  }

  private isPublic(channelId: string): boolean {
    const channel = this.deps.discord.channels.cache.get(channelId);
    if (channel?.type === ChannelType.PrivateThread) return false;
    const id = channel?.type === ChannelType.PublicThread ? channel.parentId : channelId;
    return this.deps.settings.value.channelDirectory.some((c) => c.id === id && c.isPublic);
  }

  /** A private channel isn't named: the result is also on the site, and the plan's in AGENTS. */
  private channelWords(channelId: string, asked: boolean): string {
    if (this.isPublic(channelId)) return `#${this.deps.learning.channelName(channelId) ?? "salon"}`;
    return asked ? "ce salon" : "un salon privé";
  }

  /** « déjà en cours », « déjà prévu… ». */
  private when(task: UnitTask): string {
    if (task.status === "running") return "c'est déjà en cours";
    if (task.dueAt <= new Date()) return "c'est déjà demandé, ça attend son tour";
    return `c'est déjà prévu, le ${task.dueAt.toLocaleString("fr-FR", { timeZone: this.deps.learning.timezone, dateStyle: "short", timeStyle: "short" })}`;
  }

  private async whose(memberId: string): Promise<string> {
    if (memberId === this.deps.guildId) return ofWhom(null);
    const name = (await memberNames(this.deps.learning.db, [memberId])).get(memberId);
    return name ? ofWhom(name) : "d'un membre";
  }

  private async budgetLeft(): Promise<number> {
    return this.deps.settings.budgets().analysis - (await aiCostSince(this.deps.learning.db, ["analysis"], new Date(Date.now() - DAY_MS)));
  }

  /** What there is to do, read again when the task's turn comes. */
  private async look(kind: UnitTaskKind, target: UnitTaskTarget, asked = true): Promise<Look> {
    const { db, timezone } = this.deps.learning;
    if (kind === "read_channel") {
      const channelId = target.channelId ?? "";
      const channel = this.deps.discord.channels.cache.get(channelId);
      if (!channel) return { ok: false, done: false, reason: "ce salon n'existe plus" };
      const on = this.channelWords(channelId, asked);
      if (!this.deps.settings.isListened(channelId, "parentId" in channel ? channel.parentId : null)) return { ok: false, done: false, reason: `${on} n'est pas un salon écouté` };
      const amount = await pendingInChannel(db, channelId);
      if (amount === 0) return { ok: false, done: true, reason: `rien de nouveau dans ${on} : tout est déjà lu` };
      return { ok: true, on, amount, facts: [`${plural(amount, "message")} pas encore ${amount > 1 ? "lus" : "lu"} dans ${on}`] };
    }
    const memberId = target.memberId ?? "";
    const on = await this.whose(memberId);
    const dossier = (await factCounts(db, [memberId])).get(memberId);
    if (kind === "tidy_dossier") {
      if (!dossier || dossier.facts < 2) return { ok: false, done: false, reason: `le dossier ${on} est trop mince pour être rangé` };
      if (!dossier.changed && dossier.tidiedAt) return { ok: false, done: true, at: dossier.tidiedAt, reason: `rien de nouveau dans le dossier ${on} depuis son dernier rangement` };
      const [facts, pairs] = await Promise.all([dossierFacts(db, memberId), lookalikePairs(db, memberId)]);
      const { tidiedAt } = dossier;
      const fresh = tidiedAt ? facts.filter((f) => f.createdAt > tidiedAt).length : 0;
      return {
        ok: true,
        on,
        amount: dossier.facts,
        facts: [
          `${plural(dossier.facts, "fragment")} dans le dossier ${on}`,
          tidiedAt ? `dernier rangement le ${tidiedAt.toLocaleDateString("fr-FR", { timeZone: timezone, dateStyle: "short" })}, ${plural(fresh, "fragment nouveau ou changé", "fragments nouveaux ou changés")} depuis` : "jamais rangé jusqu'ici",
          ...(pairs.length ? [`${plural(pairs.length, "paire")} de fragments qui se ressemblent`] : []),
        ],
      };
    }
    if (!dossier?.facts) return { ok: false, done: false, reason: `le dossier ${on} est vide` };
    if (!(await staleSummaries(db)).includes(memberId)) return { ok: false, done: true, reason: `le rapport ${on} est déjà à jour` };
    return { ok: true, on, amount: dossier.facts, facts: [`${plural(dossier.facts, "fragment")} dans le dossier ${on}`] };
  }

  /** One task, from its start said to its end said. A failure is a result like another. */
  private async run(task: UnitTask): Promise<void> {
    const { log } = this.deps.learning;
    try {
      if (ONLY_WORDS.includes(task.kind)) await this.sayTask(task);
      else await this.workTask(task);
    } catch (err) {
      // The database closing under it isn't a failure of the task.
      if (this.stopped) return;
      log.error({ err, unit: task.unit, taskId: task.id }, "unit task failed");
      const result = "Ça a planté en route, le détail est dans le Journal.";
      await endUnitTask(this.deps.learning.db, task.id, "failed", result);
      await this.tell(task, result);
    } finally {
      this.answers.delete(task.id);
      this.resumed.delete(task.id);
    }
  }

  /** Reading, tidying or rewriting. */
  private async workTask(task: UnitTask): Promise<void> {
    const { db } = this.deps.learning;
    const unit = task.unit as 2 | 3 | 4;
    const answer = this.answers.get(task.id);
    // What it says comes after the answer the order was taken in.
    const answered = answer ? await answer.answered : false;
    if (this.stopped) return;
    if (await this.forgotten(task)) {
      await endUnitTask(db, task.id, "cancelled", "La personne a demandé à être oubliée.");
      return;
    }
    const first = this.resumed.get(task.id);
    const look = await this.look(task.kind, task.target, task.origin === "order");
    let outcome: Outcome;
    if (look.ok) {
      const told = first !== undefined || (answer !== undefined && !answer.announces && answered);
      if (task.origin === "order" && !told) await this.announce(task, unit, look);
      outcome = await this.work(task, look.on, first ?? new Date());
    } else outcome = await this.already(task, look, first);
    if (this.over() && outcome.status === "failed") return;
    // A planned task someone did in the meantime, or with nothing left to do: nobody waits to hear of it.
    if ((task.origin === "meeting" && !look.ok) || (await this.forgotten(task))) {
      await endUnitTask(db, task.id, outcome.status, outcome.result);
      return;
    }
    const line = await unitLine(this.voice(), unit, {
      situation: outcome.situation,
      facts: outcome.facts,
      fallback: outcome.status === "done" ? orderLine(outcome.result) : outcome.result,
      person: await this.asker(task),
      runId: task.id,
      what: "fin d'une tâche",
    });
    // Only now: a restart while it was finding its words takes the task up again, and its end is still told.
    if (this.over()) return;
    await endUnitTask(db, task.id, outcome.status, outcome.result);
    await this.tell(task, line.text);
  }

  private async announce(task: UnitTask, unit: 2 | 3 | 4, look: Look & { ok: true }): Promise<void> {
    const person = await this.asker(task);
    const what = await this.words({ ...task, private: false }, task.channelId);
    const line = await unitLine(this.voice(), unit, {
      situation: `${person?.name ?? "Quelqu'un"} t'a donné un ordre : ${what}. Tu commences à l'instant, rien n'est encore fait. Dis-le lui : sur quoi tu travailles, sa taille, et ce que tu vas regarder.`,
      facts: look.facts,
      fallback: startLine(unit, look.on, look.amount),
      person,
      runId: task.id,
      what: "début d'une tâche",
    });
    await this.tell(task, line.text);
  }

  /** Nothing left to do when its turn came: a restart cut it after the work, someone did it meanwhile, or it can't be done. */
  private async already(task: UnitTask, look: Look & { ok: false }, first: Date | undefined): Promise<Outcome> {
    const { timezone } = this.deps.learning;
    if (first && look.done && (!look.at || look.at >= first)) return this.finished(task, await this.nameOf(task), first, null);
    if (task.kind === "tidy_dossier" && look.done && look.at && look.at > task.createdAt) {
      const on = await this.nameOf(task);
      const work = await this.tidied(task, task.createdAt);
      const at = look.at.toLocaleTimeString("fr-FR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
      const result = `Le dossier ${on} a été rangé à ${at}, pendant que la demande attendait : ${work.length ? work.join(", ") : "tout était déjà en ordre"}. Il n'y a plus rien à y faire.`;
      return { status: "done", result, situation: "On t'avait demandé de ranger ce dossier. Pendant que la demande attendait son tour, il a été rangé avec les autres : tu n'as rien refait. Dis-le clairement.", facts: [result] };
    }
    if (look.done) {
      const result = `Déjà fait pendant que la demande attendait : ${look.reason}.`;
      return { status: "done", result, situation: "Ce qu'on t'avait demandé a été fait entre-temps, sans toi, pendant que la demande attendait. Dis-le simplement.", facts: [result] };
    }
    const result = `Je n'ai pas pu : ${look.reason}.`;
    return { status: "failed", result, situation: "Tu n'as pas pu faire ce qu'on t'avait demandé. Dis pourquoi, sans dramatiser.", facts: [result] };
  }

  private nameOf(task: UnitTask): Promise<string> {
    return task.target.memberId ? this.whose(task.target.memberId) : Promise.resolve(this.channelWords(task.target.channelId ?? "", task.origin === "order"));
  }

  private async work(task: UnitTask, on: string, since: Date): Promise<Outcome> {
    const { learning } = this.deps;
    const began = Date.now();
    const failed = (result: string): Outcome => ({ status: "failed", result, situation: "Tu n'as pas réussi ce qu'on t'avait demandé. Dis-le franchement, avec la raison.", facts: [result] });
    const budgetUsd = await this.budgetLeft();
    if (budgetUsd <= 0) return failed("Le plafond d'analyse du jour est atteint : je n'ai pas commencé, c'est à redemander plus tard.");
    if (task.kind === "read_channel") {
      const report = await this.read(task);
      if (!report) return failed("Une autre lecture prend toute la place : les messages restent en attente, je les lirai au prochain passage.");
      if (report.failed) return failed("Le modèle a calé en pleine lecture : les messages restent en attente, je les reprendrai au prochain passage.");
      const took = tookWords(Date.now() - began);
      const result =
        report.messages === 0
          ? `Dans ${on}, ça parle encore : je lirai quand la conversation se sera posée.`
          : `${plural(report.messages, "message lu", "messages lus")} dans ${on} en ${took}, ${report.facts ? plural(report.facts, "fragment noté", "fragments notés") : "rien à noter"}. Je n'ai lu que là.`;
      return { status: "done", result, situation: `On t'avait demandé de lire ${on} tout de suite, et ce salon seulement. Tu as fini : dis ce que tu as vraiment fait.`, facts: [result] };
    }
    const memberId = task.target.memberId ?? "";
    if (task.kind === "tidy_dossier") {
      const { read } = await during(learning.atWork, { unit: 3, kind: "tidy", ...(this.discreet(task) ? {} : { memberId }), index: 1, of: 1 }, () => tidyDossier(learning, memberId, "nightly", task.id));
      await notify(learning.db, { type: "learned" });
      // With no answer at all, « tout était en ordre » would be a lie.
      if (!read && (await this.tidied(task, since)).length === 0) return failed(`Aucun modèle ne m'a répondu : le dossier ${on} n'a pas bougé.`);
      return this.finished(task, on, since, Date.now() - began);
    }
    const written = await refreshSummaries(learning, [memberId], { costUsd: 0 }, { budgetUsd, runId: task.id, discreet: this.discreet(task) });
    return written ? this.finished(task, on, since, Date.now() - began) : failed(`Le rapport ${on} n'a pas pu être réécrit : aucun modèle n'a rendu un texte correct.`);
  }

  /** What really changed, read back from the database. `ms` is null when a restart lost count. */
  private async finished(task: UnitTask, on: string, since: Date, ms: number | null): Promise<Outcome> {
    const took = ms === null ? "" : ` en ${tookWords(ms)}`;
    if (task.kind === "tidy_dossier") {
      const work = await this.tidied(task, since);
      const only = "Je n'ai touché qu'à ce dossier, pas aux autres.";
      return {
        status: "done",
        result: work.length ? `Dossier ${on} rangé${took} : ${work.join(", ")}. ${only}` : `Dossier ${on} relu${took} : tout était déjà en ordre. ${only}`,
        situation: `On t'avait demandé de ranger UN dossier, celui ${on}. Tu viens de finir. Dis ce que tu as vraiment fait, chiffres compris, le temps que ça a pris, et que tu n'as touché qu'à ce dossier.`,
        facts: [`dossier ${on}`, ...(work.length ? work : ["tout était déjà en ordre, rien n'a changé"]), ...(ms === null ? [] : [`durée : ${tookWords(ms)}`]), "aucun autre dossier touché"],
      };
    }
    const result = task.kind === "rewrite_report" ? `Le rapport ${on} est réécrit${took}, et sa carte avec. Seulement celui-là.` : `J'ai lu ce qui attendait dans ${on}.`;
    return { status: "done", result, situation: "Tu viens de finir ce qu'on t'avait demandé. Dis-le, et que tu n'as touché qu'à ça.", facts: [result] };
  }

  /** The tidy's operations in this dossier since then. */
  private async tidied(task: UnitTask, since: Date): Promise<string[]> {
    const rows = await this.deps.learning.db.query.factOperations.findMany({
      where: (t, { and, eq, gte, inArray }) => and(eq(t.memberId, task.target.memberId ?? ""), gte(t.createdAt, since), inArray(t.run, ["nightly", "cleanup"])),
    });
    return tidyWork(tallyTidy(rows.map((r) => ({ op: r.op, status: r.status, merged: r.details.merged?.length ?? 0 }))));
  }

  /** Reads one channel, ongoing conversations included, once nobody else is reading. */
  private async read(task: UnitTask) {
    const channelId = task.target.channelId ?? "";
    for (let i = 0; i < LOCK_TRIES && !this.stopped; i++) {
      const budgetUsd = await this.budgetLeft();
      if (budgetUsd <= 0) return null;
      const lock = await withAdvisoryLock(this.deps.client, ANALYSIS_LOCK, () => runAnalysis(this.deps.learning, { budgetUsd, pull: { rule: "order", channelId }, runId: task.id }));
      if (lock.acquired) return lock.value;
      await new Promise((resolve) => setTimeout(resolve, this.retryMs()));
    }
    return null;
  }

  /** A search, a check or a message: the desk writes it, the unit posts it in AGENTS. */
  private async sayTask(task: UnitTask): Promise<void> {
    const { learning, settings, accounts, discord, guildId, agentsCategoryId } = this.deps;
    const { db, timezone } = learning;
    const day = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: timezone });
    const end = (status: "done" | "failed" | "cancelled", result: string) => endUnitTask(db, task.id, status, result);
    if (day(task.dueAt) !== day(new Date())) return end("cancelled", "Le jour prévu est passé.");
    if (await this.forgotten(task)) return end("cancelled", "La personne a demandé à être oubliée.");
    if (!accounts.has(task.unit)) return end("failed", `Le compte d'ARCHIVE-${String(task.unit)} n'est pas connecté.`);
    const channelId = await agentsChannel({ db, discord, settings, guildId, agentsCategoryId });
    if (!channelId) return end("failed", "Aucun salon AGENTS où parler.");
    const said = await this.deps.compose(task, channelId);
    // Paused while it was writing: it keeps quiet.
    const sent = said.ok && !settings.value.paused && (await speak(accounts, task.unit, { channelId, text: said.text, tail: said.tail }));
    await end(sent ? "done" : "failed", !said.ok || sent ? said.text : "Le message n'est pas parti.");
  }

  /** Whoever asked, or the person it is about, asked to be forgotten since. */
  private async forgotten(task: UnitTask): Promise<boolean> {
    const ids = [task.askedBy, task.target.memberId].filter((id): id is string => typeof id === "string");
    return (await optedOutIds(this.deps.learning.db, ids)).size > 0;
  }

  private async asker(task: UnitTask): Promise<{ id: string; name: string } | null> {
    if (!task.askedBy) return null;
    const name = (await memberNames(this.deps.learning.db, [task.askedBy])).get(task.askedBy);
    return name ? { id: task.askedBy, name } : null;
  }

  private voice(): VoiceDeps {
    const { learning, settings, accounts } = this.deps;
    return { db: learning.db, ai: learning.ai, log: learning.log, timezone: learning.timezone, settings, accounts };
  }

  /** Where it was asked, or in AGENTS for the plan. ARCHIVE-9 says it in DM, or for a unit without its account. Never throws. */
  private async tell(task: UnitTask, text: string): Promise<void> {
    const { learning, settings, accounts, discord, guildId, agentsCategoryId } = this.deps;
    if (settings.value.paused) return;
    try {
      const asked = task.origin === "order";
      const channelId = asked ? task.channelId : await agentsChannel({ db: learning.db, discord, settings, guildId, agentsCategoryId });
      if (!channelId) return;
      const replyTo = asked ? (task.messageId ?? undefined) : undefined;
      if (!task.private && (await speak(accounts, task.unit, { channelId, text, replyTo }))) return;
      const channel = await discord.channels.fetch(channelId);
      if (!channel?.isSendable()) return;
      // The message may be gone: it is said all the same.
      for (const [i, part] of splitWithTail(onBehalf(task.unit, text), undefined).entries()) {
        await channel.send({ ...outgoing(part), ...(i === 0 && replyTo ? { reply: { messageReference: replyTo, failIfNotExists: false } } : {}) });
      }
    } catch (err) {
      learning.log.warn({ err, taskId: task.id }, "unit task not told");
    }
  }
}

const sameTask = (a: Pick<UnitTask, "kind" | "target">, b: { kind: UnitTaskKind; target?: UnitTaskTarget }): boolean =>
  a.kind === b.kind && a.target.channelId === b.target?.channelId && a.target.memberId === b.target?.memberId && a.target.about === b.target?.about;
