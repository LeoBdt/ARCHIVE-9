import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseGameEnv } from "./env.ts";
import { royApi } from "./roy.ts";
import { fakeRoy, KEY, LATE_MS, type FakeRoy } from "./testing/fake-roy.ts";

const LEO = "100000000000000001";
let service: FakeRoy;
let logged: string[];
beforeEach(async () => {
  service = await fakeRoy();
  logged = [];
});
afterEach(() => service.close());

const api = (key = KEY) => royApi({ url: `${service.url}/`, key, tryMs: LATE_MS / 2, log: (what, text) => logged.push(JSON.stringify(what) + text) });
const move = (amount = 300) => ({ id: randomUUID(), memberId: LEO, amount, reason: "Essai" });

describe("the ROY service", () => {
  it("takes a payment and gives a reward", async () => {
    expect(await api().pay("purchase", move())).toEqual({ paid: true, balance: 700 });
    expect(await api().pay("reward", move(150))).toEqual({ paid: true, balance: 850 });
    expect(await api().balance(LEO)).toEqual({ balance: 850 });
  });

  it("asks again with the same number when the answer is lost, late or unreadable, and it is paid once", async () => {
    for (const mood of ["lost", "late", "garbage"] as const) {
      const before = service.of(LEO);
      service.next = [mood];
      const sent = move(100);
      expect(await api().pay("purchase", sent)).toMatchObject({ paid: true });
      expect(service.asked.filter((a) => a.transactionID === sent.id)).toHaveLength(2);
      // The late one is applied after all of this.
      await expect.poll(() => service.of(LEO)).toBe(before - 100);
    }
    await new Promise((resolve) => setTimeout(resolve, LATE_MS));
    expect(service.applied).toHaveLength(3);
  });

  it("doesn't know when nobody answers, and says no when the service does", async () => {
    service.mood = "down";
    expect(await api().pay("purchase", move())).toEqual({ paid: null });
    expect(await api().balance(LEO)).toEqual({ why: "down" });
    expect(await api().knows(LEO, randomUUID(), new Date())).toBeNull();
    service.mood = "ok";
    expect(await api().pay("purchase", move(5_000))).toEqual({ paid: false, why: "funds", unsure: false });
    service.bank = 0;
    service.next = ["down"];
    expect(await api().pay("reward", move())).toEqual({ paid: false, why: "bank", unsure: true });
  });

  it("finds a movement in the player's list", async () => {
    const sent = move();
    await api().pay("purchase", sent);
    expect(await api().knows(LEO, sent.id, new Date())).toBe(true);
    expect(await api().knows(LEO, randomUUID(), new Date())).toBe(false);
  });

  it("never says its key, and takes it nowhere else", async () => {
    const wrong = api("another-secret-key");
    expect(await wrong.pay("purchase", move())).toEqual({ paid: false, why: "key", unsure: false });
    expect(await wrong.balance(LEO)).toEqual({ why: "key" });
    for (const mood of ["down", "late", "garbage", "moved"] as const) {
      service.mood = mood;
      await api().pay("purchase", move());
      await api().balance(LEO);
    }
    expect(logged.length).toBeGreaterThan(5);
    expect(logged.join()).not.toMatch(/fake-key|another-secret|Bearer/);
  });

  it("starts without a key, and doesn't quote a wrong one", () => {
    const env = { SITE_URL: "https://archive.example.org", GAME_SECRET: "s".repeat(32) };
    expect(parseGameEnv({ ...env, ROY_API_URL: "", ROY_API_KEY: "" })).toMatchObject({ ROY_API_URL: undefined, ROY_API_KEY: undefined });
    expect(() => parseGameEnv({ ...env, ROY_API_KEY: "se cret\n" })).toThrow(/ROY_API_KEY/);
    expect(() => parseGameEnv({ ...env, ROY_API_KEY: "se cret\n" })).not.toThrow(/cret/);
    // In clear over the network, it would be anyone's.
    expect(() => parseGameEnv({ ...env, ROY_API_URL: "http://roy.example.org" })).toThrow(/ROY_API_URL/);
  });
});
