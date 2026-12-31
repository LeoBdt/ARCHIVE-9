import { PermissionFlagsBits, type Guild } from "discord.js";
import { optedOutIds, writeBotState, type Database } from "@archive-9/db";
import type { Logger } from "../logger.ts";

export interface VoiceRoom {
  channelId: string;
  members: string[];
}

/** Said again this often while someone is there: the site believes it for three times as long (VOICE_FRESH_MS), then takes the bot for gone. */
export const BEAT_MS = 60_000;

/** The voice channels everyone may see, stages included, with the people in them, bots left out. In a fixed order, so that two equal rooms compare equal. */
export function roomsOf(guild: Guild): VoiceRoom[] {
  return [...guild.channels.cache.values()]
    .filter((c) => c.isVoiceBased() && c.permissionsFor(guild.roles.everyone).has(PermissionFlagsBits.ViewChannel))
    .map((c) => ({ channelId: c.id, members: guild.voiceStates.cache.filter((v) => v.channelId === c.id && v.member?.user.bot !== true).map((v) => v.id).sort() }))
    .sort((a, b) => a.channelId.localeCompare(b.channelId));
}

/** Tells the site who is in voice, but for those who left the archive. */
export class VoiceRooms {
  private last = "";
  private stopped = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly db: Database;
  private readonly log: Pick<Logger, "warn">;

  constructor(db: Database, log: Pick<Logger, "warn">) {
    this.db = db;
    this.log = log;
  }

  /** Writes when someone came, left or moved: a mute or a camera changes nothing. `beat`: says it again if someone is there. */
  publish(guild: Guild, beat = false): Promise<void> {
    return this.next(async () => {
      if (this.stopped) return;
      const seen = roomsOf(guild);
      const gone = await optedOutIds(this.db, seen.flatMap((r) => r.members));
      const rooms = seen.map((r) => ({ ...r, members: r.members.filter((id) => !gone.has(id)) }));
      const now = JSON.stringify(rooms);
      if (now === this.last && !(beat && rooms.some((r) => r.members.length > 0))) return;
      await this.write(rooms);
      this.last = now;
    });
  }

  /** The bot stops: nobody is known to be there any more. */
  stop(): Promise<void> {
    this.stopped = true;
    return this.next(() => this.write([]));
  }

  private write(rooms: VoiceRoom[]): Promise<void> {
    return writeBotState(this.db, "voice_rooms", { at: new Date().toISOString(), rooms });
  }

  private next(task: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(task).catch((err: unknown) => {
      this.last = "";
      this.log.warn({ err }, "voice rooms not written");
    });
    return this.queue;
  }
}
