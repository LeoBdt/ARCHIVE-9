import { formatTranscript, parseSearchQuery, sourceFateNote } from "@archive-9/core";
import { memberContexts, messagesFrom, recentMessages, searchArchives, sourceFates, type StoredMessage } from "@archive-9/db";
import { tool } from "ai";
import { PermissionFlagsBits, type GuildBasedChannel } from "discord.js";
import { z } from "zod";
import { matchChannel } from "../discord/channel-names.ts";
import { homeGuild, refused, requesterMember, type ToolContext } from "./context.ts";

const MAX_READ = 30;

/** Finds a server channel from an ID, a `<#ID>` tag, `#name` or a name close enough. */
export function findChannel(channels: Iterable<GuildBasedChannel>, query: string): GuildBasedChannel | null {
  return matchChannel(channels, query)?.channel ?? null;
}

export function createFreeTools(ctx: ToolContext) {
  return {
    readChannel: tool({
      description:
        "Relit un autre salon du serveur archivé : ses derniers messages, ou ceux qui parlent de quelque chose (search). Le nom peut être approché : sans emoji ni tiret, avec une faute, un bout du nom.",
      inputSchema: z.object({
        channel: z.string().min(1).describe("nom du salon, même approché (coin coin, commandes), #nom, ou son ID"),
        search: z.string().max(200).optional().describe("mots du message cherché (la suite de la conversation vient avec), @nom pour les messages de quelqu'un ; vide : les derniers messages du salon"),
        limit: z.number().int().min(1).max(MAX_READ).default(15),
      }),
      execute: async ({ channel: query, search, limit }) => {
        const guild = homeGuild(ctx);
        if (!guild) return refused("serveur introuvable");
        const member = await requesterMember(ctx);
        if (!member) return refused("la personne qui demande n'est pas sur le serveur");
        // Only among the channels the requester sees: a close name never lands on a hidden one.
        const seen = [...guild.channels.cache.values()].filter((c) => c.isTextBased() && c.permissionsFor(member).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]));
        const match = matchChannel(seen, query);
        const channel = match?.channel;
        if (!channel) return refused("aucun salon de ce nom parmi ceux que la personne voit");
        if (!ctx.settings.isListened(channel.id, channel.parentId)) return refused(`je n'archive pas #${channel.name}`);
        // Never repeat a private channel somewhere its members aren't the only readers.
        const isPublic = channel.permissionsFor(guild.roles.everyone).has(PermissionFlagsBits.ViewChannel);
        if (!isPublic && ctx.target.guildId !== null && ctx.target.channelId !== channel.id) {
          return refused("salon privé : demande-le-moi en message privé");
        }
        const found = {
          channel: channel.name,
          ...(match.approximate ? { asked: query, foundByName: true } : {}),
          ...(match.others.length ? { alsoClose: match.others.map((c) => c.name) } : {}),
        };
        const words = search?.trim();
        // Under each message, what became of the fragments drawn from it, when they were taken back.
        const format = async (list: StoredMessage[]) => {
          const fates = await sourceFates(ctx.db, list.map((m) => m.id));
          const notes = new Map([...fates].map(([id, list]) => [id, list.map(sourceFateNote)]));
          return formatTranscript(list, { timeZone: ctx.timezone, names: ctx.names, maxContentLength: 1_500, notes });
        };
        if (words) {
          const q = { ...parseSearchQuery(words), kind: "messages" as const };
          const hits = await searchArchives(ctx.db, q, { id: ctx.target.author.id, isAdmin: false }, { publicChannelIds: [], channelId: channel.id, limit, mode: "text" });
          if (hits.messages.length === 0) return { ok: true, ...found, search: words, messages: "(aucun message archivé ne correspond)" };
          // A match alone rarely answers (« qui a commandé ? » is in the replies): the room left goes to what followed the best ones.
          let room = limit - hits.messages.length;
          const shown = new Set<string>();
          const groups: StoredMessage[][] = [];
          for (const hit of hits.messages) {
            const group = (await messagesFrom(ctx.db, channel.id, ctx.selfId, new Date(hit.createdAt), 1 + room)).filter((m) => !shown.has(m.id));
            room -= Math.max(0, group.length - 1);
            for (const m of group) shown.add(m.id);
            if (group.length) groups.push(group);
          }
          groups.sort((a, b) => (a[0]?.createdAt.getTime() ?? 0) - (b[0]?.createdAt.getTime() ?? 0));
          return { ok: true, ...found, search: words, messages: `<donnees>\n${(await Promise.all(groups.map(format))).join("\n---\n")}\n</donnees>` };
        }
        const history = await recentMessages(ctx.db, channel.id, ctx.selfId, limit);
        if (history.length === 0) return { ok: true, ...found, messages: "(rien d'archivé)" };
        return { ok: true, ...found, messages: `<donnees>\n${await format(history)}\n</donnees>` };
      },
    }),

    findMember: tool({
      description: "Cherche un membre par son nom, pseudo ou ancien pseudo, et donne son ID, sa carte et le résumé de son dossier.",
      inputSchema: z.object({ query: z.string().min(2).max(100) }),
      execute: async ({ query }) => {
        const tagged = /^<@!?(\d+)>$/.exec(query.trim())?.[1] ?? query.trim();
        const ids = ctx.directory.has(tagged) ? [tagged] : ctx.findMembers(query, 5);
        if (ids.length === 0) return { ok: true, found: [] };
        const contexts = await memberContexts(ctx.db, ids);
        return {
          ok: true,
          found: ids.map((id) => {
            const member = ctx.directory.get(id);
            return { id, name: member?.name ?? id, isBot: member?.isBot ?? false, card: contexts.get(id)?.card ?? null, summary: contexts.get(id)?.summary ?? null };
          }),
        };
      },
    }),
  };
}
