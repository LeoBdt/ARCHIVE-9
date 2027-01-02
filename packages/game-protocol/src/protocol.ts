import type { GameAccount } from "./account.ts";
import type { Emote, Look, Pet } from "./look.ts";
import type { FoundKind } from "./places.ts";
import type { DealEnd, ItemKind, Purse } from "./shop.ts";

/** Raised with every change an open page wouldn't understand: it is then asked to reload. */
export const PROTOCOL_VERSION = 6;

/** The subprotocol both sides name; the ticket travels next to it, so nobody connects without one. */
export const SUBPROTOCOL = "a9-jeu";

/** How often positions leave, from the page and from the server. */
export const TICK_MS = 1000 / 60;

/** What someone is doing, for the others' screens. */
export const MOTIONS = ["still", "walk", "run", "air"] as const;
export type Motion = (typeof MOTIONS)[number];

/** Metres, and a heading in radians. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
  motion: Motion;
}

/** A pose on the wire: centimetres, whole degrees, the motion's index. */
export type WirePose = [x: number, y: number, z: number, degrees: number, motion: number];

export interface WirePlayer {
  id: number;
  /** Whose figure it is among the people of the snapshot. */
  memberId: string;
  name: string;
  pose: WirePose;
  /** Null until their page says it, just after it connects. */
  look: Look | null;
  pet: Pet | null;
  /** The place on a bench they sit on: its number in the world's own list. */
  seat: number | null;
  emote: PlayedEmote | null;
}

/** How the game's server is doing, over its last few seconds: the same figures for everyone, and nothing of anyone. */
export interface ServerFigures {
  /** Milliseconds of work in a tick, on average. */
  work: number;
  /** Ticks a second. */
  rate: number;
  /** The memory the program takes, in MB. */
  memory: number;
  /** Minutes since it started. */
  up: number;
  /** The most players it lets in. */
  places: number;
}

/** An emote, and when it began on the server's clock: everyone sees the same beat. */
export interface PlayedEmote {
  id: Emote;
  at: number;
}

/** The courses whose last winner everyone sees: the hanging ruins, a trial. */
export const COURSES = ["ruines"] as const;
export type Course = (typeof COURSES)[number];

/** Who finished a course last. */
export interface Winner {
  name: string;
  falls: number;
  seconds: number;
}

export type ServerMessage =
  /** The first one: who you are, where you stand, who is here. `account`: what it holds now, another machine may have changed it; null when this server keeps none. `figures`: it knows the option `stats` and the ping that asks for figures; an older one would cut the page that sends them. */
  | { t: "welcome"; id: number; memberId: string; now: number; pose: WirePose; players: WirePlayer[]; account: GameAccount | null; figures?: true }
  | { t: "join"; player: WirePlayer }
  | { t: "leave"; id: number }
  /** Everyone who moved since the last tick. `ago`: how long before `now` they stood there, by their own page's reading of the server's clock; below 0 when it reads ahead. Several for one person, in order, when they came together. */
  | { t: "moves"; now: number; moves: [id: number, ago: number, ...WirePose][] }
  | { t: "look"; id: number; look: Look }
  | { t: "pet"; id: number; pet: Pet | null }
  /** Also tells someone to stand up, when the place they took was already someone's. */
  | { t: "sit"; id: number; seat: number | null }
  | { t: "emote"; id: number; emote: PlayedEmote | null }
  /** In the database now. Also for something they had already. */
  | { t: "found"; kind: FoundKind; id: string; at: string }
  /** They weren't there: it isn't. */
  | { t: "unfound"; kind: FoundKind; id: string }
  /** What they have and what they own: after they come in, when they ask, and each time it changes. */
  | { t: "purse"; purse: Purse }
  /** The answer to a purchase, to the window that asked. The purse that goes with it came just before. */
  | { t: "deal"; kind: ItemKind; id: string; end: DealEnd }
  /** Only from a trial's server. `by`: who finished it last, null once someone started it again. */
  | { t: "course"; id: Course; by: Winner | null }
  /** That move was refused: stand here, and number the next ones `n`. */
  | { t: "back"; n: number; pose: WirePose }
  /** Ask the site for a new ticket: this one ends soon. */
  | { t: "renew" }
  /** `figures`: only for a ping that asked for them. */
  | { t: "pong"; at: number; now: number; figures?: ServerFigures };

/** Why the server closes a connection. */
export const CLOSE = {
  /** The page speaks an older protocol. */
  outdated: 4000,
  /** The same account plays in another window. */
  elsewhere: 4001,
  /** No new ticket came in time. */
  expired: 4002,
  /** A message that isn't one, or too many. */
  misbehaved: 4003,
  full: 4004,
} as const;

const TURN = Math.PI * 2;

export function toWire(pose: Pose): WirePose {
  const cm = (metres: number) => Math.round(metres * 100);
  const degrees = Math.round((pose.heading / TURN) * 360) % 360;
  return [cm(pose.x), cm(pose.y), cm(pose.z), degrees < 0 ? degrees + 360 : degrees + 0, MOTIONS.indexOf(pose.motion)];
}

export function fromWire([x, y, z, degrees, motion]: WirePose): Pose {
  return { x: x / 100, y: y / 100, z: z / 100, heading: (degrees / 360) * TURN, motion: MOTIONS[motion] ?? "still" };
}
