import { createDb, GAME_DB_ROLE } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { describe, expect, it } from "vitest";
import { prepareGameUser } from "./game-user.ts";

const base = process.env.TEST_DATABASE_URL;

describe.skipIf(!base)("the game's database user, made at start-up", () => {
  it("never stops the bot, and never writes the password down", async () => {
    const test = await createTestDatabase(base ?? "");
    const { client, close } = createDb(test.url);
    const lines: string[] = [];
    const log = { info: (text: string) => lines.push(text), error: (what: object, text: string) => lines.push(JSON.stringify(what) + text) };
    try {
      for (const wrong of ["short", "it's-a-quote-in-a-password", "symbols+and/slashes=in+it", " spaces around it "]) {
        expect(await prepareGameUser(client, wrong, log), wrong).toBe(false);
        expect(lines.at(-1)).toContain("GAME_DB_PASSWORD");
        expect(lines.join()).not.toContain(wrong);
      }
      expect(await prepareGameUser(client, "p".repeat(24), log)).toBe(true);
      expect(await client`select from pg_roles where rolname = ${GAME_DB_ROLE}`).toHaveLength(1);
      // The database refuses it: the same.
      await client.unsafe("alter table game_items rename to elsewhere");
      expect(await prepareGameUser(client, "q".repeat(24), log)).toBe(false);
      expect(lines.join()).not.toContain("q".repeat(24));
    } finally {
      await close();
      await test.drop();
    }
  });
});
