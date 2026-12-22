import type { AiRuntime, EmbeddingConfig, UsageRecord } from "@archive-9/ai";
import type { UnitId } from "@archive-9/core";
import type { AtWork } from "../at-work.ts";
import type { WebUses } from "../web-sources.ts";
import type { Database, DirectoryMember, Introspector } from "@archive-9/db";
import { PermissionFlagsBits, type Guild, type GuildMember, type Message, type SendableChannels } from "discord.js";
import type { SendState } from "../discord/send-tools.ts";
import type { Logger } from "../logger.ts";
import type { SettingsStore } from "../settings.ts";
import type { SourceCode } from "../source.ts";
import type { UnitAccounts } from "../units/accounts.ts";
import type { Meetings } from "../units/meeting.ts";
import type { Orders } from "../units/orders.ts";
import type { WebAccess } from "../web.ts";

/** Giving the word to one of ARCHIVE-1 to 8, in AGENTS: it speaks once the answer that called it is out. */
export interface Word {
  /** Those who can take it now. */
  to: readonly UnitId[];
  /** `message`: whoever asked, when it isn't the author of the message being answered. */
  given: { unit: UnitId; what: string; message?: Message }[];
}

/** Everything a reply's tools may touch, bound to one target message. */
export interface ToolContext {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  settings: SettingsStore;
  target: Message;
  channel: SendableChannels;
  send: SendState;
  selfId: string;
  /** The server ARCHIVE-9 lives on: actions only ever happen there. */
  guildId: string;
  /** Where bots may speak freely. Actions still wait for a confirmation there. */
  agentsCategoryId: string | null;
  /** Someone spoke to ARCHIVE-9 (mention, name, reply, DM). */
  addressed: boolean;
  /** Other messages addressed to it while it was busy, answered in the same reply. */
  waiting?: Message[];
  /** The site's owner, always one of its admins. */
  siteOwnerId?: string | null;
  introspector?: Introspector | null;
  /** Its own source code, the version running. */
  source?: SourceCode | null;
  /** The web, and how many lookups this reply already made. */
  web?: WebAccess | null;
  webUses?: WebUses;
  timezone: string;
  names: ReadonlyMap<string, string>;
  directory: ReadonlyMap<string, DirectoryMember>;
  findMembers: (query: string, limit?: number) => string[];
  saveUsage: (usage: UsageRecord[], detail: string) => Promise<void>;
  /** Search by meaning; absent when there is no vector index. */
  embedding?: EmbeddingConfig;
  /** Tells the site who works right now. */
  atWork?: AtWork;
  /** ARCHIVE-1 to 8: their Discord accounts, and the orders some of them take. */
  accounts?: Pick<UnitAccounts, "idOf">;
  orders?: Pick<Orders, "give" | "words" | "isAdmin">;
  meetings?: Pick<Meetings, "hold">;
  /** Where a meeting is followed live. */
  siteUrl?: string | null;
  /** Whose tools these are: ARCHIVE-9's, unless one of its units answers. */
  unit?: UnitId;
  /** This answer is out, and said something (true) or not. */
  answered?: Promise<boolean>;
  /** Outside AGENTS, nobody can be given the word. */
  word?: Word;
}

export type ToolResult = Record<string, unknown>;

export const refused = (reason: string): ToolResult => ({ ok: false, refused: reason });

/** The home server, also reachable from a DM. */
export function homeGuild(ctx: ToolContext): Guild | null {
  return ctx.target.client.guilds.cache.get(ctx.guildId) ?? null;
}

/** The requester as a server member, even when they wrote in DM. */
export async function requesterMember(ctx: ToolContext): Promise<GuildMember | null> {
  if (ctx.target.guildId === ctx.guildId && ctx.target.member) return ctx.target.member;
  const guild = homeGuild(ctx);
  return guild ? guild.members.fetch(ctx.target.author.id).catch(() => null) : null;
}

export function isAdmin(member: GuildMember): boolean {
  return member.id === member.guild.ownerId || member.permissions.has(PermissionFlagsBits.Administrator) || member.permissions.has(PermissionFlagsBits.ManageGuild);
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 200) : "erreur inconnue";
}
