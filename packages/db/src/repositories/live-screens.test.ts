import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { createTestDatabase } from "../test-utils.ts";
import { createScreenKey, listScreenKeys, revokeScreenKey, screenKeyOwner, updateScreenKey } from "./live-screens.ts";
import { upsertMember } from "./members.ts";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("le direct: kiosk keys", () => {
  let conn: ReturnType<typeof createDb>;
  let db: ReturnType<typeof createDb>["db"];
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    for (const [id, name] of [["1", "leo"], ["2", "mira"]] as const) {
      await upsertMember(db, { id, username: name, displayName: null, isBot: false, isKnownAiBot: false });
    }
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("keeps only a hash of a key, which opens until revoked", async () => {
    const { id, key } = await createScreenKey(db, "1", "Bureau");
    expect(key.length).toBeGreaterThanOrEqual(32);
    expect(await screenKeyOwner(db, key)).toEqual({ id, memberId: "1" });
    expect(await screenKeyOwner(db, `${key}x`)).toBeNull();
    expect(await screenKeyOwner(db, "short")).toBeNull();

    const [listed] = await listScreenKeys(db);
    expect(listed).toMatchObject({ id, memberId: "1", owner: "leo", name: "Bureau", settings: {}, hint: key.slice(0, 4) });
    expect(listed?.lastUsedAt).not.toBeNull();
    // Used again soon after: still opens, but the row isn't rewritten.
    expect(await screenKeyOwner(db, key)).toEqual({ id, memberId: "1" });
    expect((await listScreenKeys(db))[0]?.lastUsedAt).toEqual(listed?.lastUsedAt);
    expect(JSON.stringify(listed)).not.toContain(key);

    // Its screen can be renamed and follow its own night.
    const night = { start: 23, end: 7, mute: true, dim: true, sunrise: false };
    expect(await updateScreenKey(db, id, { name: "Salon", settings: { night } })).toBe(true);
    expect((await listScreenKeys(db))[0]).toMatchObject({ name: "Salon", settings: { night } });

    expect(await revokeScreenKey(db, id)).toBe("Salon");
    expect(await screenKeyOwner(db, key)).toBeNull();
    expect(await revokeScreenKey(db, id)).toBeNull();
  });
});
