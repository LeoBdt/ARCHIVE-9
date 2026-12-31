import { ChannelType, type Guild } from "discord.js";
import { writeBotState, type Database } from "@archive-9/db";
import type { Logger } from "../logger.ts";

export interface VoiceRoom {
  channelId: string;
  members: string[];
}

/** Every voice channel with the people in it, bots left out. In a fixed order, so that two equal rooms compare equal. */
export function roomsOf(guild: Guild): VoiceRoom[] {
  return [...guild.channels.cache.values()]
    .filter((c) => c.type === ChannelType.GuildVoice)
    .map((c) => ({ channelId: c.id, members: guild.voiceStates.cache.filter((v) => v.channelId === c.id && v.member?.user.bot !== true).map((v) => v.id).sort() }))
    .sort((a, b) => a.channelId.localeCompare(b.channelId));
}

/** Tells the site who is in voice: who may see which channel is the site's to decide. */
export class VoiceRooms {
  private last = "";
  private queue: Promise<void> = Promise.resolve();

  private readonly db: Database;
  private readonly log: Pick<Logger, "warn">;

  constructor(db: Database, log: Pick<Logger, "warn">) {
    this.db = db;
    this.log = log;
  }

  /** Writes only when someone came, left or moved: a mute or a camera changes nothing. */
  publish(guild: Guild): Promise<void> {
    const rooms = roomsOf(guild);
    const now = JSON.stringify(rooms);
    if (now === this.last) return this.queue;
    this.last = now;
    this.queue = this.queue
      .then(() => writeBotState(this.db, "voice_rooms", rooms))
      .catch((err: unknown) => {
        this.last = "";
        this.log.warn({ err }, "voice rooms not written");
      });
    return this.queue;
  }
}
