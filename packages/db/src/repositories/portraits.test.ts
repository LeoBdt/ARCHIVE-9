import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { gamePortraits, members } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { ensureWebRole, WEB_DB_ROLE } from "../web-role.ts";
import { answerPortrait, askPortrait, dropOldPortraits, portraitOf, portraitsCost, portraitStands, takePortrait } from "./portraits.ts";
import { forgetMember, optBackIn } from "./profiles.ts";

const base = process.env.TEST_DATABASE_URL;
const LIMITS = { waitMs: 60_000, perDay: 3 };
const code = { head: "none" };

describe.skipIf(!base)("a profile picture shown to the model", () => {
  let test: Awaited<ReturnType<typeof createTestDatabase>>;
  /** As the bot connects, and as the site does. */
  let bot: ReturnType<typeof createDb>;
  let site: ReturnType<typeof createDb>;
  beforeAll(async () => {
    test = await createTestDatabase(base ?? "");
    bot = createDb(test.url);
    await bot.db.insert(members).values(["1", "2"].map((id) => ({ id, username: `member-${id}`, avatar: `aa${id}` })));
    const password = "p".repeat(24);
    await ensureWebRole(bot.client, password);
    const url = new URL(test.url);
    url.username = WEB_DB_ROLE;
    url.password = password;
    site = createDb(url.toString());
  });
  afterAll(async () => {
    await site.close();
    await bot.close();
    await test.drop();
  });
  beforeEach(() => bot.db.delete(gamePortraits));

  const ask = (memberId = "1", avatar = `aa${memberId}`) => askPortrait(site.db, { memberId, avatar, code }, LIMITS);
  const age = (ms: number) => bot.db.update(gamePortraits).set({ askedAt: sql`${gamePortraits.askedAt} - ${`${String(ms)} milliseconds`}::interval` });
  const rows = () => bot.db.select().from(gamePortraits);

  it("goes from the site to the bot and back, once", async () => {
    expect(await portraitOf(site.db, "1", "aa1", LIMITS.waitMs)).toBeNull();
    // A double click makes one request.
    expect(await Promise.all([ask(), ask()])).toEqual(["asked", "asked"]);
    const [first, second] = await Promise.all([takePortrait(bot.db, LIMITS.waitMs), takePortrait(bot.db, LIMITS.waitMs)]);
    const taken = first ?? second;
    expect([first, second].filter(Boolean)).toHaveLength(1);
    expect(taken).toMatchObject({ memberId: "1", avatar: "aa1", code });
    expect(await portraitOf(site.db, "1", "aa1", LIMITS.waitMs)).toMatchObject({ status: "asking" });
    await answerPortrait(bot.db, taken?.id ?? "", { status: "redo", look: { head: "cap" }, subject: "person", says: "Une casquette.", costUsd: 0.0011 });
    // Asked again about the same picture: the answer is there, nothing leaves.
    expect(await ask()).toBe("asked");
    expect(await takePortrait(bot.db, LIMITS.waitMs)).toBeNull();
    expect(await portraitOf(site.db, "1", "aa1", LIMITS.waitMs)).toMatchObject({ status: "redo", look: { head: "cap" }, says: "Une casquette." });
    expect(await portraitsCost(site.db)).toBeCloseTo(0.0011);
  });

  it("never sends one that waited too long", async () => {
    await ask();
    await age(LIMITS.waitMs + 1_000);
    expect(await portraitOf(site.db, "1", "aa1", LIMITS.waitMs)).toMatchObject({ status: "down" });
    expect(await takePortrait(bot.db, LIMITS.waitMs)).toBeNull();
    // It doesn't stand in the way of the next one either, bot or no bot.
    expect(await ask()).toBe("asked");
    await age(LIMITS.waitMs + 1_000);
    expect(await ask()).toBe("asked");
    expect((await rows()).map((r) => r.status).sort()).toEqual(["unsent", "unsent", "waiting"]);
    // Sent, and the bot fell before the answer.
    await takePortrait(bot.db, LIMITS.waitMs);
    await age(LIMITS.waitMs + 1_000);
    expect(await ask()).toBe("asked");
    expect((await rows()).map((r) => r.status).sort()).toEqual(["down", "unsent", "unsent", "waiting"]);
  });

  it("doesn't let one leave that took too long to load", async () => {
    await ask();
    const taken = await takePortrait(bot.db, LIMITS.waitMs);
    await age(LIMITS.waitMs + 1_000);
    expect(await portraitStands(bot.db, taken?.id ?? "", LIMITS.waitMs)).toBe(false);
  });

  it("stops at so many a day, not counting those no model had", async () => {
    for (const status of ["down", "cap", "down", "unsent", "down"]) {
      expect(await ask()).toBe("asked");
      await bot.db.update(gamePortraits).set({ status }).where(eq(gamePortraits.status, "waiting"));
    }
    expect(await ask()).toBe("many");
    expect(await ask("2")).toBe("asked");
    await age(86_400_000);
    expect(await ask()).toBe("asked");
    await dropOldPortraits(bot.db);
    expect((await rows()).map((r) => [r.memberId, r.status]).sort()).toEqual([["1", "waiting"], ["2", "waiting"]]);
  });

  it("refuses a picture that isn't theirs", async () => {
    for (const [id, avatar] of [["1", "aa2"], ["1", "bbb"], ["999", "aa1"]] as const) expect(await ask(id, avatar)).toBe("gone");
    expect(await rows()).toEqual([]);
  });

  it("goes when they ask to be forgotten, and isn't sent if it was about to be", async () => {
    await ask();
    const taken = await takePortrait(bot.db, LIMITS.waitMs);
    expect(await portraitStands(bot.db, taken?.id ?? "", LIMITS.waitMs)).toBe(true);
    await forgetMember(bot.db, "1");
    expect(await portraitStands(bot.db, taken?.id ?? "", LIMITS.waitMs)).toBe(false);
    await answerPortrait(bot.db, taken?.id ?? "", { status: "ok", subject: "person", says: "…" });
    expect(await rows()).toEqual([]);
    expect(await ask()).toBe("forgotten");
    await optBackIn(bot.db, "1");
    await bot.db.update(members).set({ avatar: "aa1" }).where(eq(members.id, "1"));
    expect(await ask()).toBe("asked");
  });
});
