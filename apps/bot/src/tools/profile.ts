import { checkOwnFactText, FACT_NATURES, fragmentCode, parseFragmentNumber, parseFragmentRef } from "@archive-9/core";
import { correctOwnFact, dossierFacts, editOwnFact, forgetOwnFacts, listCategories } from "@archive-9/db";
import { tool } from "ai";
import type { Message } from "discord.js";
import { z } from "zod";
import { refused, type ToolContext, type ToolResult } from "./context.ts";

const LISTED = 40;

const messageId = z
  .string()
  .optional()
  .describe("#id du message de la personne dont c'est le dossier : le message cible par défaut, ou un message marqué « t'attend aussi »");

/** Lets someone see and trim their own profile, never anyone else's. */
export function createProfileTools(ctx: ToolContext) {
  const waiting = ctx.waiting ?? [];

  /**
   * Whose dossier: the author of the message named, else of the target. While other people wait
   * for an answer, the message must be named, so one person's request never touches another's dossier.
   */
  const ownerOf = (id: string | undefined): { message: Message } | { refused: ToolResult } => {
    const asked = id?.replace(/^#/, "").trim();
    const message = asked ? [ctx.target, ...waiting].find((m) => m.id === asked) : ctx.target;
    if (!message) return { refused: refused("ce message n'est ni le message cible ni un message qui t'attend") };
    if (!asked && waiting.some((m) => m.author.id !== ctx.target.author.id && !m.author.bot)) {
      return { refused: refused("plusieurs personnes t'attendent : donne le messageId de celle dont c'est le dossier") };
    }
    if (message.author.bot) return { refused: refused("ce message vient d'un bot : un bot n'a pas de dossier à corriger") };
    // Messages kept waiting were all addressed to it; the target only when it was.
    if (message.id === ctx.target.id && !ctx.addressed) {
      return { refused: refused("tu es intervenu de toi-même : pour toucher à son dossier, la personne doit te mentionner ou te répondre") };
    }
    return { message };
  };

  // « #K7QX3M » (its identifier) or « F012 » (its rank).
  const pick = <T extends { ref: string; rank: number }>(facts: T[], ref: string) => {
    const rank = ref.trim().startsWith("#") ? null : parseFragmentNumber(ref);
    const id = parseFragmentRef(ref);
    return rank !== null ? facts.find((f) => f.rank === rank) : facts.find((f) => f.ref === id);
  };
  const whose = (message: Message) => ctx.names.get(message.author.id) ?? message.author.username;

  return {
    myFacts: tool({
      description: "Liste les fragments du dossier de la personne qui te parle (la sienne seulement), avec leur rang (F001…), leur identifiant (#K7QX3M) et leur tiroir.",
      inputSchema: z.object({ messageId }),
      execute: async ({ messageId }) => {
        const owner = ownerOf(messageId);
        if ("refused" in owner) return owner.refused;
        const facts = await dossierFacts(ctx.db, owner.message.author.id);
        return {
          ok: true,
          whose: whose(owner.message),
          count: facts.length,
          facts: facts.slice(0, LISTED * 3).map((f) => ({ rank: fragmentCode(f.rank), id: `#${f.ref}`, content: f.content, nature: f.nature, drawer: f.category })),
        };
      },
    }),

    forgetMyFacts: tool({
      description:
        "Retire des fragments du dossier de la personne qui te parle, quand elle te le demande. Appelle myFacts d'abord pour avoir les références. Il faut sa raison : demande-la si elle ne l'a pas donnée. Jamais le dossier de quelqu'un d'autre.",
      inputSchema: z.object({
        refs: z.array(z.string()).min(1).max(10).describe("identifiants (#K7QX3M) ou rangs (F001) donnés par myFacts"),
        reason: z.string().min(3).max(300).describe("pourquoi la personne veut la retirer, avec ses mots"),
        messageId,
      }),
      execute: async ({ refs, reason, messageId }) => {
        const owner = ownerOf(messageId);
        if ("refused" in owner) return owner.refused;
        const memberId = owner.message.author.id;
        const facts = await dossierFacts(ctx.db, memberId);
        const ids = refs.flatMap((ref) => {
          const fact = pick(facts, ref);
          return fact ? [fact.id] : [];
        });
        if (ids.length === 0) return refused("aucune de ces références n'existe dans ce dossier : appelle myFacts");
        const removed = await forgetOwnFacts(ctx.db, memberId, ids, reason.trim(), "discord");
        ctx.log.info({ memberId, count: removed.length }, "facts removed by their owner");
        return { ok: true, whose: whose(owner.message), removed, note: "Retiré du dossier. Le résumé sera réécrit dans les minutes qui viennent." };
      },
    }),

    correctMyFact: tool({
      description:
        "Remplace un fragment du dossier de la personne qui te parle par sa version à elle (« je suis en master, pas en licence »). Appelle myFacts d'abord. L'ancienne version reste dans l'historique et ne sera pas réapprise.",
      inputSchema: z.object({
        ref: z.string().describe("identifiant (#K7QX3M) ou rang (F001) donné par myFacts"),
        content: z.string().describe("la bonne version, une phrase courte à la 3e personne, sans le nom"),
        reason: z.string().max(300).default("").describe("ce qu'elle a dit pour justifier, si elle l'a dit"),
        messageId,
      }),
      execute: async ({ ref, content, reason, messageId }) => {
        const owner = ownerOf(messageId);
        if ("refused" in owner) return owner.refused;
        const problem = checkOwnFactText(content);
        if (problem) return refused(problem);
        const memberId = owner.message.author.id;
        const fact = pick(await dossierFacts(ctx.db, memberId), ref);
        if (!fact) return refused("cette référence n'existe pas dans ce dossier : appelle myFacts");
        const changed = await correctOwnFact(ctx.db, memberId, fact.id, content.trim(), reason.trim(), "discord");
        if (!changed) return refused("cette info a déjà changé : appelle myFacts");
        ctx.log.info({ memberId }, "fact corrected by its owner");
        return { ok: true, whose: whose(owner.message), ...changed, note: "Corrigé. Le résumé sera réécrit dans les minutes qui viennent." };
      },
    }),

    fileMyFact: tool({
      description:
        "Range un fragment du dossier de la personne qui te parle, quand elle te le demande : le changer de tiroir, ou changer sa nature (« c'était une blague »). Le texte ne change pas : pour ça, correctMyFact. Appelle myFacts d'abord.",
      inputSchema: z.object({
        ref: z.string().describe("identifiant (#K7QX3M) ou rang (F001) donné par myFacts"),
        drawer: z.string().optional().describe("clé du tiroir où le ranger (un tiroir commun ou un tiroir perso de cette personne)"),
        nature: z.enum(FACT_NATURES).optional().describe("fact : elle le dit d'elle-même ; probable_joke : une blague ; inference : une déduction"),
        messageId,
      }),
      execute: async ({ ref, drawer, nature, messageId }) => {
        const owner = ownerOf(messageId);
        if ("refused" in owner) return owner.refused;
        if (!drawer && !nature) return refused("dis le tiroir ou la nature à changer");
        // « rapporté » depends on who said it: only the analysis can tell.
        if (nature === "reported") return refused("« rapporté » se déduit des messages : choisis fact, probable_joke ou inference");
        const memberId = owner.message.author.id;
        const fact = pick(await dossierFacts(ctx.db, memberId), ref);
        if (!fact) return refused("cette référence n'existe pas dans ce dossier : appelle myFacts");
        if (drawer) {
          const drawers = await listCategories(ctx.db, memberId);
          if (!drawers.some((d) => d.key === drawer)) return { ...refused("ce tiroir n'existe pas pour ce dossier"), drawers: drawers.map((d) => ({ key: d.key, label: d.label })) };
        }
        const changed = await editOwnFact(ctx.db, memberId, fact.id, { category: drawer, nature: nature });
        if (!changed) return refused("cette info a déjà changé : appelle myFacts");
        ctx.log.info({ memberId, drawer, nature }, "fact filed by its owner");
        return { ok: true, whose: whose(owner.message), ...changed };
      },
    }),
  };
}
