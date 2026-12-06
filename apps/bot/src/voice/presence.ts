import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { INITIAL_SELF_STATE, plainWelcome, writeWelcome, type AiRuntime, type UsageRecord, type WelcomeGuest } from "@archive-9/ai";
import { FRESH_CONNECTION_MS, MAX_NAMED_GUESTS, pickVoiceChannel, readWav, RETURN_GRACE_MS, sampleFragments, speakable, spokenName, toDiscordPcm, WelcomeQueue, type VoiceChannelInfo } from "@archive-9/core";
import {
  aiCostSince,
  currentSelfState,
  memberContexts,
  recordAiUsage,
  recordDecision,
  recordWelcomes,
  welcomedSince,
  welcomeFragments,
  welcomeLimits,
  type Database,
  type WelcomeFragment,
} from "@archive-9/db";
import { AudioPlayerStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel, StreamType, VoiceConnectionStatus, type VoiceConnection } from "@discordjs/voice";
import { ChannelType, type Client, type Guild, type GuildMember, type VoiceChannel, type VoiceState } from "discord.js";
import type { Logger } from "../logger.ts";
import type { SettingsStore } from "../settings.ts";

export interface VoiceDeps {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  settings: SettingsStore;
  guildId: string;
  selfId: string;
  timezone: string;
  version: string;
  /** The Piper service, e.g. `http://piper:5000`. */
  piperUrl: string;
  replyDailyBudgetUsd: number;
}

const DAY_MS = 24 * 60 * 60_000;
/** People moving one by one: it waits for the crowd to settle before following. */
const SETTLE_MS = 3_000;
/** Kicked out by someone: it stays away this long. */
const KICKED_PAUSE_MS = 10 * 60_000;
const FAILED_PAUSE_MS = 5 * 60_000;
const FRAGMENTS_PER_GUEST = 5;

/**
 * Its presence in voice: it sits where most people are, follows them, leaves when nobody
 * is left, and welcomes who arrives out loud. Deafened: it hears nothing.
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
  private moving = false;
  private awayUntil = 0;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private welcomeTimer: ReturnType<typeof setTimeout> | undefined;
  /** Its last welcomes in this channel, so the next one takes another shape. */
  private previous: string[] = [];

  constructor(deps: VoiceDeps) {
    this.deps = deps;
  }

  /** Those already in voice at start-up were there before it: no welcome for them. */
  start(client: Client): void {
    this.client = client;
    const guild = this.guild();
    if (!guild) return;
    const now = Date.now();
    for (const state of guild.voiceStates.cache.values()) {
      if (state.channelId && state.id !== this.deps.selfId) this.queue.seen([state.id], now);
    }
    this.settle(0);
  }

  /** Settings may have changed, or a pause ended. */
  refresh(): void {
    this.settle(0);
  }

  onVoiceState(before: VoiceState, after: VoiceState): void {
    if (after.guild.id !== this.deps.guildId) return;
    const id = after.id;
    const now = Date.now();
    if (id === this.deps.selfId) {
      // Dragged somewhere else by someone: it starts from there.
      if (after.channelId && this.current && after.channelId !== this.current) {
        this.current = after.channelId;
        this.queue.clear();
        this.previous = [];
        this.settle();
      }
      return;
    }
    if (after.member?.user.bot ?? before.member?.user.bot) return;
    const was = before.channelId;
    const is = after.channelId;
    if (was === is) return;
    if (!was) this.connectedAt.set(id, now);
    if (!is) this.connectedAt.delete(id);
    if (was && (!is || was === this.current)) this.queue.leave(id, now);
    if (is && is === this.current && !this.moving) {
      this.queue.arrive(id, now);
      this.plan();
    }
    this.settle();
  }

  stop(): void {
    clearTimeout(this.settleTimer);
    clearTimeout(this.welcomeTimer);
    this.disconnect("shutdown");
  }

  private guild(): Guild | undefined {
    return this.client?.guilds.cache.get(this.deps.guildId);
  }

  private enabled(): boolean {
    const s = this.deps.settings.value;
    return s.voicePresence && !s.paused && s.spontaneity > 0 && Date.now() >= this.awayUntil;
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
    const target = this.enabled() ? pickVoiceChannel(voiceChannels(guild), this.current) : null;
    if (target === this.current) return;
    if (target) await this.join(guild, target);
    else this.disconnect(this.enabled() ? "nobody left" : "turned off");
  }

  private async join(guild: Guild, channelId: string): Promise<void> {
    const channel = guild.channels.cache.get(channelId);
    if (channel?.type !== ChannelType.GuildVoice) return;
    this.moving = true;
    this.current = channelId;
    this.queue.clear();
    this.previous = [];
    try {
      const connection = joinVoiceChannel({ channelId, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator, selfDeaf: true, selfMute: false });
      if (connection !== this.connection) {
        this.connection = connection;
        connection.subscribe(this.player);
        this.watch(connection);
      }
      await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
    } catch (err) {
      this.deps.log.warn({ err, channelId }, "could not join voice");
      this.awayUntil = Date.now() + FAILED_PAUSE_MS;
      this.moving = false;
      this.disconnect("could not connect");
      return;
    }
    this.moving = false;
    // Someone who just connected brought it here: welcome them. The others were already talking.
    const now = Date.now();
    for (const member of channel.members.values()) {
      if (member.user.bot) continue;
      const since = this.connectedAt.get(member.id);
      if (since !== undefined && now - since < FRESH_CONNECTION_MS) this.queue.arrive(member.id, since);
      else this.queue.seen([member.id], now);
    }
    this.deps.log.info({ channelId, humans: channel.members.filter((m) => !m.user.bot).size }, "joined voice");
    this.plan();
  }

  /** Moved or kicked: a few seconds to reconnect, otherwise it's over for a while. */
  private watch(connection: VoiceConnection): void {
    connection.on(VoiceConnectionStatus.Disconnected, () => {
      Promise.race([entersState(connection, VoiceConnectionStatus.Signalling, 5_000), entersState(connection, VoiceConnectionStatus.Connecting, 5_000)]).catch(() => {
        if (this.connection !== connection) return;
        this.awayUntil = Date.now() + KICKED_PAUSE_MS;
        this.disconnect("disconnected");
      });
    });
  }

  private disconnect(reason: string): void {
    clearTimeout(this.welcomeTimer);
    const left = this.current;
    if (left) {
      const channel = this.guild()?.channels.cache.get(left);
      if (channel?.isVoiceBased()) this.queue.seen(channel.members.filter((m) => !m.user.bot).keys(), Date.now());
    }
    this.queue.clear();
    this.current = null;
    this.previous = [];
    this.player.stop(true);
    const connection = this.connection;
    this.connection = null;
    if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
    if (left) this.deps.log.info({ channelId: left, reason }, "left voice");
  }

  /** Welcomes whoever's turn it is, or comes back when it will be. */
  private plan(): void {
    clearTimeout(this.welcomeTimer);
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
    void this.welcome(step.guests).then((spoke) => {
      this.queue.done(Date.now(), spoke);
      this.plan();
    });
  }

  /** One welcome for everyone arriving together. True when it spoke. */
  private async welcome(ids: string[]): Promise<boolean> {
    const { db, ai, log } = this.deps;
    const guild = this.guild();
    const channel = this.current ? guild?.channels.cache.get(this.current) : undefined;
    if (!guild || channel?.type !== ChannelType.GuildVoice || !this.enabled()) return false;
    const runId = randomUUID();
    try {
      const now = Date.now();
      const here = ids.flatMap((id) => {
        const member = channel.members.get(id);
        return member ? [member] : [];
      });
      // A restart forgets who it saw: the welcomes it gave say it.
      const recent = await welcomedSince(db, here.map((m) => m.id), new Date(now - RETURN_GRACE_MS));
      const limits = await welcomeLimits(db, here.map((m) => m.id));
      const guests = here.filter((m) => !recent.has(m.id) && !limits.skip.has(m.id));
      if (guests.length === 0) return false;

      const crowd = guests.length > MAX_NAMED_GUESTS;
      const known = crowd ? [] : guests.filter((m) => !limits.plain.has(m.id)).map((m) => m.id);
      const fragments = await welcomeFragments(db, known, publicChannelIds(guild, this.deps.settings));
      const contexts = await memberContexts(db, known);
      const input: WelcomeGuest[] = guests.map((m) => {
        const context = known.includes(m.id) ? contexts.get(m.id) : undefined;
        return {
          id: m.id,
          name: spokenName(m.displayName, m.user.username),
          affinity: context?.affinity ?? null,
          feeling: context?.feeling ?? null,
          fragments: sampleFragments(
            fragments.filter((f) => f.memberId === m.id),
            FRAGMENTS_PER_GUEST,
          ),
        };
      });
      const overBudget = (await aiCostSince(db, ["reply"], new Date(now - DAY_MS))) >= this.deps.replyDailyBudgetUsd;
      const outcome = await writeWelcome(
        ai,
        {
          now: new Date(),
          timezone: this.deps.timezone,
          channelName: channel.name,
          guests: input,
          present: channel.members.filter((m) => !m.user.bot && !guests.some((g) => g.id === m.id)).map((m) => spokenName(m.displayName, m.user.username)),
          mood: (await currentSelfState(db, INITIAL_SELF_STATE)).mood,
          previous: this.previous,
        },
        { freeOnly: overBudget },
      );
      await this.saveUsage(runId, outcome.usage, "vocal : accueil");
      const said = outcome.said ?? plainWelcome(input.map((g) => g.name));
      // Still the right place and still wanted, a few seconds later.
      if (this.current !== channel.id || !this.enabled()) return false;
      await this.say(said);
      this.previous = [said, ...this.previous].slice(0, 3);

      const read = readFragments(outcome.refs, fragments);
      await recordWelcomes(
        db,
        guests.map((m) => ({ memberId: m.id, factRef: read.find((f) => f.memberId === m.id)?.ref ?? null })),
      ).catch((err: unknown) => {
        log.warn({ err }, "could not record voice welcomes");
      });
      await recordDecision(db, {
        runId,
        messageId: `voice:${runId}`,
        channelId: channel.id,
        channelName: `🔊 ${channel.name}`,
        guildId: guild.id,
        authorId: guests[0]?.id ?? "",
        outcome: "replied",
        reason: guests.length === 1 ? `${input[0]?.name ?? "quelqu'un"} arrive en vocal` : `${String(guests.length)} personnes arrivent en vocal`,
        addressed: false,
        content: null,
        details: {
          sent: said,
          context: [
            ...read.map((f) => `fragment lu : #${f.ref} · ${f.content}`),
            ...(read.length === 0 ? ["aucun fragment lu : accueil simple"] : []),
            ...(overBudget ? ["budget du jour atteint : modèles gratuits seulement"] : []),
            ...(outcome.said ? [] : ["aucun modèle disponible : accueil tout fait", ...outcome.skipped.map((s) => `sauté : ${s}`)]),
          ],
          people: known.map((id) => {
            const c = contexts.get(id);
            return { id, name: input.find((g) => g.id === id)?.name ?? id, affinity: c?.affinity ?? null, trust: c?.trust ?? null, feeling: c?.feeling ?? null };
          }),
        },
      }).catch((err: unknown) => {
        log.warn({ err }, "could not record voice welcome decision");
      });
      log.info({ channelId: channel.id, guests: guests.length, fragments: read.length, model: outcome.ref?.id ?? null }, "welcomed in voice");
      return true;
    } catch (err) {
      log.warn({ err, runId }, "voice welcome failed");
      return false;
    }
  }

  /** Speaks with Piper and waits until it's said. */
  private async say(text: string): Promise<void> {
    const sentence = speakable(text);
    if (!sentence) return;
    const response = await fetch(this.deps.piperUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: sentence }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`piper ${String(response.status)}`);
    const wav = readWav(new Uint8Array(await response.arrayBuffer()));
    const pcm = toDiscordPcm(wav.samples, wav.rate, wav.channels);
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

/** Public channels as the site sees them, and their open threads: the only places a fragment it reads may come from. */
function publicChannelIds(guild: Guild, settings: SettingsStore): string[] {
  const open = settings.value.channelDirectory.filter((c) => c.isPublic).map((c) => c.id);
  const threads = [...guild.channels.cache.values()].filter((c) => c.type === ChannelType.PublicThread && c.parentId !== null && open.includes(c.parentId)).map((c) => c.id);
  return [...open, ...threads];
}

/** One fragment per person at most, among those it was offered. */
function readFragments(refs: string[], offered: WelcomeFragment[]): WelcomeFragment[] {
  const read: WelcomeFragment[] = [];
  for (const ref of refs) {
    const fragment = offered.find((f) => f.ref === ref);
    if (fragment && !read.some((f) => f.memberId === fragment.memberId)) read.push(fragment);
  }
  return read;
}
