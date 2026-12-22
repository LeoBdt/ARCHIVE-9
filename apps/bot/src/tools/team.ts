import { BUDGET_TASKS, ofWhom, UNIT_CAPS, UNIT_IDS, UNIT_NAMES, UNIT_ROLES, unitOfCall, type UnitId, type UnitJob } from "@archive-9/core";
import { activeUnitNotes, aiCostSince, callsSince, openUnitTasks, proposedUnitNotes, type UnitTask } from "@archive-9/db";
import { tool } from "ai";
import { PermissionFlagsBits, type GuildBasedChannel, type Message } from "discord.js";
import { z } from "zod";
import type { Order } from "../units/orders.ts";
import { homeGuild, refused, requesterMember, type ToolContext, type ToolResult } from "./context.ts";
import { findChannel } from "./free.ts";

const DAY_MS = 24 * 60 * 60_000;
/** What someone does now, without where nor for whom: a private channel or a DM must not show. */
const NOW: Record<UnitJob["kind"], string> = {
  triage: "trie un message",
  reply: "répond à quelqu'un",
  search: "cherche sur le web",
  page: "lit une page",
  look: "regarde une image ou un fichier",
  tidy: "range un dossier",
  report: "relit un dossier",
  changelog: "écrit les notes de version",
};

/** The channel to read, among those the person sees; or why not. */
async function channelFor(ctx: ToolContext, query: string): Promise<GuildBasedChannel | string> {
  const guild = homeGuild(ctx);
  const member = await requesterMember(ctx);
  if (!guild || !member) return "la personne qui demande n'est pas sur le serveur";
  const seen = [...guild.channels.cache.values()].filter((c) => c.isTextBased() && c.permissionsFor(member).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]));
  const channel = query.trim() ? findChannel(seen, query) : null;
  if (!channel) return "quel salon ? Aucun de ce nom parmi ceux que la personne voit";
  const isPublic = channel.permissionsFor(guild.roles.everyone).has(PermissionFlagsBits.ViewChannel);
  // The result is told where it was asked: a private channel's stays out of the others.
  if (!isPublic && ctx.target.guildId !== null && ctx.target.channelId !== channel.id) return "salon privé : à demander dans ce salon ou en message privé";
  return channel;
}

/** The message that asks, whose author's rights are the ones checked; or why there is none. */
function askedBy(ctx: ToolContext, messageId: string | undefined): Message | string {
  if (!ctx.addressed) return "tu es intervenu de toi-même : quelqu'un doit te le demander";
  if (!messageId && ctx.waiting?.length) return "plusieurs personnes t'attendent : donne le messageId de celle qui demande";
  if (!messageId) return ctx.target;
  return [ctx.target, ...(ctx.waiting ?? [])].find((m) => m.id === messageId.replace(/^#/, "")) ?? "messageId inconnu : donne celui du message qui demande";
}

/** Turns what was asked into an order, and gives it. */
async function order(ctx: ToolContext, unit: 2 | 3 | 4, about: { member?: string; channel?: string; messageId?: string }): Promise<ToolResult> {
  if (!ctx.orders) return refused("mes agents ne prennent pas d'ordre pour l'instant");
  const asked = askedBy(ctx, about.messageId);
  if (typeof asked === "string") return refused(asked);
  let given: Order;
  let on: string;
  if (unit === 2) {
    const channel = await channelFor(ctx, about.channel ?? "");
    if (typeof channel === "string") return refused(channel);
    given = { unit, channelId: channel.id };
    on = `le salon #${channel.name}`;
  } else {
    const wanted = about.member?.trim() ?? "";
    const id = !wanted || /^(moi|me)$/i.test(wanted) ? asked.author.id : /^(le )?serveur$/i.test(wanted) ? ctx.guildId : (/\d{17,20}/.exec(wanted)?.[0] ?? ctx.findMembers(wanted, 1)[0]);
    const name = id ? ctx.directory.get(id)?.name : undefined;
    if (!id || (id !== ctx.guildId && !name)) return refused(`je ne trouve personne qui s'appelle « ${wanted} »`);
    given = { unit, memberId: id };
    on = `${unit === 3 ? "le dossier" : "le rapport"} ${ofWhom(id === ctx.guildId ? null : (name ?? ""))}`;
  }
  const by = ctx.unit ?? 9;
  const result = await ctx.orders.give(given, asked, { by, answered: ctx.answered });
  if (!result.ok) return refused(result.reason);
  const who = `ARCHIVE-${String(unit)}`;
  return {
    ok: true,
    unit: `${who}, ${UNIT_NAMES[unit]}`,
    only: `${on}, et rien d'autre`,
    state: result.state === "starts" ? (result.announces ? `transmis à ${who}, qui commence` : "ça commence maintenant") : `pas commencé : ça attend derrière ${result.behind ?? "autre chose"}`,
    facts: result.facts,
    note: orderNote(by === unit ? null : who, result.state === "waits", result.announces),
  };
}

/** What the answer to an order says, so that its start is told once. `who`: null when the unit itself took it. */
function orderNote(who: string | null, waits: boolean, announces: boolean): string {
  const end = "La fin sera annoncée ici, avec ce qui a vraiment été fait : ne dis pas que c'est fait.";
  if (waits) return `Dis que c'est noté et derrière quoi ça attend. ${who ? `${who} dira ici quand il commence.` : "Tu le diras ici quand tu commenceras."} ${end}`;
  if (announces) return `${who ?? "L'agent"} annonce lui-même qu'il commence, juste après ton message : ne l'annonce pas à sa place, dis seulement que tu lui passes la demande. ${end}`;
  return `Ta réponse est la seule annonce du départ : dis ${who ? `que ${who} s'y met` : "que tu t'y mets"}, sur quoi, sa taille, et ce qui va être regardé. ${end}`;
}

const about = {
  member: z.string().optional().describe("Concierge et Portraitiste : le nom ou l'ID du membre, « moi » pour celui qui demande, « serveur » pour le dossier du serveur"),
  channel: z.string().optional().describe("Greffier : le nom du salon à lire"),
};

/** Its team: who does what, and the orders it can give. */
export function createTeamTools(ctx: ToolContext) {
  return {
    myTeam: tool({
      description: "Ton équipe, ARCHIVE-1 à 8 : ce que fait chacun, qui travaille en ce moment, son activité et ses erreurs sur 24 h, son plafond, ses tâches en cours et prévues, sa méthode, ce qu'il devient (goûts, humeur, avis), les changements de méthode qui attendent l'accord d'un admin, et sa mention si son compte Discord est connecté. Pour « il fait quoi le Concierge ? », « qui bosse là ? », « c'est qui ARCHIVE-5 ? », « mon rangement en est où ? ».",
      inputSchema: z.object({}),
      execute: async () => {
        const since = new Date(Date.now() - DAY_MS);
        const [calls, open, notes, proposed] = await Promise.all([
          callsSince(ctx.db, since),
          openUnitTasks(ctx.db),
          activeUnitNotes(ctx.db),
          proposedUnitNotes(ctx.db),
        ]);
        const budgets = ctx.settings.budgets();
        const working = ctx.atWork?.working() ?? new Set<UnitId>();
        const at = (d: Date) => d.toLocaleString("fr-FR", { timeZone: ctx.timezone, dateStyle: "short", timeStyle: "short" });
        // A DM order is only told in DM, to whoever gave it.
        const hidden = (t: UnitTask) => t.private && (ctx.target.guildId !== null || t.askedBy !== ctx.target.author.id);
        const say = async (t: UnitTask) => `${t.status === "running" ? "en cours" : t.dueAt > new Date() ? `prévu le ${at(t.dueAt)}` : "attend son tour"} : ${(await ctx.orders?.words({ ...t, private: hidden(t) }, ctx.target.channelId)) ?? t.kind}${t.origin === "meeting" ? " (plan de la réunion)" : ""}`;
        const team = await Promise.all(
          UNIT_IDS.map(async (id) => {
            const own = calls.filter((c) => unitOfCall(c.task, c.detail) === id);
            const last = own.at(-1);
            const cap = UNIT_CAPS[id];
            const jobs = (ctx.atWork?.current() ?? []).filter((j) => j.unit === id);
            const account = ctx.accounts?.idOf(id) ?? null;
            return {
              unit: `ARCHIVE-${String(id)}, ${UNIT_NAMES[id]}`,
              job: UNIT_ROLES[id],
              now: jobs.length ? [...new Set(jobs.map((j) => NOW[j.kind]))].join(", ") : working.has(id) ? "au travail" : "libre",
              last24h: { calls: own.length, failed: own.filter((c) => c.status !== "ok").length, lastAt: last ? at(last.createdAt) : null },
              ...(cap ? { cap: { spentUsd: Number((await aiCostSince(ctx.db, BUDGET_TASKS[cap.key], since)).toFixed(4)), capUsd: budgets[cap.key], pastIt: cap.stops ? "il s'arrête" : "il continue sur des modèles gratuits" } } : {}),
              tasks: await Promise.all(open.filter((t) => t.unit === id).map(say)),
              method: notes.filter((n) => n.unit === id && n.kind === "method").map((n) => n.content),
              becoming: notes.filter((n) => n.unit === id && n.kind === "self").map((n) => n.content),
              ...(proposed.some((n) => n.unit === id) ? { awaitingAnAdmin: proposed.filter((n) => n.unit === id).map((n) => `${n.content} (proposé le ${at(n.createdAt)}, à accepter sur le site)`) } : {}),
              ...(id === 9 ? {} : { discord: account ? `<@${account}>` : "pas de compte connecté : tu parles pour lui" }),
            };
          }),
        );
        return { ok: true, team };
      },
    }),

    askUnit: tool({
      description:
        "Donne un ordre à un de tes agents, quand quelqu'un te le demande : « greffier » lit un salon tout de suite (admins) ; « concierge » range un dossier ; « portraitiste » réécrit le rapport d'un dossier. Pour un dossier : chacun pour le sien, les admins pour les autres et le serveur. Le code vérifie qui demande, le plafond, et s'il y a vraiment quelque chose à faire. Un ordre ne touche que ce dossier ou ce salon, jamais les autres. La réponse dit s'il commence maintenant ou s'il attend, et derrière quoi : répète-le tel quel.",
      inputSchema: z.object({ unit: z.enum(["greffier", "concierge", "portraitiste"]), ...about, messageId: z.string().optional().describe("si plusieurs personnes t'attendent : le #id du message de celle qui demande") }),
      execute: ({ unit, member, channel, messageId }) => order(ctx, unit === "greffier" ? 2 : unit === "concierge" ? 3 : 4, { member, channel, messageId }),
    }),

    callUnit: tool({
      description:
        "Donne la parole à un de tes agents (ARCHIVE-1 à 8), dans les salons AGENTS seulement : il répond à la personne avec son compte, à ta place, et peut passer la parole à un collègue. Dès que toute la demande est son métier (web : 5, fichier : 6, panne ou « pourquoi t'as fait ça » : 8, d'où vient une info : 2, comment on voit quelqu'un : 4), si on te demande de le faire parler, ou si la question est sur lui. Un appel par agent, un seul agent si un seul suffit, avant tout autre outil, puis staySilent. Refusé : fais le travail toi-même. Pour un travail à faire, c'est askUnit.",
      inputSchema: wordInput.extend({ messageId: z.string().optional().describe("si plusieurs personnes t'attendent : le #id du message de celle à qui il doit répondre") }),
      execute: ({ unit, what, messageId }) => {
        const asked = ctx.waiting?.length || messageId ? askedBy(ctx, messageId) : ctx.target;
        return typeof asked === "string" ? refused(asked) : giveWord(ctx, unit, what, asked);
      },
    }),

    callMeeting: tool({
      description: "Réunit toute ton équipe maintenant, quand un admin te le demande. Ils parlent de leur journée et vous faites le plan. Ça se passe sur ton site, pas sur Discord : donne l'adresse que l'outil te rend. Le code vérifie qui demande.",
      inputSchema: z.object({ messageId: z.string().optional().describe("si plusieurs personnes t'attendent : le #id du message de celle qui demande") }),
      execute: async ({ messageId }) => {
        if (!ctx.meetings || !ctx.orders) return refused("mon équipe ne se réunit pas pour l'instant");
        const asked = askedBy(ctx, messageId);
        if (typeof asked === "string") return refused(asked);
        if (!(await ctx.orders.isAdmin(asked))) return refused("réunir l'équipe est réservé aux admins");
        const held = await ctx.meetings.hold(asked.author.id);
        if (!held.ok) return refused(held.reason);
        const page = ctx.siteUrl ? `${ctx.siteUrl.replace(/\/$/, "")}/equipe` : null;
        return { ok: true, follow: page ?? "la page « L'équipe » du site", note: "La réunion commence, et se lit en direct à cette adresse : donne-la. Elle dure plusieurs minutes, ne raconte pas ce qui s'y dira." };
      },
    }),
  };
}

const wordInput = z.object({
  unit: z.number().int().min(1).max(8).describe("son numéro : 5 pour ARCHIVE-5"),
  what: z.string().min(2).describe("ce que tu lui demandes ou lui lances, en une phrase"),
});

/** The one called speaks once this answer is out. */
function giveWord(ctx: ToolContext, called: number, what: string, asked: Message = ctx.target): ToolResult {
  const { word } = ctx;
  if (!word) return refused("on ne se donne la parole que dans les salons AGENTS, quand un humain a parlé");
  const unit = word.to.find((id) => id === called);
  if (!unit) return refused(`ARCHIVE-${String(called)} ne peut pas parler maintenant (${word.to.length ? `disponibles : ${word.to.join(", ")}` : "personne n'est disponible"})`);
  // It did that unit's work already: the same thing would be said twice.
  if (unit === 5 && ctx.webUses?.count) return refused("la recherche est déjà faite : réponds toi-même avec ce que tu as trouvé");
  if (unit === 6 && ctx.send.files?.length) return refused("le fichier est déjà prêt : envoie-le toi-même avec ta réponse");
  word.given = [...word.given.filter((w) => w.unit !== unit), { unit, what: what.trim(), ...(asked === ctx.target ? {} : { message: asked }) }];
  return { ok: true, note: `ARCHIVE-${String(unit)} répondra juste après, tout seul${ctx.unit ? "" : " : staySilent, ou une phrase courte si elle apporte quelque chose"}.` };
}

/** For a unit answering in AGENTS. */
export function createColleagueTool(ctx: ToolContext) {
  return {
    callColleague: tool({
      description: "Donne la parole à un collègue : il répond juste après ton message, dans ce salon. Un appel par collègue.",
      inputSchema: wordInput,
      execute: ({ unit, what }) => giveWord(ctx, unit, what),
    }),
  };
}

/** The same order, given straight to the unit that takes it. */
export function createOrderTool(ctx: ToolContext, unit: 2 | 3 | 4) {
  if (unit === 2) {
    return {
      takeOrder: tool({
        description: "Lis un salon tout de suite, pour un admin.",
        inputSchema: z.object({ channel: about.channel }),
        execute: ({ channel }) => order(ctx, unit, { channel }),
      }),
    };
  }
  return {
    takeOrder: tool({
      description: unit === 3 ? "Range un dossier maintenant : le sien pour chacun, n'importe lequel pour un admin." : "Réécris le rapport d'un dossier maintenant : le sien pour chacun, n'importe lequel pour un admin.",
      inputSchema: z.object({ member: about.member }),
      execute: ({ member }) => order(ctx, unit, { member }),
    }),
  };
}
