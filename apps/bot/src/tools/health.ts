import { decisionTrail, describeIntrospection, healthReport, INTROSPECT_LIMITS, isSiteAdmin } from "@archive-9/db";
import { tool } from "ai";
import { z } from "zod";
import { refused, type ToolContext } from "./context.ts";

const HOUR_MS = 60 * 60_000;

/** A message ID from an ID, a #id or a Discord link (its last number). */
export function messageIdFrom(value: string | undefined): string | null {
  const ids = value?.match(/\d{17,20}/g);
  return ids?.at(-1) ?? null;
}

/** Its own health, the reasons behind a decision, and read-only SQL on its database for site admins. */
export function createHealthTools(ctx: ToolContext) {
  const at = (d: Date | null | undefined) => (d ? new Date(d).toLocaleString("fr-FR", { timeZone: ctx.timezone, dateStyle: "short", timeStyle: "short" }) : null);
  const publicChannel = (id: string) => ctx.settings.value.channelDirectory.some((c) => c.id === id && c.isPublic);

  return {
    myHealth: tool({
      description:
        "Ta santé réelle : tes appels d'IA par tâche (erreurs, secours, coût, temps de réponse), tes routes de modèles (lequel d'abord pour chaque tâche, puis ses secours), tes erreurs regroupées, les modèles en pause en ce moment, tes derniers passages (analyse, réflexion, rangement), les messages pas encore analysés. Pour « t'étais en secours ? », « t'es lent ? », « t'as des bugs ? ».",
      inputSchema: z.object({ hours: z.number().int().min(1).max(72).default(24).describe("sur combien d'heures, 24 par défaut") }),
      execute: async ({ hours }) => {
        const report = await healthReport(ctx.db, new Date(Date.now() - hours * HOUR_MS));
        return {
          ok: true,
          hours,
          byTask: report.byTask.map((t) => ({ ...t, costUsd: Number(t.costUsd.toFixed(4)) })),
          errors: report.errors.map((e) => ({ ...e, from: at(e.from), to: at(e.to) })),
          resting: ctx.ai.cooling().map((c) => ({ model: c.id, reason: c.reason, until: at(c.until) })),
          routes: ctx.ai.chains(),
          lastOk: Object.fromEntries(Object.entries(report.lastOk).map(([task, d]) => [task, at(d)])),
          lastReflection: report.lastReflection ? { at: at(report.lastReflection.at), kind: report.lastReflection.source } : null,
          lastTidy: at(report.lastTidy),
          pendingMessages: report.pendingMessages,
          decisions: report.decisions,
        };
      },
    }),

    whyDidI: tool({
      description:
        "Pourquoi tu as fait ce que tu as fait sur un message : ce qu'en a dit le tri, si on s'adressait à toi, tes étapes et outils, les modèles appelés et leurs erreurs. Sans messageId : le message auquel on répond.",
      inputSchema: z.object({ messageId: z.string().optional().describe("ID ou lien Discord du message") }),
      execute: async ({ messageId }) => {
        const id = messageIdFrom(messageId) ?? ctx.target.reference?.messageId ?? null;
        if (!id) return refused("dis-moi de quel message il s'agit (son lien, ou réponds-y)");
        const trail = await decisionTrail(ctx.db, id);
        if (!trail) return refused("aucune décision enregistrée pour ce message : je ne l'ai peut-être jamais lu (salon pas écouté, trop ancien)");
        const own = trail.authorId === ctx.target.author.id;
        // Someone else's DM stays private; a private channel only says what happened.
        if (trail.guildId === null && !own) return refused("c'est un message privé de quelqu'un d'autre");
        const base = { ok: true, author: trail.authorName, at: at(trail.createdAt), outcome: trail.outcome };
        if (!own && !publicChannel(trail.channelId)) return { ...base, note: "salon privé : je n'en dis pas plus" };
        const triage = trail.details?.triage;
        return {
          ...base,
          channel: trail.guildId === null ? "message privé" : trail.channelName,
          addressed: trail.addressed,
          interest: trail.interest,
          triageReason: trail.reason,
          triageThinking: triage?.reasoning ? triage.reasoning.slice(0, 600) : null,
          triageFailed: triage?.failed ?? null,
          steps: trail.details?.steps ?? [],
          calls: trail.calls.map((c) => ({ task: c.task, model: c.model, status: c.status, error: c.error?.slice(0, 160) ?? null, fallback: c.fallbackReason, ms: c.durationMs })),
        };
      },
    }),

    queryMyDatabase: tool({
      description:
        "Une requête SQL en lecture seule sur ta propre base (des vues sans texte de message ni MP), pour les admins de ton site seulement, quand ils te le demandent. Appelle-le sans sql pour avoir les vues et leurs colonnes. Préfère count et group by aux longues listes.",
      inputSchema: z.object({ sql: z.string().max(4_000).optional().describe("un select ou with … select sur les vues") }),
      execute: async ({ sql }) => {
        if (!ctx.addressed) return refused("tu es intervenu de toi-même : un admin du site doit te le demander");
        if (ctx.target.author.bot) return refused("ce message vient d'un bot");
        if (!(await isSiteAdmin(ctx.db, ctx.target.author.id, ctx.siteOwnerId ?? null))) return refused("réservé aux admins de ton site (page Accès)");
        if (!ctx.introspector) return refused("mes vues ne sont pas prêtes (voir les logs du démarrage)");
        if (!sql?.trim()) return { ok: true, views: describeIntrospection(), limits: INTROSPECT_LIMITS.conversation };
        const result = await ctx.introspector.run(sql, INTROSPECT_LIMITS.conversation);
        ctx.log.info({ by: ctx.target.author.id, ok: result.ok }, "introspection query");
        return result;
      },
    }),
  };
}
