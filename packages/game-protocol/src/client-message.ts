import { z } from "zod";
import { COLOR, EMOTES, PETS, PIECES } from "./look.ts";
import { MOTIONS } from "./protocol.ts";

/** Past any place of the world, in centimetres: a guard against absurd numbers, not the world's edge. */
const FAR = 100_000;
const coordinate = z.int().min(-FAR).max(FAR);

const pose = z.tuple([coordinate, coordinate, coordinate, z.int().min(0).max(359), z.int().min(0).max(MOTIONS.length - 1)]);

const color = z.string().regex(COLOR);
const look = z.strictObject({
  skin: color,
  hair: z.strictObject({ color, shape: z.enum(PIECES.hair), part: z.union([z.literal(1), z.literal(-1)]) }),
  beard: z.enum(PIECES.beard),
  beardColor: color.optional(),
  glasses: z.enum(PIECES.glasses),
  head: z.enum(PIECES.head),
  top: z.strictObject({ color, style: z.enum(PIECES.top) }),
  legs: z.enum(PIECES.legs),
  trousers: color,
  shoes: z.enum(PIECES.shoes),
  shoeColor: color,
  extra: z.enum(PIECES.extra),
  back: z.enum(PIECES.back),
  accent: color,
  accent2: color,
});

/** Past any place to sit (28 today): the server doesn't know the benches until places are known there (plan step 4). */
const SEAT_LAST = 999;

/** Everything a page may send. An unknown field is refused. */
const clientMessage = z.discriminatedUnion("t", [
  /** `n` is the number of the last "back" received, 0 before any: moves sent before it are dropped. */
  /** `at`: when they stood there, on the server's clock as the page reads it. Others are drawn from it, so a jump stays a curve. */
  z.strictObject({ t: z.literal("move"), n: z.int().min(0), at: z.int().min(0), pose }),
  /** Moved by the game itself: the arrival, the bird, a door. The speed isn't checked, so it is rare. */
  z.strictObject({ t: z.literal("warp"), n: z.int().min(0), at: z.int().min(0), pose }),
  z.strictObject({ t: z.literal("look"), look }),
  z.strictObject({ t: z.literal("pet"), pet: z.enum(PETS).nullable() }),
  z.strictObject({ t: z.literal("sit"), seat: z.int().min(0).max(SEAT_LAST).nullable() }),
  /** `at`: when it began, on the server's clock. */
  z.strictObject({ t: z.literal("emote"), emote: z.strictObject({ id: z.enum(EMOTES), at: z.int().min(0) }).nullable() }),
  z.strictObject({ t: z.literal("renew"), ticket: z.string().max(1_000) }),
  z.strictObject({ t: z.literal("ping"), at: z.number() }),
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
