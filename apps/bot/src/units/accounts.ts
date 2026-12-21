import { UNIT_COLORS, UNIT_IDS, UNIT_NAMES, UNIT_ROLES, UNIT_SPRITES, type UnitId } from "@archive-9/core";
import { readBotStateKey, writeBotState, type Database } from "@archive-9/db";
import { ActivityType, Client, DiscordjsErrorCodes, Events, GatewayIntentBits, Options, Routes, type Guild, type PresenceStatusData } from "discord.js";
import { createHash } from "node:crypto";
import { UNIT_LOOK, unitAvatarPng, unitBannerPng } from "../discord/avatar.ts";
import { linkFlags } from "../discord/links.ts";
import type { Logger } from "../logger.ts";

/**
 * Everything a unit's account may ask of Discord: connect, dress up, write in a channel, react,
 * show it is typing. Their role on the server allows far more, so the check is here: anything
 * else (roles, channels, members, deletions, DMs) throws before it leaves.
 */
const ALLOWED: [method: string, route: RegExp][] = [
  ["GET", /^\/gateway\/bot$/],
  ["GET", /^\/applications\/@me$/],
  ["PATCH", /^\/applications\/@me$/],
  ["PATCH", /^\/users\/@me$/],
  ["POST", /^\/channels\/\d+\/messages$/],
  ["POST", /^\/channels\/\d+\/typing$/],
  ["PUT", /^\/channels\/\d+\/messages\/\d+\/reactions\/[^/]+\/@me$/],
];

export const unitMayCall = (method: string, route: string): boolean => ALLOWED.some(([m, r]) => m === method.toUpperCase() && r.test(route));

/** Puts the check in front of every request of this client. */
export function restrain(client: Client): void {
  const { rest } = client;
  const request = rest.request.bind(rest);
  rest.request = (options) => {
    if (!unitMayCall(options.method, options.fullRoute)) return Promise.reject(new Error(`a unit may not call ${options.method} ${options.fullRoute}`));
    return request(options);
  };
}

/** A light client: it gets no message event, and keeps nothing but the server and its channels. */
export function lightClient(unit: UnitId): Client {
  // Read when Discord fills the caches, which starts before `client.user` is known.
  const isSelf = (id: string) => id === client.user?.id;
  const client: Client = new Client({
    // 7 needs its own voice state to speak; none of them reads messages.
    intents: unit === 7 ? [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] : [GatewayIntentBits.Guilds],
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      ApplicationCommandManager: 0,
      AutoModerationRuleManager: 0,
      BaseGuildEmojiManager: 0,
      DMMessageManager: 0,
      GuildBanManager: 0,
      GuildEmojiManager: 0,
      GuildInviteManager: 0,
      GuildMemberManager: { maxSize: 1, keepOverLimit: (m) => isSelf(m.id) },
      GuildMessageManager: 0,
      GuildScheduledEventManager: 0,
      GuildStickerManager: 0,
      GuildTextThreadManager: 0,
      GuildForumThreadManager: 0,
      MessageManager: 0,
      PresenceManager: 0,
      ReactionManager: 0,
      ReactionUserManager: 0,
      StageInstanceManager: 0,
      ThreadManager: 0,
      ThreadMemberManager: 0,
      UserManager: { maxSize: 1, keepOverLimit: (u) => isSelf(u.id) },
    }),
  });
  restrain(client);
  return client;
}

/** What a unit's Discord status says: at work, free, or out (its cap is spent, or the bot is paused). */
export type UnitStatus = "work" | "free" | "out";

const STATUS: Record<UnitStatus, PresenceStatusData> = { work: "dnd", free: "idle", out: "invisible" };
/** Discord takes 5 status changes per 20 s and drops the connection past that. */
const STATUS_EVERY_MS = 5_000;
const RETRY_MS = 5 * 60_000;
const LOOKS_KEY = "unit_looks";

export interface UnitMessage {
  channelId: string;
  content?: string;
  replyTo?: string;
  files?: { name: string; data: Buffer }[];
}

interface Account {
  client: Client;
  status: UnitStatus | null;
  wanted: UnitStatus;
  changedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface UnitAccountsDeps {
  db: Database;
  log: Logger;
  tokens: ReadonlyMap<UnitId, string>;
  guildId: string;
  siteUrl: string | null;
  /** The connected accounts changed. */
  onChange?: () => void;
}

export function unitBio(unit: UnitId, siteUrl: string | null): string {
  const role = UNIT_ROLES[unit];
  return `${UNIT_NAMES[unit]}, de l'équipe d'ARCHIVE-9. Son travail : ${role}.${siteUrl ? `\n${siteUrl.replace(/\/$/, "")}/equipe` : ""}`;
}

/**
 * ARCHIVE-1 to 8's own Discord accounts. They only speak, react, and show whether they work;
 * without a token or a connection, `say` answers null and ARCHIVE-9 speaks instead.
 */
export class UnitAccounts {
  private readonly deps: UnitAccountsDeps;
  private readonly accounts = new Map<UnitId, Account>();
  private readonly byUser = new Map<string, UnitId>();
  private readonly retries = new Set<ReturnType<typeof setTimeout>>();
  private stopped = false;

  constructor(deps: UnitAccountsDeps) {
    this.deps = deps;
  }

  /** Connects them all; one that fails never holds the others, nor ARCHIVE-9. */
  async start(): Promise<void> {
    await Promise.all([...this.deps.tokens].map(([unit, token]) => this.connect(unit, token)));
  }

  private async connect(unit: UnitId, token: string): Promise<void> {
    const { log, guildId } = this.deps;
    const name = `ARCHIVE-${String(unit)}`;
    const client = lightClient(unit);
    client.on(Events.Error, (err) => {
      log.warn({ err, unit }, "unit connection error");
    });
    for (const event of [Events.ShardDisconnect, Events.ShardReconnecting, Events.ShardResume, Events.ShardReady, Events.GuildDelete, Events.GuildCreate] as const) {
      client.on(event, () => {
        this.deps.onChange?.();
      });
    }
    const ready = new Promise<void>((resolve) => {
      client.once(Events.ClientReady, () => {
        resolve();
      });
    });
    try {
      await client.login(token);
      await ready;
    } catch (err) {
      await client.destroy();
      // Its token is wrong: trying again would change nothing.
      const wrong = (err as { code?: string }).code === DiscordjsErrorCodes.TokenInvalid;
      log.error({ err, unit }, `${name} could not connect${wrong ? ": its token is refused" : ""}`);
      if (!wrong && !this.stopped) {
        const timer = setTimeout(() => {
          this.retries.delete(timer);
          void this.connect(unit, token);
        }, RETRY_MS);
        this.retries.add(timer);
      }
      return;
    }
    if (this.stopped || !client.isReady()) {
      await client.destroy();
      return;
    }
    if (!client.guilds.cache.has(guildId)) log.warn({ unit }, `${name} is not on the server: invite it`);
    // Two tokens swapped in the .env: the Éclaireur would speak through the Mécano's account.
    if (!client.user.username.replace(/\D/g, "").endsWith(String(unit))) log.warn({ unit, username: client.user.username }, `ARCHIVE_${String(unit)}_TOKEN is another bot's: check the .env`);
    this.accounts.set(unit, { client, status: null, wanted: "free", changedAt: 0, timer: null });
    this.byUser.set(client.user.id, unit);
    this.show(unit, "free");
    log.info({ unit, user: client.user.tag }, "unit connected");
    this.deps.onChange?.();
    // Pictures take a few seconds to send: nobody waits for them.
    void this.dress(unit, client).catch((err: unknown) => {
      log.warn({ err, unit }, "unit profile not updated");
    });
  }

  /** Avatar, banner and bio, sent once per drawing: Discord limits how often they change. */
  private async dress(unit: UnitId, client: Client<true>): Promise<void> {
    const { db, siteUrl, log } = this.deps;
    const bio = unitBio(unit, siteUrl);
    const look = createHash("sha256").update(client.user.id).update(JSON.stringify([UNIT_LOOK, UNIT_SPRITES[unit], UNIT_COLORS])).update(bio).digest("hex").slice(0, 16);
    const key = `${LOOKS_KEY}_${String(unit)}`;
    if ((await readBotStateKey<{ look: string }>(db, key))?.look === look) return;
    await client.application.edit({ description: bio });
    await client.user.setAvatar(unitAvatarPng(unit));
    await client.user.setBanner(unitBannerPng(unit));
    await writeBotState(db, key, { look });
    log.info({ unit }, "unit profile updated");
  }

  private live(unit: UnitId): Client<true> | null {
    const client = this.accounts.get(unit)?.client;
    return client?.isReady() && client.guilds.cache.has(this.deps.guildId) ? client : null;
  }

  /** Connected, and on the server. */
  has(unit: UnitId): boolean {
    return this.live(unit) !== null;
  }

  connected(): UnitId[] {
    return UNIT_IDS.filter((unit) => this.has(unit));
  }

  idOf(unit: UnitId): string | null {
    return this.live(unit)?.user.id ?? null;
  }

  /** Whose account this is, connected or not at the moment. */
  unitOf(userId: string): UnitId | null {
    return this.byUser.get(userId) ?? null;
  }

  /** The connected accounts, by user ID. */
  directory(): Map<string, UnitId> {
    return new Map([...this.byUser].filter(([, unit]) => this.has(unit)));
  }

  /** Writes in a channel. Pings nobody but the author it replies to. Null when it couldn't. */
  async say(unit: UnitId, message: UnitMessage): Promise<string | null> {
    const client = this.live(unit);
    if (!client) return null;
    const flags = linkFlags(message.content);
    try {
      const sent = (await client.rest.post(Routes.channelMessages(message.channelId), {
        body: {
          content: message.content ?? "",
          allowed_mentions: { parse: [], replied_user: true },
          ...(flags ? { flags } : {}),
          ...(message.replyTo ? { message_reference: { message_id: message.replyTo, fail_if_not_exists: false } } : {}),
        },
        ...(message.files?.length ? { files: message.files } : {}),
      })) as { id: string };
      return sent.id;
    } catch (err) {
      this.deps.log.warn({ err, unit, channelId: message.channelId }, "unit could not speak");
      return null;
    }
  }

  async react(unit: UnitId, channelId: string, messageId: string, emoji: string): Promise<boolean> {
    const client = this.live(unit);
    if (!client) return false;
    try {
      await client.rest.put(Routes.channelMessageOwnReaction(channelId, messageId, encodeURIComponent(emoji)));
      return true;
    } catch (err) {
      this.deps.log.warn({ err, unit, channelId }, "unit could not react");
      return false;
    }
  }

  /** « ARCHIVE-5 écrit… » until the returned function is called. */
  typing(unit: UnitId, channelId: string, intervalMs = 8_000): () => void {
    const ping = () => void this.live(unit)?.rest.post(Routes.channelTyping(channelId)).catch(() => undefined);
    ping();
    const timer = setInterval(ping, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }

  /** The server seen by 7, to join voice through its account. */
  voiceSeat(): { guild: Guild; userId: string } | null {
    const client = this.live(7);
    const guild = client?.guilds.cache.get(this.deps.guildId);
    return client && guild ? { guild, userId: client.user.id } : null;
  }

  /** Its Discord status, sent at most every 5 s: the last one asked for wins. */
  show(unit: UnitId, status: UnitStatus): void {
    const account = this.accounts.get(unit);
    if (!account) return;
    account.wanted = status;
    if (account.timer || account.status === status) return;
    const apply = () => {
      account.timer = null;
      if (account.status === account.wanted || !account.client.isReady()) return;
      account.status = account.wanted;
      account.changedAt = Date.now();
      account.client.user.setPresence({ status: STATUS[account.wanted], activities: [{ type: ActivityType.Custom, name: "custom", state: UNIT_NAMES[unit] }] });
    };
    const wait = account.changedAt + STATUS_EVERY_MS - Date.now();
    if (wait <= 0) apply();
    else account.timer = setTimeout(apply, wait);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const timer of this.retries) clearTimeout(timer);
    await Promise.all(
      [...this.accounts.values()].map(async ({ client, timer }) => {
        if (timer) clearTimeout(timer);
        await client.destroy();
      }),
    );
  }
}
