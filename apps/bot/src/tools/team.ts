import { BUDGET_TASKS, UNIT_CAPS, UNIT_IDS, UNIT_NAMES, UNIT_ROLES, unitOfCall, type UnitId, type UnitJob } from "@archive-9/core";
import { aiCostSince, callsSince } from "@archive-9/db";
import { tool } from "ai";
import { PermissionFlagsBits, type GuildBasedChannel } from "discord.js";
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

/** Turns what was asked into an order, and gives it. */
async function order(ctx: ToolContext, unit: 2 | 3 | 4, about: { member?: string; channel?: string; messageId?: string }): Promise<ToolResult> {
  if (!ctx.orders) return refused("mes agents ne prennent pas d'ordre pour l'instant");
  if (!ctx.addressed) return refused("tu es intervenu de toi-même : quelqu'un doit te le demander");
  // Several people waiting: the rights checked are those of whoever asks.
  if (!about.messageId && ctx.waiting?.length) return refused("plusieurs personnes t'attendent : donne le messageId de celle qui demande");
  const asked = about.messageId ? [ctx.target, ...(ctx.waiting ?? [])].find((m) => m.id === about.messageId?.replace(/^#/, "")) : ctx.target;
  if (!asked) return refused("messageId inconnu : donne celui du message qui demande");
  let given: Order;
  if (unit === 2) {
    const channel = await channelFor(ctx, about.channel ?? "");
    if (typeof channel === "string") return refused(channel);
    given = { unit, channelId: channel.id, parentId: channel.parentId, channel: channel.name };
  } else {
    const wanted = about.member?.trim() ?? "";
    const id = !wanted || /^(moi|me)$/i.test(wanted) ? asked.author.id : /^(le )?serveur$/i.test(wanted) ? ctx.guildId : (/\d{17,20}/.exec(wanted)?.[0] ?? ctx.findMembers(wanted, 1)[0]);
    const name = id ? ctx.directory.get(id)?.name : undefined;
    if (!id || (id !== ctx.guildId && !name)) return refused(`je ne trouve personne qui s'appelle « ${wanted} »`);
    given = { unit, memberId: id, whose: id === ctx.guildId ? "du serveur" : `de ${name ?? ""}` };
  }
  const result = await ctx.orders.give(given, asked);
  if (!result.ok) return refused(result.reason);
  return { ok: true, unit: `ARCHIVE-${String(unit)}, ${UNIT_NAMES[unit]}`, about: given.unit === 2 ? `#${given.channel}` : `dossier ${given.whose}`, note: "Lancé en arrière-plan. Le résultat sera annoncé ici quand ce sera fini : ne dis pas que c'est fait." };
}

const about = {
  member: z.string().optional().describe("Concierge et Portraitiste : le nom ou l'ID du membre, « moi » pour celui qui demande, « serveur » pour le dossier du serveur"),
  channel: z.string().optional().describe("Greffier : le nom du salon à lire"),
};

/** Its team: who does what, and the orders it can give. */
export function createTeamTools(ctx: ToolContext) {
  return {
    myTeam: tool({
      description: "Ton équipe, ARCHIVE-1 à 8 : ce que fait chacun, qui travaille en ce moment, son activité et ses erreurs sur 24 h, son plafond, et sa mention si son compte Discord est connecté. Pour « il fait quoi le Concierge ? », « qui bosse là ? », « c'est qui ARCHIVE-5 ? ».",
      inputSchema: z.object({}),
      execute: async () => {
        const since = new Date(Date.now() - DAY_MS);
        const calls = await callsSince(ctx.db, since);
        const budgets = ctx.settings.budgets();
        const working = ctx.atWork?.working() ?? new Set<UnitId>();
        const at = (d: Date) => d.toLocaleString("fr-FR", { timeZone: ctx.timezone, dateStyle: "short", timeStyle: "short" });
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
              ...(id === 9 ? {} : { discord: account ? `<@${account}>` : "pas de compte connecté : tu parles pour lui" }),
            };
          }),
        );
        return { ok: true, team };
      },
    }),

    askUnit: tool({
      description:
        "Donne un ordre à un de tes agents, quand quelqu'un te le demande : « greffier » lit un salon tout de suite (admins) ; « concierge » range un dossier ; « portraitiste » réécrit le rapport d'un dossier. Pour un dossier : chacun pour le sien, les admins pour les autres et le serveur. Le code vérifie qui demande, le plafond, et s'il y a vraiment quelque chose à faire.",
      inputSchema: z.object({ unit: z.enum(["greffier", "concierge", "portraitiste"]), ...about, messageId: z.string().optional().describe("si plusieurs personnes t'attendent : le #id du message de celle qui demande") }),
      execute: ({ unit, member, channel, messageId }) => order(ctx, unit === "greffier" ? 2 : unit === "concierge" ? 3 : 4, { member, channel, messageId }),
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
