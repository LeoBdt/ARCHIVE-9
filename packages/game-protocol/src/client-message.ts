import { z } from "zod";
import { gameNotes, gameOptions, lookSchema, PLACE_ID } from "./account.ts";
import { EMOTES, PETS } from "./look.ts";
import { FOUND_KINDS } from "./places.ts";
import { COURSES, MOTIONS } from "./protocol.ts";
import { ITEM_KINDS } from "./shop.ts";

/** Past any place of the world, in centimetres: a guard against absurd numbers, not the world's edge. */
const FAR = 100_000;
const coordinate = z.int().min(-FAR).max(FAR);

const pose = z.tuple([coordinate, coordinate, coordinate, z.int().min(0).max(359), z.int().min(0).max(MOTIONS.length - 1)]);

/** Past any place to sit (28 today): the server doesn't know the benches. */
const SEAT_LAST = 999;

/** The longest is a piece with its slot, 15 characters. */
const ITEM_ID = z.string().regex(/^[a-z0-9:]{1,40}$/);
/** Past any climb: a guard against absurd numbers. */
const FALLS_MAX = 999;
/** Past any price: a guard against absurd numbers. */
const PRICE_MAX = 1_000_000_000;

/** Everything a page may send. An unknown field is refused. */
const clientMessage = z.discriminatedUnion("t", [
  /** `n` is the number of the last "back" received, 0 before any: moves sent before it are dropped. */
  /** `at`: when they stood there, on the server's clock as the page reads it. Others are drawn from it, so a jump stays a curve. */
  z.strictObject({ t: z.literal("move"), n: z.int().min(0), at: z.int().min(0), pose }),
  /** Moved by the game itself: the arrival, the bird, a door. The server knows where those lead; anywhere else, it is a step like any other. */
  z.strictObject({ t: z.literal("warp"), n: z.int().min(0), at: z.int().min(0), pose }),
  z.strictObject({ t: z.literal("look"), look: lookSchema }),
  z.strictObject({ t: z.literal("pet"), pet: z.enum(PETS).nullable() }),
  z.strictObject({ t: z.literal("sit"), seat: z.int().min(0).max(SEAT_LAST).nullable() }),
  /** `at`: when it began, on the server's clock. */
  z.strictObject({ t: z.literal("emote"), emote: z.strictObject({ id: z.enum(EMOTES), at: z.int().min(0) }).nullable() }),
  /** They say they found this, where the server last saw them. */
  z.strictObject({ t: z.literal("found"), kind: z.enum(FOUND_KINDS), id: PLACE_ID }),
  /** What the account keeps besides: all of it each time. */
  z.strictObject({ t: z.literal("options"), options: gameOptions }),
  z.strictObject({ t: z.literal("notes"), notes: gameNotes }),
  /** Read my ROY again. */
  z.strictObject({ t: z.literal("purse") }),
  /** `price`: the one their page showed. The server charges its own, or nothing. */
  z.strictObject({ t: z.literal("buy"), kind: z.enum(ITEM_KINDS), id: ITEM_ID, price: z.int().min(1).max(PRICE_MAX) }),
  /** They took the answer to their first letter: it is paid once. */
  z.strictObject({ t: z.literal("letter") }),
  /** They start a course, or reach its end. The time is the server's own; the falls are their page's word. Only a trial's server listens. */
  z.strictObject({ t: z.literal("course"), id: z.enum(COURSES), at: z.enum(["start", "end"]), falls: z.int().min(0).max(FALLS_MAX) }),
  z.strictObject({ t: z.literal("renew"), ticket: z.string().max(1_000) }),
  /** `figures`: answer with the server's figures too. Only to a server whose welcome says it can. */
  z.strictObject({ t: z.literal("ping"), at: z.number(), figures: z.literal(true).optional() }),
]);

export type ClientMessage = z.infer<typeof clientMessage>;

/** The message, or null when it isn't one. */
export function readClientMessage(raw: string): ClientMessage | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const message = clientMessage.safeParse(json);
  return message.success ? message.data : null;
}
