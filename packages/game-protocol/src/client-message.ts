import { z } from "zod";
import { MOTIONS } from "./protocol.ts";

/** Past any place of the world, in centimetres: a guard against absurd numbers, not the world's edge. */
const FAR = 100_000;
const coordinate = z.int().min(-FAR).max(FAR);

const pose = z.tuple([coordinate, coordinate, coordinate, z.int().min(0).max(359), z.int().min(0).max(MOTIONS.length - 1)]);

/** Everything a page may send. An unknown field is refused. */
const clientMessage = z.discriminatedUnion("t", [
  /** `n` is the number of the last "back" received, 0 before any: moves sent before it are dropped. */
  /** `at`: when they stood there, on the server's clock as the page reads it. Others are drawn from it, so a jump stays a curve. */
  z.strictObject({ t: z.literal("move"), n: z.int().min(0), at: z.int().min(0), pose }),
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
