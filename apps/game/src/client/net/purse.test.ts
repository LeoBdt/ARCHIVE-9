import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { nothingOwned, PRICES, type Purse } from "@archive-9/game-protocol/shop";
import { beforeEach, describe, expect, it } from "vitest";
import { ASK_MS, PurseLink } from "./purse.ts";

const purse = (more: Partial<Purse> = {}): Purse => ({ shop: "open", kept: true, balance: 500, prices: PRICES, owned: nothingOwned(), moves: [], ...more });
const LETTER = { kind: "letter", id: "first", amount: 150, at: "2027-01-01T00:00:00.000Z", state: "done" } as const;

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
    link.tell(() => false, 0);
    link.tell(send, 0);
    link.tell(send, 0);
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
    link.tell(send, 0);
    link.cut();
    expect(await end).toBe("cut");
    link.tell(send, 0);
    expect(sent).toHaveLength(1);
  });

  it("claims the letter on each connection until the purse shows it, and never once it does", () => {
    link.letter();
    link.tell(send, 0);
    expect(sent).toEqual([]);
    link.receive(purse());
    link.tell(send, 0);
    link.cut();
    link.tell(send, 0);
    expect(sent).toEqual([{ t: "letter" }, { t: "letter" }]);
    link.receive(purse({ moves: [{ ...LETTER, state: "bank" }] }));
    link.cut();
    link.letter();
    link.tell(send, 0);
    expect(sent).toHaveLength(2);
  });

  it("asks for the balance once at a time", () => {
    link.ask();
    link.tell(send, 0);
    link.ask();
    link.tell(send, 0);
    expect(sent).toEqual([{ t: "purse" }]);
    link.receive(purse());
    link.ask();
    link.tell(send, 0);
    expect(sent).toHaveLength(2);
  });

  it("asks again when the first purse never comes, and says so meanwhile", () => {
    let drawn = 0;
    link.changed = () => drawn++;
    link.begin();
    link.letter();
    link.tell(send, 0);
    link.tell(send, ASK_MS);
    expect([sent, link.silent, link.asking]).toEqual([[], false, true]);
    link.tell(send, ASK_MS + 1);
    expect([sent, link.silent, link.asking, drawn]).toEqual([[{ t: "purse" }], true, false, 1]);
    link.tell(send, ASK_MS * 2 + 2);
    link.tell(send, ASK_MS * 2 + 3);
    expect(sent).toHaveLength(2);
    link.receive(purse());
    expect([link.silent, link.asking]).toEqual([false, false]);
    link.tell(send, ASK_MS * 2 + 4);
    expect(sent.at(-1)).toEqual({ t: "letter" });
  });

  it("offers to ask again when a later one is lost, and claims the letter again", () => {
    link.receive(purse({ shop: "down", balance: null }));
    link.ask();
    link.letter();
    link.tell(send, 0);
    expect(link.asking).toBe(true);
    link.tell(send, 1);
    link.tell(send, ASK_MS + 2);
    expect(link.asking).toBe(false);
    expect(sent).toEqual([{ t: "purse" }, { t: "letter" }, { t: "letter" }]);
    link.ask();
    link.tell(send, ASK_MS + 3);
    expect(sent.at(-1)).toEqual({ t: "purse" });
  });

  it("starts with nothing: no ROY and no thing exists before the server says so", () => {
    expect(link).toMatchObject({ purse: null, madeUp: null, owned: nothingOwned() });
  });
});
