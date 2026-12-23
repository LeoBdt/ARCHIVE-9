import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { INITIAL_SELF_STATE, plainWelcome, writeWelcome, type AiRuntime, type UsageRecord, type WelcomeGuest } from "@archive-9/ai";
import { FRESH_CONNECTION_MS, pickVoiceChannel, sampleFragments, speakable, spokenName, toDiscordPcm, WelcomeQueue, type VoiceChannelInfo } from "@archive-9/core";
import { budgetSpent, currentSelfState, recordEvent, writeBotState, memberContexts, recordAiUsage, recordDecision, recordWelcomes, unitMethod, welcomeFragments, welcomeMemory, welcomeSkips, type Database } from "@archive-9/db";
import { AudioPlayerStatus, createAudioPlayer, createAudioResource, entersState, getVoiceConnection, joinVoiceChannel, StreamType, VoiceConnectionStatus, type VoiceConnection } from "@discordjs/voice";
import { ChannelType, GatewayOpcodes, PermissionFlagsBits, type Client, type Guild, type GuildMember, type VoiceChannel, type VoiceState } from "discord.js";
import type { Logger } from "../logger.ts";
import type { SettingsStore } from "../settings.ts";
import type { Speech } from "./speech.ts";

export interface VoiceDeps {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  settings: SettingsStore;
  guildId: string;
  selfId: string;
  /** ARCHIVE-7's account when it is connected: it sits in voice, ARCHIVE-9 keeps watching who comes. */
  crier?: () => { guild: Guild; userId: string } | null;
  /** Told when it sits in a channel, or no longer. */
  onSeat?: (seated: boolean) => void;
  timezone: string;
  version: string;
  speech: Speech;
}

const DAY_MS = 24 * 60 * 60_000;
/** People moving one by one: it waits for the crowd to settle before following. */
const SETTLE_MS = 3_000;
/** Put out of voice or cut off: it comes back after this. */
const REJOIN_MS = 5_000;
/** Couldn't connect: it tries again after these, a little longer each time. */
const RETRY_MS = [15_000, 30_000, 60_000, 120_000];
const FRAGMENTS_PER_GUEST = 5;
/** Once all of someone's fragments were read, it comes back to those read at least this long ago. */
const REREAD_AFTER_MS = 7 * DAY_MS;
/** A voice that fails gets one more try after this; then the welcome is given up. */
const SPEECH_RETRY_MS = 1_500;

/** Why it left, as the journal says it. */
const LEAVE_REASONS = {
  shutdown: "arrêt du bot",
  "put out": "sorti par quelqu'un",
  "connection lost": "connexion perdue",
  "nobody left": "plus personne",
  "turned off": "présence vocale coupée",
  "could not connect": "connexion impossible",
  disconnected: "déconnecté",
} as const;

/**
 * Its presence in voice: it sits where most people are, follows them, leaves when nobody
 * is left, comes back when put out, and welcomes everyone who arrives out loud, one after
 * the other. Deafened: it hears nothing.
 */
export class VoicePresence {
  private readonly deps: VoiceDeps;
  private readonly queue = new WelcomeQueue();
  private readonly player = createAudioPlayer();
  /** When each person connected to voice, seen live. */
  private readonly connectedAt = new Map<string, number>();
  private client: Client | null = null;
  private connection: VoiceConnection | null = null;
  private current: string | null = null;
  /** Who sits in voice: 7 when its account was connected as it joined, ARCHIVE-9 otherwise. */
  private seatId: string;
  /** Whom it welcomes right now. */
  private speaking: string | null = null;
  /** The server as that account sees it: its own link to Discord's voice. */
  private seat: Guild | null = null;
  private moving = false;
  private failures = 0;
  private retryAt = 0;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private welcomeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(deps: VoiceDeps) {
    this.deps = deps;
    this.seatId = deps.selfId;
    // An error event nobody listens to would bring the whole bot down.
    this.player.on("error", (err) => {
      deps.log.warn({ err }, "voice player error");
    });
  }

  start(client: Client): void {
    this.client = client;
    this.settle(0);
  }

  /** Settings may have changed, or the connection died quietly: checked every 30 s. */
  refresh(): void {
    this.settle(0);
  }

  onVoiceState(before: VoiceState, after: VoiceState): void {
    if (after.guild.id !== this.deps.guildId) return;
    const id = after.id;
    const now = Date.now();
    if (id === this.seatId) {
      this.onSelf(after.channelId);
      return;
    }
    if (after.member?.user.bot ?? before.member?.user.bot) return;
    const was = before.channelId;
    const is = after.channelId;
    if (was === is) return;
    if (!was) this.connectedAt.set(id, now);
    if (!is) this.connectedAt.delete(id);
    if (was && was === this.current) this.queue.leave(id);
    // The room's count changed; an arrival it plans for is published there.
    if (this.current && (was === this.current || is === this.current)) this.publish();
    if (is && is === this.current && !this.moving) {
      this.queue.arrive(id, now);
      this.plan();
    }
    this.settle();
  }

  stop(): void {
    clearTimeout(this.settleTimer);
    clearTimeout(this.welcomeTimer);
    this.leave("shutdown");
  }

  private guild(): Guild | undefined {
    return this.client?.guilds.cache.get(this.deps.guildId);
  }

  private enabled(): boolean {
    const s = this.deps.settings.value;
    return s.voicePresence && !s.paused && s.spontaneity > 0;
  }

  /** Its own voice state: put out of voice by someone, or dragged elsewhere. */
  private onSelf(channelId: string | null): void {
    if (!this.current || this.moving) return;
    if (channelId === null) {
      this.deps.log.info({ channelId: this.current }, "put out of voice, coming back");
      this.leave("put out");
      this.settle(REJOIN_MS);
    } else if (channelId !== this.current) {
      this.current = channelId;
      this.queue.clear();
      this.settle();
    }
  }

  private settle(delay = SETTLE_MS): void {
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.evaluate().catch((err: unknown) => {
        this.deps.log.warn({ err }, "voice presence failed");
      });
    }, delay);
  }

  private async evaluate(): Promise<void> {
    if (this.moving) {
      this.settle();
      return;
    }
    const guild = this.guild();
    if (!guild) return;
    if (this.current && this.lost(guild)) {
      this.deps.log.warn({ channelId: this.current, status: this.connection?.state.status ?? null }, "voice connection lost, rejoining");
      this.leave("connection lost");
    }
    this.clearStrays(guild);
    const target = this.enabled() ? pickVoiceChannel(voiceChannels(guild), this.current) : null;
    if (target === this.current) return;
    if (!target) {
      this.leave(this.enabled() ? "nobody left" : "turned off");
      return;
    }
    const wait = this.retryAt - Date.now();
    if (wait > 0) {
      this.settle(wait);
      return;
    }
    await this.join(guild, target);
  }

  /**
   * A restart cut short, or a connection that died, leaves an account shown in voice with
   * nothing behind it, sometimes alone with other bots: that account leaves.
   */
  private clearStrays(guild: Guild): void {
    const crier = this.deps.crier?.() ?? null;
    for (const seat of [{ guild, userId: this.deps.selfId }, ...(crier ? [crier] : [])]) {
      if (this.current && seat.userId === this.seatId) continue;
      const channelId = guild.voiceStates.cache.get(seat.userId)?.channelId;
      if (!channelId) continue;
      seat.guild.shard.send({ op: GatewayOpcodes.VoiceStateUpdate, d: { guild_id: guild.id, channel_id: null, self_mute: false, self_deaf: false } });
      this.deps.log.info({ channelId, userId: seat.userId }, "left in voice with no connection, taken out");
    }
  }

  /** Its connection died, or Discord no longer has it in voice. */
  private lost(guild: Guild): boolean {
    const status = this.connection?.state.status;
    if (!status || status === VoiceConnectionStatus.Destroyed || status === VoiceConnectionStatus.Disconnected) return true;
    return status === VoiceConnectionStatus.Ready && !guild.voiceStates.cache.get(this.seatId)?.channelId;
  }

  private async join(guild: Guild, channelId: string): Promise<void> {
    const channel = guild.channels.cache.get(channelId);
    if (channel?.type !== ChannelType.GuildVoice) return;
    this.moving = true;
    this.current = channelId;
    this.queue.clear();
    try {
      // A connection left over from before would swallow the new one.
      if (!this.connection) getVoiceConnection(guild.id)?.destroy();
      if (!this.connection) {
        // After a failed try, ARCHIVE-9 goes itself.
        const crier = this.failures === 0 ? (this.deps.crier?.() ?? null) : null;
        this.seatId = crier?.userId ?? this.deps.selfId;
        this.seat = crier?.guild ?? guild;
      }
      const connection = joinVoiceChannel({ channelId, guildId: guild.id, adapterCreator: (this.seat ?? guild).voiceAdapterCreator, selfDeaf: true, selfMute: false });
      if (connection !== this.connection) {
        this.connection = connection;
        connection.subscribe(this.player);
        this.watch(connection);
      }
      await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
    } catch (err) {
      const wait = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)] ?? 120_000;
      this.failures++;
      this.retryAt = Date.now() + wait;
      this.deps.log.warn({ err, channelId, retryInMs: wait }, "could not join voice");
      this.moving = false;
      this.leave("could not connect");
      this.settle(wait);
      return;
    }
    this.failures = 0;
    this.retryAt = 0;
    this.moving = false;
    // Someone who just connected brought it here: welcome them. The others were already talking.
    const now = Date.now();
    for (const member of channel.members.values()) {
      const since = this.connectedAt.get(member.id);
      if (!member.user.bot && since !== undefined && now - since < FRESH_CONNECTION_MS) this.queue.arrive(member.id, since);
    }
    const humans = channel.members.filter((m) => !m.user.bot).size;
    this.deps.log.info({ channelId, humans }, "joined voice");
    this.journal(`Je rejoins 🔊 ${channel.name}`, { channelId, channel: channel.name, humans });
    this.plan();
  }

  /** Moved by Discord: a few seconds to reconnect. Cut off: it comes back. */
  private watch(connection: VoiceConnection): void {
    const { log } = this.deps;
    connection.on("error", (err) => {
      log.warn({ err }, "voice connection error");
    });
    connection.on("stateChange", (before, after) => {
      if (before.status !== after.status) log.debug({ from: before.status, to: after.status }, "voice connection state");
    });
    connection.on(VoiceConnectionStatus.Disconnected, () => {
      Promise.race([entersState(connection, VoiceConnectionStatus.Signalling, 5_000), entersState(connection, VoiceConnectionStatus.Connecting, 5_000)]).catch(() => {
        if (this.connection !== connection) return;
        log.info({ channelId: this.current }, "voice connection dropped, coming back");
        this.leave("disconnected");
        this.settle(REJOIN_MS);
      });
    });
  }

  private leave(reason: keyof typeof LEAVE_REASONS): void {
    clearTimeout(this.welcomeTimer);
    const left = this.current;
    this.queue.clear();
    this.current = null;
    this.speaking = null;
    this.player.stop(true);
    const connection = this.connection;
    this.connection = null;
    if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
    this.publish();
    if (left) {
      this.deps.log.info({ channelId: left, reason }, "left voice");
      this.journal(`Je quitte le vocal : ${LEAVE_REASONS[reason]}`, { channelId: left, reason });
    }
  }

  private journal(summary: string, data: Record<string, unknown>): void {
    recordEvent(this.deps.db, { kind: "voice", summary, data }).catch((err: unknown) => {
      this.deps.log.warn({ err }, "voice event not journaled");
    });
  }

  /** Where it sits and who waits for a welcome, for « En attente ». */
  private publish(): void {
    this.deps.onSeat?.(this.current !== null);
    const channel = this.current ? this.guild()?.channels.cache.get(this.current) : undefined;
    const state = {
      channelId: this.current,
      channel: channel && "name" in channel ? channel.name : null,
      people: channel?.type === ChannelType.GuildVoice ? channel.members.filter((m) => !m.user.bot).size : 0,
      speaking: this.speaking,
      waiting: this.queue.snapshot().map((p) => ({ memberId: p.id, since: new Date(p.at).toISOString() })),
    };
    writeBotState(this.deps.db, "voice", state).catch((err: unknown) => {
      this.deps.log.warn({ err }, "voice state not published");
    });
  }

  /** Welcomes whoever's turn it is, or comes back when it will be. */
  private plan(): void {
    clearTimeout(this.welcomeTimer);
    this.publish();
    if (!this.current) return;
    if (this.moving || this.connection?.state.status !== VoiceConnectionStatus.Ready) {
      this.welcomeTimer = setTimeout(() => {
        this.plan();
      }, 1_000);
      return;
    }
    const now = Date.now();
    const step = this.queue.next(now);
    if (!step) return;
    if ("at" in step) {
      this.welcomeTimer = setTimeout(() => {
        this.plan();
      }, step.at - now);
      return;
    }
    this.speaking = step.guest;
    this.publish();
    void this.welcome(step.guest).then(() => {
      this.speaking = null;
      this.queue.done(Date.now());
      this.plan();
    });
  }

  /** One person's welcome: written, spoken, then logged in the journal. */
  private async welcome(id: string): Promise<void> {
    const { db, ai, log } = this.deps;
    const guild = this.guild();
    const channel = this.current ? guild?.channels.cache.get(this.current) : undefined;
    if (!guild || channel?.type !== ChannelType.GuildVoice || !this.enabled()) return;
    const member = channel.members.get(id);
    if (!member || member.user.bot) return;
    const runId = randomUUID();
    try {
      const now = Date.now();
      // Gone from the archive: it doesn't talk to them anymore.
      if ((await welcomeSkips(db, [id])).has(id)) return;
      const budgets = this.deps.settings.budgets();
      const name = spokenName(member.displayName, member.user.username);
      // No voice left today: nothing worth writing either.
      if (await budgetSpent(db, "voice", budgets.voice)) {
        await recordDecision(db, {
          runId,
          messageId: `voice:${runId}`,
          channelId: channel.id,
          channelName: `🔊 ${channel.name}`,
          guildId: guild.id,
          authorId: id,
          outcome: "silent",
          reason: `${name} arrive en vocal, mais le budget de la voix est atteint`,
          addressed: false,
          content: null,
          details: { context: [`budget de la voix atteint : ${budgets.voice.toFixed(2)} $ sur 24 h`] },
        }).catch((err: unknown) => {
          log.warn({ err }, "could not record voice welcome decision");
        });
        return;
      }
      const people = [...channel.members.values()].filter((m) => !m.user.bot);
      const readable = await welcomeFragments(db, [id], sharedChannelIds(guild, people));
      // New ones first; once all were read, those read long enough ago, to ask how it went.
      const unread = readable.filter((f) => f.readAt === null);
      const fragments = unread.length ? unread : readable.filter((f) => f.readAt && now - f.readAt.getTime() >= REREAD_AFTER_MS);
      const context = (await memberContexts(db, [id])).get(id);
      const memory = await welcomeMemory(db, id, new Date(now));
      const guest: WelcomeGuest = {
        id,
        name,
        affinity: context?.affinity ?? null,
        feeling: context?.feeling ?? null,
        fragments: sampleFragments(fragments, FRAGMENTS_PER_GUEST),
      };
      // The text counts as a reply.
      const overBudget = await budgetSpent(db, "reply", budgets.reply);
      const outcome = await writeWelcome(
        ai,
        {
          now: new Date(),
          timezone: this.deps.timezone,
          channelName: channel.name,
          guest,
          present: people.filter((m) => m.id !== id).map((m) => spokenName(m.displayName, m.user.username)),
          mood: (await currentSelfState(db, INITIAL_SELF_STATE)).mood,
          visits: { lately: memory.lately, lastAt: memory.lastAt },
          previous: memory.recent,
          toGuest: memory.toGuest,
          throughCrier: this.seatId !== this.deps.selfId,
          method: await unitMethod(db, 7),
        },
        { freeOnly: overBudget },
      );
      await this.saveUsage(runId, outcome.usage, "vocal : accueil");
      const said = speakable(outcome.said ?? plainWelcome(guest.name, memory.recent));
      // Still the right place, still wanted, and they're still here, a few seconds later.
      if (this.current !== channel.id || !this.enabled() || !channel.members.has(id)) return;
      let spoken = await this.deps.speech.say(said);
      await this.saveUsage(runId, spoken.usage, "vocal : voix");
      // One more try right away, same voice. After that it's given up: no welcome later.
      const retried = !spoken.audio;
      if (retried) {
        await new Promise((resolve) => setTimeout(resolve, SPEECH_RETRY_MS));
        if (this.current !== channel.id || !this.enabled() || !channel.members.has(id)) return;
        spoken = await this.deps.speech.say(said);
        await this.saveUsage(runId, spoken.usage, "vocal : voix, 2e essai");
      }
      if (spoken.audio && this.current === channel.id) await this.play(spoken.audio);

      const read = outcome.refs.flatMap((ref) => fragments.filter((f) => f.ref === ref))[0];
      if (spoken.audio) {
        await recordWelcomes(db, [{ memberId: id, factRef: read?.ref ?? null, said }]).catch((err: unknown) => {
          log.warn({ err }, "could not record voice welcome");
        });
      }
      const why = read
        ? [read.readAt ? `fragment repris : #${read.ref} · ${read.content}` : `fragment lu : #${read.ref} · ${read.content}`]
        : readable.length === 0
          ? ["aucun fragment lu : rien de lisible devant tout le salon"]
          : fragments.length === 0
            ? ["aucun fragment lu : tous déjà lus il y a moins d'une semaine"]
            : [`aucun fragment lu : ${String(guest.fragments.length)} proposés, aucun retenu`];
      const visit = memory.lastAt === null ? "premier accueil en vocal" : memory.lately > 0 ? `${String(memory.lately + 1)}e passage en 12 h` : null;
      await recordDecision(db, {
        runId,
        messageId: `voice:${runId}`,
        channelId: channel.id,
        channelName: `🔊 ${channel.name}`,
        guildId: guild.id,
        authorId: id,
        outcome: spoken.audio ? "replied" : "silent",
        reason: spoken.audio ? `${guest.name} arrive en vocal` : `${guest.name} arrive en vocal, mais pas de voix`,
        addressed: false,
        content: null,
        details: {
          sent: spoken.audio ? said : null,
          context: [
            ...why,
            ...(visit ? [visit] : []),
            ...(outcome.ideas.length ? [`pistes : ${outcome.ideas.join(", ")}`] : []),
            ...(spoken.audio ? [`voix : ${this.deps.speech.model}${retried ? ", au 2e essai" : ""}`] : [`pas de voix après 2 essais : ${spoken.error}`, `texte prévu : ${said}`]),
            ...(overBudget ? ["budget des réponses atteint : texte par un modèle gratuit"] : []),
            ...(outcome.said ? [] : ["aucun modèle disponible : accueil tout fait", ...outcome.skipped.map((s) => `sauté : ${s}`)]),
          ],
          people: context ? [{ id, name: guest.name, affinity: context.affinity, trust: context.trust, feeling: context.feeling }] : [],
        },
      }).catch((err: unknown) => {
        log.warn({ err }, "could not record voice welcome decision");
      });
      log.info({ channelId: channel.id, fragments: fragments.length, read: Boolean(read), voice: spoken.audio ? this.deps.speech.model : null, model: outcome.ref?.id ?? null }, "welcomed in voice");
    } catch (err) {
      log.warn({ err, runId }, "voice welcome failed");
    }
  }

  /** Plays the speech and waits until it's said. */
  private async play(audio: { rate: number; channels: number; samples: Int16Array }): Promise<void> {
    const pcm = toDiscordPcm(audio.samples, audio.rate, audio.channels);
    this.player.play(createAudioResource(Readable.from([Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)]), { inputType: StreamType.Raw }));
    await entersState(this.player, AudioPlayerStatus.Playing, 5_000);
    await entersState(this.player, AudioPlayerStatus.Idle, 60_000).catch(() => undefined);
  }

  private async saveUsage(runId: string, usage: UsageRecord[], detail: string | null): Promise<void> {
    await recordAiUsage(
      this.deps.db,
      usage.map((u) => ({ ...u, runId, detail: u.status === "ok" ? detail : null, version: this.deps.version })),
    ).catch((err: unknown) => {
      this.deps.log.warn({ err }, "could not record voice usage");
    });
  }
}

/** Voice channels with their humans, in the server's order. Stage channels and the AFK channel are left out. */
export function voiceChannels(guild: Guild): VoiceChannelInfo[] {
  return [...guild.channels.cache.values()]
    .filter((c): c is VoiceChannel => c.type === ChannelType.GuildVoice)
    .sort((a, b) => a.rawPosition - b.rawPosition)
    .map((c) => ({
      id: c.id,
      humans: c.members.filter((m: GuildMember) => !m.user.bot).size,
      joinable: c.id !== guild.afkChannelId && c.joinable && c.speakable,
    }));
}

/** Channels everyone in the room can read, and their open threads: the only places a fragment it reads aloud may come from. */
export function sharedChannelIds(guild: Guild, people: GuildMember[]): string[] {
  const all = [...guild.channels.cache.values()];
  const open = new Set(all.filter((c) => !c.isThread() && people.every((m) => c.permissionsFor(m).has(PermissionFlagsBits.ViewChannel))).map((c) => c.id));
  for (const c of all) {
    if (c.isThread() && c.type !== ChannelType.PrivateThread && c.parentId && open.has(c.parentId)) open.add(c.id);
  }
  return [...open];
}
