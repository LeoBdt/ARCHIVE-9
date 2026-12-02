import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { createTestDatabase } from "../test-utils.ts";
import { createScreenKey, listScreenKeys, nextScreenNumber, numberScreen, revokeScreenKey, screenKeyOwner } from "./live-screens.ts";
import { upsertMember } from "./members.ts";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("le direct: keys and screens", () => {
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
    const { id, key } = await createScreenKey(db, "1");
    expect(key.length).toBeGreaterThanOrEqual(32);
    expect(await screenKeyOwner(db, key)).toBe("1");
    expect(await screenKeyOwner(db, `${key}x`)).toBeNull();
    expect(await screenKeyOwner(db, "short")).toBeNull();

    const [listed] = await listScreenKeys(db);
    expect(listed).toMatchObject({ id, memberId: "1", name: "leo", hint: key.slice(0, 4) });
    expect(listed?.lastUsedAt).not.toBeNull();
    expect(JSON.stringify(listed)).not.toContain(key);

    expect(await revokeScreenKey(db, id)).toBe(true);
    expect(await screenKeyOwner(db, key)).toBeNull();
    expect(await revokeScreenKey(db, id)).toBe(false);
  });

  it("numbers screens per member, in the order they come, and keeps the number", async () => {
    expect(await nextScreenNumber(db, "1")).toBe(1);
    expect(await numberScreen(db, "page-aaaaaaaa", "1")).toBe(1);
    expect(await numberScreen(db, "page-bbbbbbbb", "1")).toBe(2);
    expect(await numberScreen(db, "page-cccccccc", "2")).toBe(1);
    expect(await numberScreen(db, "page-aaaaaaaa", "1")).toBe(1);
    expect(await nextScreenNumber(db, "1")).toBe(3);
    // Mira signs in on Léo's first browser: it becomes hers.
    expect(await numberScreen(db, "page-aaaaaaaa", "2")).toBe(2);
  });
});
