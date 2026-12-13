import { cleanOutgoing, splitWithTail } from "@archive-9/core";
import { tool } from "ai";
import type { Message, SendableChannels } from "discord.js";
import { z } from "zod";

export interface SendState {
  sentMessageIds: string[];
  reacted: boolean;
  silenced: boolean;
}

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
      const sent = i === 0 ? await first(part) : await channel.send({ content: part });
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
        await sendParts(finalise(content), (part) => to.reply({ content: part }));
        return { sent: true };
      },
    }),
    sendMessage: tool({
      description: "Envoie un message simple dans le salon, sans répondre à un message précis.",
      inputSchema: z.object({ content: z.string().min(1) }),
      execute: async ({ content }) => {
        await sendParts(finalise(content), (part) => channel.send({ content: part }));
        return { sent: true };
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
