import { cleanOutgoing, splitWithTail } from "@archive-9/core";
import { tool } from "ai";
import { AttachmentBuilder, type Message, type MessageCreateOptions, type SendableChannels } from "discord.js";
import { z } from "zod";
import { fileName, toCsv, toPdf } from "./documents.ts";
import { linkFlags } from "./links.ts";

/** Discord's upload limit on a server without boosts, bots included. */
export const FILE_MAX_BYTES = 10 * 1024 * 1024;

export interface SendState {
  sentMessageIds: string[];
  reacted: boolean;
  silenced: boolean;
  /** Made by `makeFile`, waiting for the next message to go out with it. */
  files?: { name: string; data: Buffer }[];
}

/** One message as Discord gets it: links without a preview card, the files waiting. */
export function outgoing(content: string, state?: SendState): MessageCreateOptions & { content: string } {
  const flags = linkFlags(content);
  const files = state?.files?.splice(0).map((f) => new AttachmentBuilder(f.data, { name: f.name }));
  return { content, ...(flags ? { flags } : {}), ...(files?.length ? { files } : {}) };
}

/** Bytes for people: 1,2 Ko. */
export const fileSize = (bytes: number) => (bytes < 1024 ? `${String(bytes)} o` : bytes < 1024 * 1024 ? `${(bytes / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Ko` : `${(bytes / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`);

/**
 * Tools bound to one channel and one target message, so the model never picks where it
 * speaks. `suffix` is appended to the first message sent (the fallback tag). `waiting` are
 * other messages addressed to it in the meantime: `sendReply` may answer them too, and only them.
 */
/** The lines under the first message: fixed, or worked out from what it says (its web sources). */
export type Suffix = string | ((content: string) => string | undefined);

export function createSendTools(channel: SendableChannels, target: Message, state: SendState, suffix?: Suffix, waiting: Message[] = []) {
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
        "Fait un fichier CSV ou PDF, joint à ton prochain message dans ce salon (sendReply ou sendMessage, juste après). Seulement quand on te demande un fichier, un export ou un tableau à télécharger : sinon réponds en texte. Jamais un site externe à la place. Mêmes règles que tes messages : rien qui vienne d'un MP ou d'un salon privé d'ailleurs. CSV : columns et rows. PDF : title, text, et un tableau (columns, rows) si besoin.",
      inputSchema: z.object({
        format: z.enum(["csv", "pdf"]),
        name: z.string().min(1).describe("nom du fichier, sans extension"),
        title: z.string().optional().describe("PDF : titre"),
        text: z.string().optional().describe("PDF : le texte, paragraphes séparés par des retours à la ligne"),
        columns: z.array(z.string()).optional().describe("en-têtes du tableau"),
        rows: z.array(z.array(z.union([z.string(), z.number()]))).optional().describe("lignes du tableau, une valeur par colonne"),
      }),
      execute: ({ format, name, title, text, columns, rows }) => {
        if (format === "csv" && !columns?.length) return { ok: false, refused: "un CSV a besoin de columns (et de rows)" };
        if (format === "pdf" && !text?.trim() && !columns?.length) return { ok: false, refused: "un PDF a besoin de text ou d'un tableau" };
        const data = format === "csv" ? toCsv(columns ?? [], rows ?? []) : toPdf({ title, text, columns, rows });
        if (data.length + (state.files ?? []).reduce((n, f) => n + f.data.length, 0) > FILE_MAX_BYTES) return { ok: false, refused: `trop gros pour Discord (${fileSize(data.length)}, ${fileSize(FILE_MAX_BYTES)} au plus)` };
        const file = { name: fileName(name, format), data };
        (state.files ??= []).push(file);
        return {
          ok: true,
          file: file.name,
          size: fileSize(data.length),
          where: "name" in channel && channel.name ? `#${channel.name}` : "MP",
          note: "Fichier prêt : il part avec ton prochain message. Envoie-le maintenant avec sendReply ou sendMessage.",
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
