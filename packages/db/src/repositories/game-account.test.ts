import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "../client.ts";
import { ensureGameRole, GAME_DB_ROLE } from "../game-role.ts";
import { gameDiscoveries, gameItems, gamePlayers, members, settingChanges, settings } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { openGameStore, type GameStore } from "../game-store.ts";
import { gamePlayerIds, readGameAccount } from "./game-account.ts";
import { forgetMember, optBackIn } from "./profiles.ts";
import { channelPlaces } from "./world.ts";

const base = process.env.TEST_DATABASE_URL;
const PASSWORD = "p".repeat(24);
const at = (minute: number) => new Date(Date.UTC(2026, 11, 31, 10, minute));

describe.skipIf(!base)("what the game keeps of a player", () => {
  let test: Awaited<ReturnType<typeof createTestDatabase>>;
  let owner: ReturnType<typeof createDb>;
  /** As the game's server connects. */
  let game: GameStore;
  /** The same user, to ask for what it may not have. */
  let asGame: ReturnType<typeof createDb>;
  beforeAll(async () => {
    test = await createTestDatabase(base ?? "");
    owner = createDb(test.url);
    await owner.db.insert(members).values(["1", "2", "3"].map((id) => ({ id, username: `member-${id}` })));
    await ensureGameRole(owner.client, PASSWORD);
    // Every start of the bot does it again.
    await ensureGameRole(owner.client, PASSWORD);
    const url = new URL(test.url);
    url.username = GAME_DB_ROLE;
    url.password = PASSWORD;
    game = openGameStore(url.toString());
    asGame = createDb(url.toString(), { max: 1 });
  });
  afterAll(async () => {
    await game.close();
    await asGame.close();
    await owner.close();
    await test.drop();
  });

  it("finds it all again, with the first date of each discovery", async () => {
    const { db } = owner;
    expect(await readGameAccount(db, "1")).toBeNull();
    expect(await game.enter("1")).toEqual({ found: [], owned: [], pets: [], emotes: [], look: null, pet: null, options: null, notes: null, pose: null });
    await game.discover("1", [{ kind: "sub", id: "mill", at: at(1) }, { kind: "secret", id: "la-grotte", at: at(2) }]);
    await game.discover("1", [{ kind: "sub", id: "mill", at: at(9) }]);
    expect(await game.save("1", { look: { skin: "#aabbcc" }, pet: "renard", pose: [1, 2, 3, 0, 0] })).toBe(true);
    expect(await game.save("1", { options: { amb: false } })).toBe(true);
    await db.insert(gameItems).values([{ memberId: "1", kind: "piece", itemId: "head:crown" }, { memberId: "1", kind: "emote", itemId: "dragon" }]);
    expect(await game.enter("1")).toEqual({
      found: [{ kind: "sub", id: "mill", at: at(1) }, { kind: "secret", id: "la-grotte", at: at(2) }],
      owned: ["head:crown"],
      pets: [],
      emotes: ["dragon"],
      look: { skin: "#aabbcc" },
      pet: "renard",
      options: { amb: false },
      notes: null,
      pose: [1, 2, 3, 0, 0],
    });
    expect(await readGameAccount(db, "1")).toEqual(await game.enter("1"));
    expect(await gamePlayerIds(db)).toEqual(new Set(["1"]));
  });

  it("goes with the rest when someone asks to be forgotten, and doesn't come back by itself", async () => {
    const { db } = owner;
    await game.enter("2");
    await game.discover("2", [{ kind: "sub", id: "farm", at: at(1) }]);
    await owner.db.insert(gameItems).values({ memberId: "2", kind: "pet", itemId: "renard" });
    await forgetMember(owner.db, "2");
    for (const table of [gamePlayers, gameDiscoveries, gameItems]) expect((await owner.db.select().from(table)).filter((r) => r.memberId === "2")).toEqual([]);
    // Their page is still open: what it goes on sending is lost.
    await game.discover("2", [{ kind: "sub", id: "well", at: at(2) }]);
    expect(await game.save("2", { pet: "roy" })).toBe(false);
    expect(await game.enter("2")).toBeNull();
    expect(await gamePlayerIds(db)).toEqual(new Set(["1"]));
    await optBackIn(owner.db, "2");
    expect(await game.enter("2")).toMatchObject({ found: [], pet: null });
  });

  it.each([["who never came", false], ["who has an account", true]])("keeps nothing of someone %s and comes in during their erasure", async (_, known) => {
    const { db, client } = owner;
    if (known) await game.enter("3");
    // The erasure reads the units' notes after it erased the game: held there, it isn't over.
    const { promise: over, resolve: release } = Promise.withResolvers<undefined>();
    const { promise: held, resolve: hold } = Promise.withResolvers<undefined>();
    const holding = client.begin(async (tx) => {
      await tx`lock table unit_notes in access exclusive mode`;
      hold(undefined);
      await over;
    });
    await held;
    const waiting = (count: number) =>
      vi.waitFor(async () => {
        const [row] = await client<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
        expect(row?.n).toBe(count);
      }, 5_000);
    const erasing = forgetMember(db, "3");
    await waiting(1);
    const entering = game.enter("3");
    await waiting(2);
    release(undefined);
    await Promise.all([holding, erasing]);
    expect(await entering).toBeNull();
    expect(await gamePlayerIds(db)).toEqual(new Set(["1", "2"]));
    await optBackIn(db, "3");
  });

  it("lets an erasure and the end of a purchase meet", async () => {
    const { db, client } = owner;
    await game.enter("3");
    const order = await game.order("3", { move: "00000000-0000-4000-8000-000000000003", kind: "pet", id: "renard", amount: 10 });
    expect(order).toMatchObject({ move: expect.any(String) as string });
    const { promise: over, resolve: release } = Promise.withResolvers<undefined>();
    const { promise: held, resolve: hold } = Promise.withResolvers<undefined>();
    const holding = client.begin(async (tx) => {
      await tx`select from game_moves for update`;
      hold(undefined);
      await over;
    });
    await held;
    const waiting = (count: number) =>
      vi.waitFor(async () => {
        const [row] = await client<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
        expect(row?.n).toBe(count);
      }, 5_000);
    const settling = game.settle("00000000-0000-4000-8000-000000000003", "3");
    await waiting(1);
    const erasing = forgetMember(db, "3");
    await waiting(2);
    release(undefined);
    await holding;
    const ends = await Promise.allSettled([settling, erasing]);
    expect(ends.map((e) => e.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await game.settle("00000000-0000-4000-8000-000000000003", "3")).toBe("gone");
    await optBackIn(db, "3");
  });

  it("refuses a way or a status it doesn't know", async () => {
    const { client } = owner;
    await game.enter("1");
    const move = (way: string, status: string) => client`insert into game_moves (id, member_id, way, kind, item_id, amount, status) values (gen_random_uuid(), '1', ${way}, 'pet', 'x', 1, ${status})`;
    await expect(move("rewards", "pending")).rejects.toThrow(/game_moves_way/);
    await expect(move("reward", "paid")).rejects.toThrow(/game_moves_status/);
  });

  it("takes nothing for someone who opted out, whatever row is left", async () => {
    const { db } = owner;
    await game.enter("3");
    expect(await game.remaining(["1", "3", "999"])).toEqual(new Set(["1", "3"]));
    await db.update(members).set({ optedOutAt: at(1) }).where(eq(members.id, "3"));
    expect(await game.save("3", { pet: "roy" })).toBe(false);
    await game.discover("3", [{ kind: "sub", id: "mill", at: at(1) }]);
    expect((await db.select().from(gameDiscoveries)).filter((d) => d.memberId === "3")).toEqual([]);
    expect(await game.remaining(["1", "3"])).toEqual(new Set(["1"]));
    expect(await game.enter("3")).toBeNull();
    expect(await gamePlayerIds(db)).toEqual(new Set(["1", "2"]));
  });

  it("keeps nothing of someone the bot doesn't know", async () => {
    expect(await game.enter("999")).toBeNull();
  });

  it("gives the game's user its own tables, and no more", async () => {
    const { client } = asGame;
    for (const query of ["select * from messages", "select * from profile_facts", "select username from members", "select * from settings", "select * from setting_changes", "update members set opted_out_at = null", "delete from members", "insert into bot_events (kind, summary) values ('x', 'x')", "delete from game_moves", "delete from game_paid_out"]) {
      await expect(client.unsafe(query), query).rejects.toThrow(/permission denied/);
    }
    await expect(client`select id, opted_out_at from members where id = '1'`).resolves.toHaveLength(1);
    await expect(ensureGameRole(owner.client, "short")).rejects.toThrow(/GAME_DB_PASSWORD/);
  });

  it("ranks the public channels like the site does, and says nothing of the others", async () => {
    const { db } = owner;
    expect(await game.channels()).toEqual([]);
    const key = "listened_channel_ids";
    await db.insert(settingChanges).values([
      { key, before: null, after: ["10", "20"], createdAt: at(1) },
      { key, before: ["10", "20"], after: ["20", "30", "40"], createdAt: at(2) },
      { key: "paused", before: true, after: ["99"], createdAt: at(2) },
      { key, before: ["40", "30", "20"], after: ["50"], createdAt: at(3) },
    ]);
    const listened = ["60", "50"];
    const room = (id: string, more: object) => ({ id, name: id, category: null, ...more });
    const directory = [room("10", { isPublic: true }), room("20", { isPublic: false }), room("30", {}), room("40", { isPublic: true, voice: true }), room("50", { isPublic: true, voice: false }), room("60", { isPublic: true }), room("70", { isPublic: true })];
    await db.insert(settings).values([{ key, value: listened }, { key: "channel_directory", value: directory }]);
    const places = await channelPlaces(db, listened);
    const open = ["10", "50", "60"];
    expect(await game.channels()).toEqual(places.flatMap((id, place) => (open.includes(id) ? [{ id, place }] : [])));
    expect(places).toEqual(["10", "20", "30", "40", "50", "60"]);
  });
});
