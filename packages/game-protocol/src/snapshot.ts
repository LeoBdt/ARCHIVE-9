import { z } from "zod";
import { COLOR } from "./look.ts";

// What the game needs to build its world, the same for everyone: only what any member may see on the site.
// People and channels go by their Discord ID; names are only there to be shown.

/** Goes up when a page built before the change could no longer read it. */
export const SNAPSHOT_VERSION = 1;

const id = z.string().regex(/^\d{17,20}$/);
const date = z.iso.datetime();
const count = z.int().min(0);
const usd = z.number().min(0);
const peopleAndBots = z.strictObject({ people: count, bots: count });

export const worldSnapshot = z.strictObject({
  version: z.literal(SNAPSHOT_VERSION),
  /** When it was worked out: ages are counted from here. */
  at: date,

  server: z.strictObject({
    /** Null until the bot has started once. */
    id: id.nullable(),
    name: z.string().nullable(),
    firstMessageAt: date.nullable(),
    /** People's messages, without the bots. */
    today: z.strictObject({ messages: count, people: count }),
    record: z.strictObject({ day: z.iso.date(), messages: count, people: count }).nullable(),
    /** On the server now. */
    members: peopleAndBots,
    /** The last one the bot saw join. */
    lastArrival: z.strictObject({ memberId: id, at: date }).nullable(),
  }),

  /** Everyone the site lists: the IDs below are all here, except the server's own. */
  people: z.array(
    z.strictObject({
      id,
      name: z.string(),
      /** The hash of their Discord picture. */
      avatar: z.string().nullable(),
      isBot: z.boolean(),
      inGuild: z.boolean(),
      /** Their last message of the last 24 h, in one of the channels below. */
      last: z.strictObject({ channelId: id, at: date }).nullable(),
    }),
  ),

  /** The public text channels the bot listens to, in the order they were added. */
  channels: z.array(
    z.strictObject({
      id,
      name: z.string(),
      category: z.string().nullable(),
      messages: peopleAndBots,
      lastHour: peopleAndBots,
      /** Messages at this hour of the day, people and bots, on average over 90 days. */
      usual: z.number().min(0),
      lastAt: date.nullable(),
      /** The last 24 h, hour by hour, oldest first. */
      hours: z.array(count).length(24),
      /** Who wrote there in the last 45 min, latest first. */
      here: z.array(z.strictObject({ memberId: id, at: date })),
    }),
  ),
  /** Private channels with messages: how many, nothing else. */
  privateChannels: count,

  voice: z.strictObject({
    /** The public ones. */
    channels: z.array(z.strictObject({ id, name: z.string(), category: z.string().nullable() })),
    /** Where ARCHIVE-9 sits, with how many people: who they are isn't known. Null in a private one too. */
    bot: z.strictObject({ channelId: id, people: count }).nullable(),
  }),

  /** Every drawer, oldest first; `memberId` when it exists in one dossier only. */
  drawers: z.array(z.strictObject({ key: z.string(), label: z.string(), color: z.string().regex(COLOR), memberId: id.nullable() })),
  /** In the order they were opened. The server's own goes by the server's ID. */
  dossiers: z.array(
    z.strictObject({
      memberId: id,
      openedAt: date,
      /** Current fragments by drawer key; an empty drawer isn't there. */
      drawers: z.record(z.string(), count),
    }),
  ),
  fragments: z.strictObject({
    oldest: z.strictObject({ ref: z.string(), at: date }).nullable(),
    /** Deleted by the tidy, for good. */
    removed: count,
  }),

  /** `count` has them all, `permanent` those always on; one made for a private channel isn't listed. */
  skills: z.strictObject({ count, permanent: count.optional(), list: z.array(z.strictObject({ id: z.uuid(), name: z.string() })) }),

  /** Since midnight, in the server's time zone. */
  today: z.strictObject({
    decisions: z.strictObject({ ignored: count, silent: count, replied: count, reacted: count, offline: count, unit: count }),
    images: count,
    voiceWelcomes: count,
  }),

  spending: z.strictObject({
    /** The last 24 h, as the caps count them. No cap: null. */
    tasks: z.array(z.strictObject({ task: z.string(), spentUsd: usd, passCalls: count, capUsd: usd.nullable() })),
    totalUsd: usd,
  }),

  /** The latest of each side at least, older ones too when there are some; `changes`: how many its notes have. */
  releases: z.array(z.strictObject({ kind: z.enum(["core", "site", "screen"]), label: z.string(), at: date, changes: count.optional() })),

  bot: z.strictObject({
    paused: z.boolean(),
    status: z.string().nullable(),
    statusAt: date.nullable(),
    mood: z.string().nullable(),
    moodIcon: z.string().nullable(),
    moodAt: date.nullable(),
    startedAt: date.nullable(),
  }),
});

export type WorldSnapshot = z.infer<typeof worldSnapshot>;
