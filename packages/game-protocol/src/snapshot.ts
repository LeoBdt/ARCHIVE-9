import { z } from "zod";
import { grave } from "./grave.ts";
import { dmCode, FALLBACK_WHY } from "./live.ts";
import { COLOR } from "./look.ts";
import { PLACE_ID } from "./account.ts";

// What the game needs to build its world, the same for everyone but the huts: only what any member may see on the site.
// People and channels go by their Discord ID; names are only there to be shown.

/** Goes up when a page built before the change could no longer read it. */
export const SNAPSHOT_VERSION = 7;

const id = z.string().regex(/^\d{17,20}$/);
const date = z.iso.datetime();
const count = z.int().min(0);
const usd = z.number().min(0);
const hour = z.int().min(0).max(23);
/** As many as the land by the east road holds. */
export const HUTS_MAX = 3;
/** The places in the graveyard: stones in the yard, vaults, pits (GY_PLOTS, GY_VAULTS and GY_PITS in world/graveyard.js). */
export const GRAVE_PLACES = { stones: 50, vaults: 10, pits: 6 };
/** The lines of the guest book on the square (world/square.js). */
export const GUEST_LINES = 5;
/** The colours a running joke's pennant can have. */
export const JOKE_TINTS = 6;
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
      /** Their archived messages in those channels, and those since midnight. */
      messages: count,
      today: count,
      /** They came into the game at least once: who never did isn't met there. True for all when the site keeps no accounts. */
      played: z.boolean(),
    }),
  ),

  /** The public text channels the bot listens to, and those it did, in the order it started. */
  channels: z.array(
    z.strictObject({
      id,
      /** Its rank among every channel ever listened to: it never changes, so a private or deleted one leaves a gap. */
      place: count,
      /** False once it stopped: its messages stay. */
      listened: z.boolean(),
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
  /** The private conversations with the bot under way, the one that began first in front. Whose it is only shows to who may read it: `name` for someone `people` doesn't list. */
  huts: z.array(z.strictObject({ room: dmCode, memberId: id.nullable(), name: z.string().nullable(), lastAt: date })).max(HUTS_MAX),

  voice: z.strictObject({
    /** The public ones. */
    channels: z.array(z.strictObject({ id, name: z.string(), category: z.string().nullable(), members: z.array(id) })),
    /** Where ARCHIVE-9 sits, with how many people. Null in a private one, or when it stopped. */
    bot: z.strictObject({ channelId: id, people: count }).nullable(),
  }),

  /** Every drawer, oldest first; `memberId` when it exists in one dossier only. */
  drawers: z.array(z.strictObject({ key: z.string(), label: z.string(), color: z.string().regex(COLOR), memberId: id.nullable() })),
  /** In the order they were opened. The server's own goes by the server's ID. */
  dossiers: z.array(
    z.strictObject({
      memberId: id,
      openedAt: date,
      /** When one of its fragments last came, changed, moved or went. */
      changedAt: date,
      /** When its summary was last written. */
      summaryAt: date.nullable(),
      /** Current fragments by drawer key; an empty drawer isn't there. */
      drawers: z.record(z.string(), count),
    }),
  ),
  fragments: z.strictObject({
    oldest: z.strictObject({ ref: z.string(), at: date }).nullable(),
    /** Deleted by the tidy, for good. */
    removed: count,
  }),

  /** What the tidy, the analysis and the site removed or merged. */
  graves: z.strictObject({
    /** Merges and removals wait for an admin. */
    dryRun: z.boolean(),
    /** The newest of each kind, as many as the graveyard has places for. */
    newest: z.array(grave),
    /** Fragments removed by day, oldest first. */
    days: z.array(z.strictObject({ day: z.iso.date(), count })),
    merges: z.strictObject({ done: count, today: count, waiting: count }),
    /** Removals an admin hasn't answered. */
    waiting: count,
  }),

  /** `count` has them all, `permanent` those always on; one made for a private channel isn't listed. */
  skills: z.strictObject({ count, permanent: count, list: z.array(z.strictObject({ id: z.uuid(), name: z.string() })) }),

  /** Since midnight, in the server's time zone. */
  today: z.strictObject({
    decisions: z.strictObject({ ignored: count, silent: count, replied: count, reacted: count, offline: count, unit: count }),
    images: count,
    voiceWelcomes: count,
    webSearches: count,
    /** The tools it uses most, none of them private: how many times today. */
    tools: z.array(z.strictObject({ tool: z.string(), count })).max(6),
    /** Those it made; `names`: the last ones made in public, newest last. */
    files: z.strictObject({ count, names: z.array(z.string()).max(5) }),
    /** What the evening's tidy did to the fragments. */
    tidy: z.strictObject({ move: count, merge: count, delete: count }),
    /** Calls another model than the chain's first one answered; `last`: the latest of them. */
    fallbacks: z.array(z.strictObject({ task: z.string(), id: z.string(), count, last: z.strictObject({ at: date, why: z.enum(FALLBACK_WHY) }) })),
  }),
  /** What it couldn't do and the wishes it wrote down, since the beginning. */
  notebook: z.strictObject({ wishes: count, gaps: count }),

  spending: z.strictObject({
    /** The last 24 h, as the caps count them. No cap: null. */
    tasks: z.array(z.strictObject({ task: z.string(), spentUsd: usd, passCalls: count, capUsd: usd.nullable() })),
    totalUsd: usd,
  }),

  /** The day a count went past one more step, oldest first; `big`: a rounder one. */
  milestones: z.array(z.strictObject({ kind: z.enum(["facts", "relations", "skills", "versions"]), value: count, at: date, big: z.boolean() })),
  /** Replies in a day that make one more. */
  repliesMilestone: z.int().min(1),

  /** Newest first; `changes`: how many its notes have. What they say is on the Versions page. */
  releases: z.array(z.strictObject({ kind: z.enum(["core", "site", "screen"]), label: z.string(), at: date, changes: count })),

  /** Its self state over time, in counts: what it says is on the Caboche page. */
  mind: z.strictObject({
    /** When it reflects, in the server's time zone. */
    hours: z.strictObject({ midday: hour, evening: hour }),
    /** Newest first. `page`: its notes are new. `changes`: against the version before, null when that one isn't there. */
    versions: z.array(
      z.strictObject({
        version: count,
        label: z.number().min(0),
        source: z.enum(["initial", "reflection", "midday", "rollback"]),
        at: date,
        icon: z.string().nullable(),
        page: z.boolean(),
        changes: z.strictObject({ resolutions: count, added: count, removed: count }).nullable(),
      }),
    ),
    /** What the newest version holds, in its order; a joke is only a colour. */
    lists: z.strictObject({ resolutions: count, opinions: count, jokes: z.array(z.int().min(0).max(JOKE_TINTS - 1)) }),
    /** Members' feedback: how much waits, and what became of the rest, newest first. */
    feedback: z.strictObject({ pending: count, reviewed: z.array(z.enum(["adopted", "partial", "ignored"]).nullable()) }),
  }),

  /** What it thinks of people, highest affinity first, and the changes of the last 7 days, newest first. Why is on the Relations page. */
  relations: z.strictObject({
    people: z.array(z.strictObject({ memberId: id, affinity: z.number().min(-50).max(50), trust: z.number().min(0).max(50), week: z.number(), weekTrust: z.number() })),
    moves: z.array(z.strictObject({ memberId: id, affinity: z.number(), trust: z.number(), at: date })),
  }),

  models: z.strictObject({
    /** The models of each task in the order they are tried, with their calls of the last 30 days. */
    chains: z.array(z.strictObject({ task: z.string(), links: z.array(z.strictObject({ id: z.string(), calls: count, fallbacks: count })) })),
    /** The links the bot skips for now. */
    pauses: z.array(z.strictObject({ id: z.string(), reason: z.string(), until: date })),
  }),
  /** Vercel's last reading of the Token Pass, in dollars of the subscription. Null before any. */
  tokenPass: z
    .strictObject({
      takenAt: date,
      grantedUsd: usd,
      usedUsd: z.number(),
      monthStartsAt: date,
      monthEndsAt: date.nullable(),
      window: z.strictObject({ startedAt: date, endsAt: date, usedUsd: usd, limitUsd: usd, calls: count }).nullable(),
    })
    .nullable(),
  /** What the replies to each person cost over 14 days, dearest first: the few the site shows. */
  costs: z.array(z.strictObject({ memberId: id, costUsd: usd, replies: count })),

  bot: z.strictObject({
    /** Its first self state. */
    bornAt: date.nullable(),
    /** It still says what it does. */
    alive: z.boolean(),
    paused: z.boolean(),
    status: z.string().nullable(),
    statusAt: date.nullable(),
    mood: z.string().nullable(),
    moodIcon: z.string().nullable(),
    moodAt: date.nullable(),
    startedAt: date.nullable(),
  }),
  /** The last things players found, newest first: who and what. A secret says only that it is one, its name is a hint. Neither when nor from where is told. */
  guestBook: z.array(z.union([z.strictObject({ memberId: id, kind: z.enum(["zone", "sub"]), id: PLACE_ID }), z.strictObject({ memberId: id, kind: z.literal("secret") })])).max(GUEST_LINES),
  /** How long the database took to answer. */
  databaseMs: z.number().min(0),
});

export type WorldSnapshot = z.infer<typeof worldSnapshot>;
