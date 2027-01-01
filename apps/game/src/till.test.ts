import { createDb, ensureGameRole, forgetMember, GAME_DB_ROLE, schema } from "@archive-9/db";
import { openGameStore, type GameStore } from "@archive-9/db/game-store";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { SECRET_IDS } from "@archive-9/game-protocol/places";
import { ITEM_NAMES } from "@archive-9/game-protocol/item-names";
import { ITEM_KINDS, priceOf, REWARDS, type Purse } from "@archive-9/game-protocol/shop";
import { setTimeout as wait } from "node:timers/promises";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { royApi } from "./roy.ts";
import { fakeRoy, KEY, LATE_MS, type FakeRoy } from "./testing/fake-roy.ts";
import { reasonOf, rewardId, Till, type TillDeps, type TillStore } from "./till.ts";

const LEO = "100000000000000001";
const ADA = "100000000000000002";
const PET = { kind: "pet", id: "renard" } as const;
const PRICE = priceOf(PET.kind, PET.id) ?? 0;
const RICH = 20_000;
const secrets = (n: number, from = 0) => SECRET_IDS.slice(from, from + n).map((id) => ({ kind: "secret" as const, id }));

const base = process.env.TEST_DATABASE_URL;
describe.skipIf(!base)("purchases and rewards", () => {
  let test: Awaited<ReturnType<typeof createTestDatabase>>;
  let owner: ReturnType<typeof createDb>;
  let store: GameStore;
  let service: FakeRoy;
  let tills: Till[];
  let told: Purse[];
  let lines: string[];

  beforeAll(async () => {
    test = await createTestDatabase(base ?? "");
    owner = createDb(test.url);
    await owner.db.insert(schema.members).values([LEO, ADA].map((id) => ({ id, username: id })));
    await ensureGameRole(owner.client, "p".repeat(24));
    const url = new URL(test.url);
    url.username = GAME_DB_ROLE;
    url.password = "p".repeat(24);
    store = openGameStore(url.toString());
  });
  afterAll(async () => {
    await store.close();
    await owner.close();
    await test.drop();
  });
  beforeEach(async () => {
    await owner.client`truncate game_players cascade`;
    lines = [];
    await owner.client`update members set opted_out_at = null`;
    await store.enter(LEO);
    await store.enter(ADA);
    service = await fakeRoy({ player: RICH });
    tills = [];
    told = [];
  });
  afterEach(async () => {
    await Promise.all(tills.map((t) => t.stop()));
    await service.close();
  });

  const open = (deps: Partial<TillDeps> = {}) => {
    const roy = royApi({ url: service.url, key: KEY, tryMs: LATE_MS / 2 });
    const till = new Till({ store, roy, here: () => true, changed: (_, purse) => told.push(purse), log: (_, text) => lines.push(text), ...deps });
    tills.push(till);
    return till;
  };
  const buy = (till: Till, who = LEO, shown = PRICE) => till.buy(who, PET.kind, PET.id, shown);
  const moves = () => owner.client<{ status: string; why: string | null; way: string }[]>`select status, why, way from game_moves order by created_at`;
  const pets = async (who = LEO) => (await store.purse(who)).items.map((i) => i.id);
  /** What waits becomes due now, and is looked at. */
  const later = async (till: Till) => {
    await till.sweep();
    await owner.client`update game_moves set next_at = now() - interval '1 s' where status = 'pending'`;
    await till.sweep();
  };
  /** What was sent is now too old to arrive. */
  const aged = () => owner.client`update game_moves set sent_at = sent_at - interval '61 s' where status = 'pending'`;
  /** Paid once, given once. */
  const once = async () => {
    expect(service.applied).toHaveLength(1);
    expect(service.of(LEO)).toBe(RICH - PRICE);
    expect(await pets()).toEqual([PET.id]);
  };

  it("sells a thing once: paid, theirs, and known as theirs", async () => {
    const till = open();
    expect(await buy(till)).toBe("given");
    await once();
    expect(told.at(-1)).toMatchObject({ shop: "open", balance: RICH - PRICE, owned: { pet: [PET.id] }, moves: [{ ...PET, amount: -PRICE, state: "done" }] });
    expect(await buy(till)).toBe("owned");
    await once();
  });

  it("a double click and two windows pay once", async () => {
    const till = open();
    const ends = await Promise.all([buy(till), buy(till), buy(till)]);
    expect(ends).toContain("given");
    // The others joined the same payment, or came just after it.
    expect(ends.filter((end) => end !== "given" && end !== "owned")).toEqual([]);
    await once();
  });

  it("two servers at once pay once", async () => {
    const ends = await Promise.all([buy(open()), buy(open()), buy(open())]);
    expect(ends).toContain("given");
    await once();
  });

  it("an answer that is lost, late or unreadable gives neither a free thing nor a second payment", async () => {
    for (const mood of ["lost", "late", "garbage"] as const) {
      await owner.client`truncate game_moves, game_items`;
      service.applied.length = 0;
      service.balances.clear();
      const till = open();
      // Both sendings in a row.
      service.next = [mood, mood];
      const end = await buy(till);
      if (end !== "given") {
        expect(await pets()).toEqual([]);
        expect((await till.purse(LEO)).moves).toMatchObject([{ ...PET, state: "answer" }]);
        await wait(LATE_MS * 2);
        await later(till);
      }
      await once();
    }
  });

  it("a service that is down sells nothing and writes nothing", async () => {
    service.mood = "down";
    expect(await buy(open())).toBe("down");
    expect(await moves()).toEqual([]);
  });

  it("a service that falls during the payment leaves it waiting, and it ends by itself", async () => {
    const till = open();
    service.next = ["down", "down"];
    expect(await buy(till)).toBe("waiting");
    expect(await pets()).toEqual([]);
    // Bought again meanwhile: the same movement.
    expect(await buy(till)).toBe("waiting");
    await later(till);
    await once();
  });

  it("a player who leaves in the middle of a payment finds the thing when they come back", async () => {
    let here = true;
    let opened: () => void = () => undefined;
    service.gate = new Promise((resolve) => (opened = resolve));
    const till = open({ here: () => here });
    const buying = buy(till);
    await expect.poll(() => service.asked.length).toBe(1);
    here = false;
    till.forget(LEO);
    opened();
    await buying;
    expect(told).toEqual([]);
    here = true;
    expect(await till.purse(LEO)).toMatchObject({ balance: RICH - PRICE, owned: { pet: [PET.id] } });
    await once();
  });

  it("a server stopped between the writing and the sending: the next one sends it", async () => {
    await store.order(LEO, { move: "00000000-0000-4000-8000-000000000001", ...PET, amount: PRICE });
    expect(service.asked).toEqual([]);
    await open().sweep();
    await once();
  });

  it("a server stopped after the payment, before the writing: the next one gives the thing, paid once", async () => {
    const broken: TillStore = { ...store, settle: () => Promise.reject(new Error("gone")) };
    expect(await buy(open({ store: broken }))).toBe("waiting");
    expect(service.applied).toHaveLength(1);
    expect(await pets()).toEqual([]);
    await later(open());
    await once();
  });

  it("a refusal after a lost payment is checked in the player's list before it is believed", async () => {
    const till = open();
    service.balances.set(LEO, PRICE);
    // Applied, unheard, and the purse is empty: a service that forgot the number would answer "not enough".
    service.next = ["lost", "lost"];
    expect(await buy(till)).toBe("waiting");
    const roy = royApi({ url: service.url, key: KEY });
    await later(open({ roy: { ...roy, pay: () => Promise.resolve({ paid: false, why: "funds", unsure: false }) } }));
    expect(await pets()).toEqual([PET.id]);
    expect(service.of(LEO)).toBe(0);
  });

  it("gives a purchase up only once nothing of it can still arrive", async () => {
    const till = open();
    service.next = ["down"];
    const roy = royApi({ url: service.url, key: KEY, tryMs: LATE_MS / 2 });
    const emptied = open({
      roy: {
        ...roy,
        pay: (way, move) => {
          // Spent in another game between the reading and the payment.
          service.balances.set(LEO, 10);
          return roy.pay(way, move);
        },
      },
    });
    expect(await buy(emptied)).toBe("waiting");
    expect(await moves()).toMatchObject([{ status: "pending" }]);
    await aged();
    await later(till);
    expect(await moves()).toMatchObject([{ status: "refused", why: "funds" }]);
    expect(await pets()).toEqual([]);
    expect((await till.purse(LEO)).moves).toMatchObject([{ ...PET, state: "refused" }]);
    // Refused for good: the next purchase is another one.
    service.balances.set(LEO, RICH);
    expect(await buy(till)).toBe("given");
    await once();
    expect((await till.purse(LEO)).moves).toMatchObject([{ ...PET, state: "done" }]);
  });

  it("doesn't give a purchase up on a refusal that comes seconds after a lost sending", async () => {
    const till = open();
    service.next = ["down", "down"];
    expect(await buy(till)).toBe("waiting");
    service.balances.set(LEO, 10);
    // The next look, 5 s later: the first sending may still be held somewhere.
    await later(till);
    expect(await moves()).toMatchObject([{ status: "pending" }]);
    // It arrives, and is found.
    const [held] = service.asked;
    service.balances.set(LEO, RICH - PRICE);
    const [row] = await owner.client<{ id: string }[]>`select id from game_moves`;
    service.applied.push({ transactionID: row?.id ?? "", discordID: LEO, amount: PRICE, reason: held?.reason ?? "" });
    await aged();
    await later(till);
    await once();
  });

  /** Asked for more than ten minutes ago, and last sent more than a minute ago. */
  const old = async () => {
    await aged();
    await owner.client`update game_moves set created_at = created_at - interval '11 min' where status = 'pending'`;
  };
  const sent = () => service.asked.length;

  it("gives up a purchase that waited ten minutes and was never paid, without sending it again", async () => {
    const till = open();
    service.next = ["down", "down"];
    expect(await buy(till)).toBe("waiting");
    await old();
    await later(till);
    expect(await moves()).toMatchObject([{ status: "refused", why: "late" }]);
    expect([sent(), service.applied, service.of(LEO), await pets()]).toEqual([0, [], RICH, []]);
    expect(told.at(-1)?.moves).toMatchObject([{ ...PET, state: "refused" }]);
    // For good, and the next one is another purchase.
    await later(till);
    expect(sent()).toBe(0);
    expect(await buy(till)).toBe("given");
    await once();
  });

  it("gives what was paid, found in the player's list after ten minutes", async () => {
    const till = open();
    service.next = ["lost", "lost"];
    expect(await buy(till)).toBe("waiting");
    const before = sent();
    await old();
    await later(till);
    await once();
    expect(sent()).toBe(before);
  });

  it("decides nothing after ten minutes while the list can't be read", async () => {
    const till = open();
    service.next = ["lost", "lost"];
    expect(await buy(till)).toBe("waiting");
    await old();
    service.mood = "down";
    for (let n = 0; n < 3; n++) await later(till);
    expect(await moves()).toMatchObject([{ status: "pending" }]);
    // Nothing left since: the last sending keeps its date.
    expect(await owner.client`select 1 from game_moves where sent_at < now() - interval '60 s'`).toHaveLength(1);
    service.mood = "ok";
    await later(till);
    await once();
  });

  it("doesn't give up, even after ten minutes, a purchase sent less than a minute ago", async () => {
    const till = open();
    service.next = ["down", "down"];
    expect(await buy(till)).toBe("waiting");
    await owner.client`update game_moves set created_at = created_at - interval '11 min'`;
    await later(till);
    expect(await moves()).toMatchObject([{ status: "pending" }]);
    // The held sending arrives now.
    const [row] = await owner.client<{ id: string }[]>`select id from game_moves`;
    service.applied.push({ transactionID: row?.id ?? "", discordID: LEO, amount: PRICE, reason: "" });
    service.balances.set(LEO, RICH - PRICE);
    await aged();
    await later(till);
    await once();
    expect(sent()).toBe(0);
  });

  it("never gives a reward up, however long it waits", async () => {
    await open({ roy: null }).won(LEO, secrets(1));
    await old();
    await later(open());
    expect(service.of(LEO)).toBe(RICH + REWARDS.secret);
  });

  it("says nothing was given to someone erased during their payment", async () => {
    let opened: () => void = () => undefined;
    service.gate = new Promise((resolve) => (opened = resolve));
    const till = open();
    const buying = buy(till);
    await expect.poll(() => service.asked.length).toBe(1);
    await forgetMember(owner.db, LEO);
    opened();
    expect(await buying).toBe("gone");
    expect(lines).not.toContain("ROY movement applied");
    expect(await moves()).toEqual([]);
  });

  it("a purse too small, a changed price, a thing nobody sells, no key: nothing leaves", async () => {
    const till = open();
    service.balances.set(LEO, PRICE - 1);
    expect(await buy(till)).toBe("funds");
    expect(await buy(till, ADA, PRICE - 1)).toBe("price");
    expect(await till.buy(ADA, "pet", "cle", 1)).toBe("unsold");
    expect(await till.buy(ADA, "emote", "nothing", 1)).toBe("unsold");
    expect(await buy(open({ roy: null }), ADA)).toBe("closed");
    service.key = "changed";
    expect(await buy(open(), ADA)).toBe("closed");
    expect(service.asked).toEqual([]);
    expect(await moves()).toEqual([]);
  });

  it("a secret is paid once, said twice at once by two servers", async () => {
    const [a, b] = [open(), open()];
    await Promise.all([a.won(LEO, secrets(1)), b.won(LEO, secrets(1)), a.won(LEO, secrets(1))]);
    await Promise.all([a.sweep(), b.sweep()]);
    await expect.poll(() => service.of(LEO)).toBe(RICH + REWARDS.secret);
    await a.won(LEO, secrets(1));
    await later(a);
    expect(service.applied).toHaveLength(1);
    expect(await moves()).toHaveLength(1);
  });

  it("an erased player who comes back isn't paid again", async () => {
    const till = open();
    await till.won(LEO, secrets(1));
    await expect.poll(async () => (await moves())[0]?.status).toBe("applied");
    await owner.client`delete from game_players where member_id = ${LEO}`;
    expect(await moves()).toEqual([]);
    await store.enter(LEO);
    await till.won(LEO, secrets(1));
    await expect.poll(async () => (await moves())[0]?.status).toBe("applied");
    expect(service.of(LEO)).toBe(RICH + REWARDS.secret);
  });

  it("an empty bank pays nothing and owes everything", async () => {
    service.bank = REWARDS.secret - 1;
    const till = open();
    await till.won(LEO, secrets(1));
    await expect.poll(async () => (await till.purse(LEO)).moves).toMatchObject([{ kind: "secret", state: "bank" }]);
    expect(service.of(LEO)).toBe(RICH);
    service.bank = 1_000;
    await later(till);
    expect(service.of(LEO)).toBe(RICH + REWARDS.secret);
  });

  it("writes rewards without a key, and pays them once there is one", async () => {
    await open({ roy: null }).won(LEO, [{ kind: "letter", id: "first" }]);
    expect(await moves()).toMatchObject([{ status: "pending" }]);
    await open().sweep();
    expect(service.of(LEO)).toBe(RICH + REWARDS.letter);
  });

  it("keeps nothing of someone who asked to be forgotten", async () => {
    await forgetMember(owner.db, LEO);
    const till = open();
    await till.won(LEO, secrets(1));
    expect(await buy(till)).toBe("closed");
    expect(await moves()).toEqual([]);
    expect(service.asked).toEqual([]);
  });
});

describe("what a movement says", () => {
  it("has the same number each time for a reward, and another for anyone else", () => {
    const id = rewardId(LEO, "secret", "la-grotte");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(rewardId(LEO, "secret", "la-grotte")).toBe(id);
    expect(new Set([id, rewardId(ADA, "secret", "la-grotte"), rewardId(LEO, "letter", "la-grotte")]).size).toBe(3);
  });

  it("names what was bought, and never a secret: anyone may read it", () => {
    for (const id of SECRET_IDS) expect(reasonOf({ way: "reward", kind: "secret", id })).toBe("Secret trouvé dans le jeu d'ARCHIVE-9");
    expect(reasonOf({ way: "reward", kind: "letter", id: "first" })).toBe("Première lettre remise dans le jeu d'ARCHIVE-9");
    expect(reasonOf({ way: "purchase", kind: "pet", id: "bloop" })).toBe("Familier « Bloop » acheté dans le jeu d'ARCHIVE-9");
    expect(reasonOf({ way: "purchase", kind: "emote", id: "etoiles" })).toBe("Émote « Pluie d'étoiles » achetée dans le jeu d'ARCHIVE-9");
    for (const kind of ITEM_KINDS)
      for (const [id, name] of Object.entries(ITEM_NAMES[kind])) {
        const reason = reasonOf({ way: "purchase", kind, id });
        expect(reason).toContain(`« ${name} »`);
        expect(reason.length).toBeLessThanOrEqual(200);
      }
  });
});
