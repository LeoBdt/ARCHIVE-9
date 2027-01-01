import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { nothingOwned, PRICES, type Purse } from "@archive-9/game-protocol/shop";
import { beforeEach, describe, expect, it } from "vitest";
import { PurseLink } from "./purse.ts";

const purse = (more: Partial<Purse> = {}): Purse => ({ shop: "open", kept: true, balance: 500, prices: PRICES, owned: nothingOwned(), moves: [], ...more });
const LETTER = { kind: "letter", id: "first", amount: 150, at: "2027-01-01T00:00:00.000Z", waits: null } as const;

let sent: ClientMessage[];
let link: PurseLink;
const send = (message: ClientMessage) => sent.push(message) > 0;
beforeEach(() => {
  sent = [];
  link = new PurseLink();
});

describe("the page's side of the purse", () => {
  it("asks to buy once, at the price shown, and says how it ended", async () => {
    const end = link.buy("emote", "dragon", 16_000);
    expect(await link.buy("emote", "dragon", 16_000)).toBe("waiting");
    link.tell(() => false);
    link.tell(send);
    link.tell(send);
    expect(sent).toEqual([{ t: "buy", kind: "emote", id: "dragon", price: 16_000 }]);
    // Another window's.
    link.dealt("pet", "renard", "given");
    expect(link.buying).toBe(true);
    link.dealt("emote", "dragon", "given");
    expect(await end).toBe("given");
    expect(link.buying).toBe(false);
  });

  it("never sends a purchase again by itself after a cut", async () => {
    const end = link.buy("pet", "renard", 10_000);
    link.tell(send);
    link.cut();
    expect(await end).toBe("cut");
    link.tell(send);
    expect(sent).toHaveLength(1);
  });

  it("claims the letter on each connection until the purse shows it, and never once it does", () => {
    link.letter();
    link.tell(send);
    expect(sent).toEqual([]);
    link.receive(purse());
    link.tell(send);
    link.cut();
    link.tell(send);
    expect(sent).toEqual([{ t: "letter" }, { t: "letter" }]);
    link.receive(purse({ moves: [{ ...LETTER, waits: "bank" }] }));
    link.cut();
    link.letter();
    link.tell(send);
    expect(sent).toHaveLength(2);
  });

  it("asks for the balance once at a time", () => {
    link.ask();
    link.tell(send);
    link.ask();
    link.tell(send);
    expect(sent).toEqual([{ t: "purse" }]);
    link.receive(purse());
    link.ask();
    link.tell(send);
    expect(sent).toHaveLength(2);
  });

  it("starts with nothing: no ROY and no thing exists before the server says so", () => {
    expect(link).toMatchObject({ purse: null, madeUp: null, owned: nothingOwned() });
  });
});
