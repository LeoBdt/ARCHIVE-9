import { describe, expect, it } from "vitest";
import { readTicket, signTicket, TICKET_TTL_MS, UsedTickets } from "./ticket.ts";

const SECRET = "s".repeat(32);
const LEO = { id: "100000000000000001", name: "Léo <b>", manyWindows: false };
const NOW = 1_800_000_000_000;

describe("tickets", () => {
  it("says who signed in, for a short while", () => {
    const raw = signTicket(SECRET, LEO, NOW);
    expect(readTicket(SECRET, raw, NOW)).toMatchObject({ memberId: LEO.id, name: LEO.name, manyWindows: false });
    expect(readTicket(SECRET, raw, NOW + TICKET_TTL_MS - 1)).not.toBeNull();
    expect(readTicket(SECRET, raw, NOW + TICKET_TTL_MS)).toBeNull();
  });

  it("refuses a ticket signed by someone else, or changed", () => {
    const raw = signTicket(SECRET, LEO, NOW);
    const [body = "", mac = ""] = raw.split(".");
    const other = signTicket(SECRET, { ...LEO, id: "100000000000000002" }, NOW).split(".")[0] ?? "";
    for (const bad of [signTicket("x".repeat(32), LEO, NOW), `${other}.${mac}`, body, `${body}.`, `${raw}.x`, "", ".", "é.é"]) expect(readTicket(SECRET, bad, NOW)).toBeNull();
  });

  it("refuses one dated further than any ticket lasts", () => {
    expect(readTicket(SECRET, signTicket(SECRET, LEO, NOW + 1), NOW)).toBeNull();
  });

  it("opens once, and forgets the ones that expired", () => {
    const used = new UsedTickets();
    const first = readTicket(SECRET, signTicket(SECRET, LEO, NOW), NOW);
    const second = readTicket(SECRET, signTicket(SECRET, LEO, NOW + 20_000), NOW + 20_000);
    if (!first || !second) throw new Error("no ticket");
    expect([used.use(first, NOW), used.use(first, NOW)]).toEqual([true, false]);
    expect(used.use(second, NOW + TICKET_TTL_MS)).toBe(true);
    expect(used.size).toBe(1);
  });
});
