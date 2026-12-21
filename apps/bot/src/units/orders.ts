import { orderLine, TIDY_BUDGET_USD, UNIT_NAMES, type UnitId } from "@archive-9/core";
import { aiCostSince, factCounts, isSiteAdmin, pendingInChannel, readBotStateKey, recordEvent, staleSummaries, withAdvisoryLock, type SqlClient } from "@archive-9/db";
import type { Message } from "discord.js";
import { outgoing } from "../discord/send-tools.ts";
import { refreshSummaries, runAnalysis, type LearningDeps } from "../learning/analyse.ts";
import { ANALYSIS_LOCK, type JobsState } from "../learning/jobs.ts";
import { tidyDossiers } from "../learning/tidy.ts";
import type { SettingsStore } from "../settings.ts";
import { isAdmin } from "../tools/context.ts";
import type { UnitAccounts } from "./accounts.ts";

const DAY_MS = 24 * 60 * 60_000;
/** The evening's pass or a catch-up holds the analysis: it tries again, for as long as a pass can take. */
const LOCK_WAIT_MS = 15_000;
const LOCK_TRIES = 40;

export type Order = { unit: 2; channelId: string; parentId: string | null; channel: string } | { unit: 3 | 4; memberId: string; /** « de Lou », « du serveur ». */ whose: string };

export interface OrdersDeps {
  learning: LearningDeps;
  client: SqlClient;
  settings: SettingsStore;
  accounts: UnitAccounts;
  guildId: string;
  siteOwnerId: string | null;
}

/** What members ask of the Greffier, the Concierge and the Portraitiste: rights checked here, never by the model. */
export class Orders {
  private readonly deps: OrdersDeps;
  private running: Order | null = null;

  constructor(deps: OrdersDeps) {
    this.deps = deps;
  }

  /** Everyone for their own dossier; the server's admins and the site's for the rest. */
  private async allowed(order: Order, message: Message): Promise<boolean> {
    if (order.unit !== 2 && order.memberId === message.author.id) return true;
    if (await isSiteAdmin(this.deps.learning.db, message.author.id, this.deps.siteOwnerId)) return true;
    const guild = message.client.guilds.cache.get(this.deps.guildId);
    const member = await guild?.members.fetch(message.author.id).catch(() => null);
    return member ? isAdmin(member) : false;
  }

  /** Why this order can't start now, or null. */
  private async refusal(order: Order, message: Message): Promise<string | null> {
    const { learning, settings } = this.deps;
    const { db } = learning;
    if (message.author.bot) return "un ordre vient d'un humain, pas d'un bot";
    if (!(await this.allowed(order, message))) return order.unit === 2 ? "faire lire un salon est réservé aux admins" : "chacun peut le demander pour son propre dossier ; pour celui d'un autre ou du serveur, il faut être admin";
    if (this.running) return `un ordre est déjà en cours (${UNIT_NAMES[this.running.unit]}) : attends qu'il finisse`;
    if ((await this.budgetLeft()) <= 0) return "le plafond d'analyse du jour est atteint : à redemander plus tard";
    if (order.unit === 2) {
      if (!settings.isListened(order.channelId, order.parentId)) return `#${order.channel} n'est pas un salon écouté`;
      if ((await pendingInChannel(db, order.channelId)) === 0) return `rien de nouveau dans #${order.channel} : tout est déjà lu`;
      return null;
    }
    if ((await readBotStateKey<JobsState>(db, "jobs"))?.step === "rangement") return "le rangement du soir est en cours, ce dossier y passe peut-être déjà";
    const dossier = (await factCounts(db, [order.memberId])).get(order.memberId);
    if (order.unit === 3) {
      if (!dossier || dossier.facts < 2) return `le dossier ${order.whose} est trop mince pour être rangé`;
      if (!dossier.changed && dossier.tidiedAt) return `rien de nouveau dans le dossier ${order.whose} depuis son dernier rangement`;
      return null;
    }
    if (!dossier?.facts) return `le dossier ${order.whose} est vide`;
    return (await staleSummaries(db)).includes(order.memberId) ? null : `le rapport ${order.whose} est déjà à jour`;
  }

  private async budgetLeft(): Promise<number> {
    return this.deps.settings.budgets().analysis - (await aiCostSince(this.deps.learning.db, ["analysis"], new Date(Date.now() - DAY_MS)));
  }

  /** Checks an order and starts it in the background; the unit tells when it's done, where it was asked. */
  async give(order: Order, message: Message): Promise<{ ok: true } | { ok: false; reason: string }> {
    const reason = await this.refusal(order, message);
    // Two orders at once: the checks above take a moment, the second one sees the first here.
    if (reason ?? this.running) return { ok: false, reason: reason ?? "un ordre est déjà en cours : attends qu'il finisse" };
    this.running = order;
    const { learning, accounts } = this.deps;
    const inGuild = message.guildId !== null;
    try {
      await recordEvent(learning.db, {
        kind: "unit_order",
        memberId: message.author.id,
        summary: order.unit === 2 ? "Ordre : lire un salon tout de suite" : order.unit === 3 ? "Ordre : ranger un dossier" : "Ordre : réécrire un rapport",
        data: { unit: order.unit, ...(order.unit === 2 ? { channelId: order.channelId } : { targetId: order.memberId }) },
        private: !inGuild,
      });
    } catch (err) {
      this.running = null;
      throw err;
    }
    if (inGuild) void accounts.react(order.unit, message.channelId, message.id, "🫡");
    void this.run(order)
      .catch((err: unknown) => {
        learning.log.error({ err, unit: order.unit }, "unit order failed");
        return { ok: false, text: "Ça a planté en route, le détail est dans le Journal." };
      })
      .then((result) => {
        this.running = null;
        return this.tell(order.unit, message, result);
      })
      .catch((err: unknown) => {
        learning.log.warn({ err, unit: order.unit }, "unit order result not told");
      });
    return { ok: true };
  }

  private async run(order: Order): Promise<{ ok: boolean; text: string }> {
    const { learning } = this.deps;
    if (order.unit === 2) {
      const report = await this.read(order.channelId);
      if (!report) return { ok: false, text: `Une autre lecture prend toute la place : #${order.channel} attendra son tour.` };
      if (report.failed) return { ok: false, text: "Le modèle a calé en pleine lecture : les messages restent en attente, je les reprendrai au prochain passage." };
      if (report.messages === 0) return { ok: true, text: `Dans #${order.channel}, ça parle encore : je lirai quand la conversation se sera posée.` };
      return { ok: true, text: `${String(report.messages)} message${report.messages > 1 ? "s" : ""} lu${report.messages > 1 ? "s" : ""}, ${report.facts ? `${String(report.facts)} fragment${report.facts > 1 ? "s" : ""} noté${report.facts > 1 ? "s" : ""}` : "rien à noter"}.` };
    }
    if (order.unit === 3) {
      const report = await tidyDossiers(learning, [order.memberId], "nightly", Math.min(TIDY_BUDGET_USD, await this.budgetLeft()));
      if (report.dossiers === 0) return { ok: false, text: `Je n'ai pas réussi à ranger le dossier ${order.whose}.` };
      const work = [report.done ? `${String(report.done)} changement${report.done > 1 ? "s" : ""}` : "", report.planned ? `${String(report.planned)} proposition${report.planned > 1 ? "s" : ""} qui ${report.planned > 1 ? "attendent" : "attend"} un admin` : ""].filter(Boolean).join(", ");
      return { ok: true, text: `Dossier ${order.whose} : ${work || "tout était déjà en ordre"}.` };
    }
    const written = await refreshSummaries(learning, [order.memberId], { costUsd: 0 }, { budgetUsd: await this.budgetLeft() });
    return written ? { ok: true, text: `Le rapport ${order.whose} est réécrit.` } : { ok: false, text: `Le rapport ${order.whose} n'a pas pu être réécrit.` };
  }

  /** Reads one channel, ongoing conversations included, once nobody else is reading. */
  private async read(channelId: string) {
    for (let i = 0; i < LOCK_TRIES; i++) {
      const budgetUsd = await this.budgetLeft();
      if (budgetUsd <= 0) return null;
      const lock = await withAdvisoryLock(this.deps.client, ANALYSIS_LOCK, () => runAnalysis(this.deps.learning, { budgetUsd, pull: { rule: "order", channelId } }));
      if (lock.acquired) return lock.value;
      await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
    }
    return null;
  }

  /** 2 and 3 say it, 4 reacts; ARCHIVE-9 says it in DM, or for a unit without its account. */
  private async tell(unit: UnitId, message: Message, result: { ok: boolean; text: string }): Promise<void> {
    const { accounts } = this.deps;
    const text = result.ok ? orderLine(result.text) : result.text;
    if (message.guildId !== null) {
      if (unit === 4 && (await accounts.react(4, message.channelId, message.id, result.ok ? "✅" : "❌"))) return;
      if (unit !== 4 && (await accounts.say(unit, { channelId: message.channelId, content: text, replyTo: message.id }))) return;
    }
    await message.reply(outgoing(text));
  }
}
