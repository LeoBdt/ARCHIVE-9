import { z } from "zod";
import { grave } from "./grave.ts";

// What the site tells the game while you play (GET /api/jeu/direct), and the messages waiting for the analysis (GET /api/jeu/attente).
// As in the snapshot, only what this player may see. A private channel goes by a code of its own, never its name or ID, and so does a DM, which only
// says whose it is and what was said to who may read it in the site's Journal.

const id = z.string().regex(/^\d{17,20}$/);
/** A private channel, or a message in one: a code nobody can turn back into an ID. */
const code = z.string().regex(/^p[0-9a-f]{16}$/);
/** A private conversation with the bot: a code too, another one for each conversation. */
export const dmCode = z.string().regex(/^d[0-9a-f]{16}$/);
const date = z.iso.datetime();
const count = z.int().min(0);
const usd = z.number().min(0);

/** Why the first model of a chain didn't answer. */
export const FALLBACK_WHY = ["pass_window", "pass_month", "budget", "error"] as const;
export type FallbackWhy = (typeof FALLBACK_WHY)[number];

/** The bot's own code for it (`ai_usage.fallback_reason`: « link reason »), as the game tells it. */
export function fallbackWhy(reason: string): FallbackWhy {
  const why = reason.slice(reason.lastIndexOf(" ") + 1);
  if (why === "pass_window" || why === "pass_month") return why;
  return why === "budget_spent" ? "budget" : "error";
}

/** A model call: which link of the chain answered, and what it took. `passUsd`: from the Token Pass, null when it didn't pay. */
const call = { link: z.string(), fallback: z.enum(FALLBACK_WHY).nullable(), costUsd: usd, passUsd: usd.nullable() };
/** What names a message: its ID, or a code when it isn't theirs to read. */
const message = z.union([id, code]);
/** Where: a public channel's ID, a private one's code, or a DM's. */
const room = z.union([id, code, dmCode]);

export const PASS_STEP_NAMES = ["purge", "vecteurs", "résumés", "analyse", "réflexion", "rangement"] as const;

/** The bot's rounds: when the next one is, and where this one stands. */
export const livePass = z.strictObject({
  kind: z.literal("pass"),
  /** Null until the bot has said it once. */
  next: date.nullable(),
  tickMs: z.int().positive(),
  step: z.enum(PASS_STEP_NAMES).nullable(),
  /** The steps already over in this round; `worked`: it had something to do. */
  done: z.array(z.strictObject({ step: z.enum(PASS_STEP_NAMES), worked: z.boolean() })),
  packet: z.strictObject({ index: count, of: count }).nullable(),
  /** The conversations the analysis reads. */
  reading: z.array(z.strictObject({ room, from: date, to: date })),
});

export const liveEvent = z.discriminatedUnion("kind", [
  /** Someone wrote. `name` only for who the snapshot doesn't list; both null in a private channel, or a DM that isn't theirs to read. */
  z.strictObject({ kind: z.literal("message"), id: message, at: date, room, memberId: id.nullable(), name: z.string().nullable(), replyTo: id.nullable() }),
  /** What it decided about a message. `reply`: the call that wrote its answer; `link` is null in a DM that isn't theirs to read. */
  z.strictObject({
    kind: z.literal("decision"),
    message,
    at: date,
    room,
    memberId: id.nullable(),
    outcome: z.enum(["ignored", "silent", "replied", "reacted", "offline", "unit"]),
    reason: z.string().nullable(),
    reply: z.strictObject({ id: id.nullable(), ...call, link: call.link.nullable() }).nullable(),
  }),
  z.strictObject({ kind: z.literal("call"), at: date, task: z.string(), ...call }),
  z.strictObject({ kind: z.literal("fragment"), at: date, ref: z.string(), memberId: id, drawer: z.string(), room: id.nullable() }),
  /** A dossier's summary was written again. */
  z.strictObject({ kind: z.literal("summary"), at: date, memberId: id }),
  /** `drawer`: where the fragment was; `to`: the drawer it moved to, in the same dossier. `grave`: what the graveyard keeps of a merge or a removal. */
  z.strictObject({ kind: z.literal("tidy"), at: date, op: z.enum(["move", "merge", "delete"]), memberId: id, to: z.string().nullable(), ref: z.string().nullable(), drawer: z.string().nullable(), grave: grave.nullable() }),
  z.strictObject({ kind: z.literal("relation"), at: date, memberId: id, affinity: z.number(), trust: z.number() }),
  /** A tool it used; `file`: what makeFile made. `room` is null in a DM, told only to who may read it. */
  z.strictObject({ kind: z.literal("tool"), at: date, tool: z.string(), file: z.string().nullable(), room: id.nullable() }),
  z.strictObject({ kind: z.literal("skill"), at: date, skillId: z.uuid(), name: z.string(), memberId: id.nullable() }),
  /** Something it couldn't do, or a wish. */
  z.strictObject({ kind: z.literal("gap"), at: date, wish: z.boolean() }),
  z.strictObject({ kind: z.literal("member"), at: date, memberId: id, name: z.string(), avatar: z.string().nullable(), isBot: z.boolean() }),
  z.strictObject({ kind: z.literal("left"), at: date, memberId: id }),
  /** It welcomed someone in a public voice channel. */
  z.strictObject({ kind: z.literal("voice"), at: date, memberId: id, channelId: id }),
  /** Who is in each public voice channel now, those the site lists. */
  z.strictObject({ kind: z.literal("voiceRooms"), at: date, rooms: z.array(z.strictObject({ channelId: id, members: z.array(id) })) }),
  /** Where the host stands with a new version of ARCHIVE-9; `version`: its name. */
  z.strictObject({ kind: z.literal("deploy"), at: date, version: z.string().nullable(), step: z.enum(["pulled", "restarting", "up", "failed"]) }),
  livePass,
  /** Something the snapshot holds changed: ask for it again. */
  z.strictObject({ kind: z.literal("world"), at: date }),
]);
export type LiveEvent = z.infer<typeof liveEvent>;
export type LivePass = z.infer<typeof livePass>;
export const liveEvents = z.array(liveEvent);

export const worldWaiting = z.strictObject({
  at: date,
  pass: livePass,
  /** Oldest first. `count` and `tokens` are the whole conversation's; the messages are there in public channels and their own DMs only. */
  conversations: z.array(
    z.strictObject({
      id: z.string(),
      room,
      firstAt: date,
      lastAt: date,
      count,
      tokens: count,
      messages: z.array(z.strictObject({ id, at: date, memberId: id.nullable(), name: z.string(), self: z.boolean(), replyTo: id.nullable(), text: z.string() })),
    }),
  ),
});
export type WorldWaiting = z.infer<typeof worldWaiting>;
