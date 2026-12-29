import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/** Asked for just before connecting: long enough for a slow phone, too short to be passed around. */
export const TICKET_TTL_MS = 30_000;

const payload = z.strictObject({
  /** Used once: the game's server remembers it until it expires. */
  id: z.uuid(),
  memberId: z.string().regex(/^\d{17,20}$/),
  name: z.string().min(1).max(100),
  /** The owner's exception, to test alone: every window plays. For anyone else the last one takes over. */
  manyWindows: z.boolean(),
  expiresAt: z.number().int(),
});

/** Who enters the game, as the site knows them. */
export type Ticket = z.infer<typeof payload>;

const signature = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest();

export function signTicket(secret: string, member: { id: string; name: string; manyWindows: boolean }, now = Date.now()): string {
  const ticket: Ticket = { id: randomUUID(), memberId: member.id, name: member.name, manyWindows: member.manyWindows, expiresAt: now + TICKET_TTL_MS };
  const body = Buffer.from(JSON.stringify(ticket)).toString("base64url");
  return `${body}.${signature(secret, body).toString("base64url")}`;
}

/** The ticket's content, or null when it is forged, malformed or too old. */
export function readTicket(secret: string, raw: string, now = Date.now()): Ticket | null {
  const [body = "", mac = "", ...rest] = raw.split(".");
  if (rest.length) return null;
  const given = Buffer.from(mac, "base64url");
  const expected = signature(secret, body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const ticket = payload.safeParse(JSON.parse(Buffer.from(body, "base64url").toString()));
  if (!ticket.success || ticket.data.expiresAt <= now || ticket.data.expiresAt > now + TICKET_TTL_MS) return null;
  return ticket.data;
}

/** Lets each ticket in once. Holds only the ones that could still be used. */
export class UsedTickets {
  readonly #until = new Map<string, number>();

  /** False when this ticket already opened a connection. */
  use(ticket: Ticket, now = Date.now()): boolean {
    for (const [id, until] of this.#until) if (until <= now) this.#until.delete(id);
    if (this.#until.has(ticket.id)) return false;
    this.#until.set(ticket.id, ticket.expiresAt);
    return true;
  }

  get size() {
    return this.#until.size;
  }
}
