import { MessageFlags } from "discord.js";

const LINK = /\bhttps?:\/\/[^\s<>]/i;

export function hasLink(content: string | null | undefined): boolean {
  return typeof content === "string" && LINK.test(content);
}

/** Its links never unfold into a preview card, under the message or in it. */
export function linkFlags(content: string | null | undefined): MessageFlags.SuppressEmbeds | undefined {
  return hasLink(content) ? MessageFlags.SuppressEmbeds : undefined;
}

/** The same for a reply only the person sees. */
export function ephemeralFlags(content: string | null | undefined): MessageFlags.Ephemeral | [MessageFlags.Ephemeral, MessageFlags.SuppressEmbeds] {
  return hasLink(content) ? [MessageFlags.Ephemeral, MessageFlags.SuppressEmbeds] : MessageFlags.Ephemeral;
}
