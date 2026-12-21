import { cleanOutgoing, splitWithTail } from "@archive-9/core";
import { tool } from "ai";
import { AttachmentBuilder, type Message, type MessageCreateOptions, type SendableChannels } from "discord.js";
import { z } from "zod";
import { fileName, pdfDate, toCsv, toPdf } from "./documents.ts";
import { linkFlags } from "./links.ts";

/** Discord's upload limit on a server without boosts, bots included. */
export const FILE_MAX_BYTES = 10 * 1024 * 1024;

export interface SendState {
  sentMessageIds: string[];
  reacted: boolean;
  silenced: boolean;
  /** Made by `makeFile`, waiting for the next message to go out with it. */
  files?: { name: string; data: Buffer }[];
  /** ARCHIVE-6 drops the files itself after the answer: they stay out of ARCHIVE-9's messages. */
  carried?: boolean;
}

/** One message as Discord gets it: links without a preview card, the files waiting. */
export function outgoing(content: string, state?: SendState): MessageCreateOptions & { content: string } {
  const flags = linkFlags(content);
  const waiting = state?.carried ? [] : (state?.files?.splice(0) ?? []);
  const files = waiting.map((f) => new AttachmentBuilder(f.data, { name: f.name }));
  return { content, ...(flags ? { flags } : {}), ...(files.length ? { files } : {}) };
}

const cell = z.union([z.string(), z.number()]);

/** Bytes for people: 1,2 Ko. */
export const fileSize = (bytes: number) => (bytes < 1024 ? `${String(bytes)} o` : bytes < 1024 * 1024 ? `${(bytes / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Ko` : `${(bytes / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`);

/**
 * Tools bound to one channel and one target message, so the model never picks where it
 * speaks. `suffix` is appended to the first message sent (the fallback tag). `waiting` are
 * other messages addressed to it in the meantime: `sendReply` may answer them too, and only them.
 */
/** The lines under the first message: fixed, or worked out from what it says (its web sources). */
export type Suffix = string | ((content: string) => string | undefined);

export function createSendTools(channel: SendableChannels, target: Message, state: SendState, suffix?: Suffix, waiting: Message[] = [], timeZone = "Europe/Paris") {
  const replyable = new Map([...waiting, target].map((m) => [m.id, m]));
  const replyInput = z.object({
    content: z.string().min(1).describe("texte du message, formatage Discord autorisé"),
    messageId: z
      .string()
      .optional()
      .describe(waiting.length ? "#id d'un message marqué « t'attend aussi », pour lui répondre à lui ; par défaut le message cible" : "inutile ici : laisse vide"),
  });
  // A long message goes out in several parts, never cut; the lines under it follow the last one.
  const finalise = (content: string) => {
    const lines = state.sentMessageIds.length === 0 ? (typeof suffix === "function" ? suffix(content) : suffix) : undefined;
    return splitWithTail(cleanOutgoing(content), lines);
  };
  const where = "name" in channel && channel.name ? `#${channel.name}` : "MP";
  const sendParts = async (parts: string[], first: (content: string) => Promise<Message>) => {
    for (const [i, part] of parts.entries()) {
      const sent = i === 0 ? await first(part) : await channel.send(outgoing(part));
      state.sentMessageIds.push(sent.id);
    }
  };

  return {
    sendReply: tool({
      description: waiting.length
        ? "Répond au message cible, ou à un autre message qui t'attend (réponse Discord). Moyen par défaut de parler."
        : "Répond au message cible (réponse Discord). Moyen par défaut de parler.",
      inputSchema: replyInput,
      execute: async ({ content, messageId }) => {
        const to = replyable.get(messageId?.replace(/^#/, "") ?? "") ?? target;
        await sendParts(finalise(content), (part) => to.reply(outgoing(part, state)));
        return { sent: true };
      },
    }),
    sendMessage: tool({
      description: "Envoie un message simple dans le salon, sans répondre à un message précis.",
      inputSchema: z.object({ content: z.string().min(1) }),
      execute: async ({ content }) => {
        await sendParts(finalise(content), (part) => channel.send(outgoing(part, state)));
        return { sent: true };
      },
    }),
    makeFile: tool({
      description:
        "Fait un fichier CSV ou PDF, joint à ton prochain message dans ce salon (sendReply ou sendMessage, juste après). Seulement quand on te demande un fichier, un export ou un tableau à télécharger : sinon réponds en texte. Jamais un site externe à la place. Mêmes règles que tes messages : rien qui vienne d'un MP ou d'un salon privé d'ailleurs. CSV : columns et rows. PDF : title et une ou plusieurs sections (un titre de section, du texte et/ou un tableau avec son total si ça a un sens) ; l'en-tête, la date, le salon, qui l'a demandé et ta signature sont ajoutés tout seuls.",
      inputSchema: z.object({
        format: z.enum(["csv", "pdf"]),
        name: z.string().min(1).describe("nom du fichier, sans extension"),
        title: z.string().optional().describe("PDF : titre du document"),
        sections: z
          .array(
            z.object({
              title: z.string().optional().describe("titre de la section"),
              text: z.string().optional().describe("texte, paragraphes séparés par des retours à la ligne"),
              columns: z.array(z.string()).optional().describe("en-têtes du tableau"),
              rows: z.array(z.array(cell)).optional().describe("lignes du tableau, une valeur par colonne"),
              total: z.array(cell).optional().describe("ligne TOTAL sous le tableau, une valeur par colonne (vide là où rien ne s'additionne)"),
            }),
          )
          .optional()
          .describe("PDF : les sections, dans l'ordre"),
        columns: z.array(z.string()).optional().describe("CSV : en-têtes"),
        rows: z.array(z.array(cell)).optional().describe("CSV : lignes, une valeur par colonne"),
      }),
      execute: ({ format, name, title, sections, columns, rows }) => {
        if (format === "csv" && !columns?.length) return { ok: false, refused: "un CSV a besoin de columns (et de rows)" };
        // A PDF sent like a CSV still works: its table becomes the one section.
        const parts = sections?.length ? sections : columns?.length ? [{ columns, rows }] : [];
        if (format === "pdf" && !parts.some((s) => Boolean(s.text?.trim()) || Boolean(s.columns?.length))) return { ok: false, refused: "un PDF a besoin d'au moins une section avec du texte ou un tableau" };
        const data =
          format === "csv"
            ? toCsv(columns ?? [], rows ?? [])
            : toPdf({ title: title?.trim() ? title : name, sections: parts, when: pdfDate(new Date(), timeZone), channel: where, by: target.member?.displayName ?? target.author.globalName ?? target.author.username });
        if (data.length + (state.files ?? []).reduce((n, f) => n + f.data.length, 0) > FILE_MAX_BYTES) return { ok: false, refused: `trop gros pour Discord (${fileSize(data.length)}, ${fileSize(FILE_MAX_BYTES)} au plus)` };
        const file = { name: fileName(name, format), data };
        (state.files ??= []).push(file);
        return {
          ok: true,
          file: file.name,
          size: fileSize(data.length),
          where,
          note: state.carried
            ? "Fichier prêt : ARCHIVE-6 le dépose lui-même juste après ton message. Réponds maintenant avec sendReply ou sendMessage."
            : "Fichier prêt : il part avec ton prochain message. Envoie-le maintenant avec sendReply ou sendMessage.",
        };
      },
    }),
    addReaction: tool({
      description: "Réagit au message cible avec un emoji unicode (ex : 😂). Ne compte pas comme une réponse.",
      inputSchema: z.object({ emoji: z.string().min(1).max(16) }),
      execute: async ({ emoji }) => {
        await target.react(emoji);
        state.reacted = true;
        return { reacted: true, emoji };
      },
    }),
    staySilent: tool({
      description: "Ne rien dire cette fois-ci.",
      inputSchema: z.object({ reason: z.string().max(200).describe("pourquoi, en quelques mots") }),
      execute: () => {
        state.silenced = true;
        return { silent: true };
      },
    }),
  };
}
