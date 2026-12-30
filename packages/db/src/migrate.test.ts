import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.ts";
import { runMigrations } from "./migrate.ts";
import { decisions, members, messages, relationships, type DecisionDetails } from "./schema.ts";
import { createTestDatabase } from "./test-utils.ts";

const baseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!baseUrl)("database schema", () => {
  let url: string;
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(baseUrl ?? "");
    url = test.url;
    drop = test.drop;
    conn = createDb(url, { max: 1 });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("applies migrations twice without error", async () => {
    await expect(runMigrations(url)).resolves.toBeUndefined();
  });

  it("marks the unmarked decisions of DMs since they were made private, and nothing else", async () => {
    const { db } = conn;
    const [CLOSED, OPEN] = ["100000000000000011", "100000000000000012"];
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 12, minutes));
    await db.insert(members).values([{ id: CLOSED, username: "c", dmPrivateAt: at(10) }, { id: OPEN, username: "o" }]);
    const row = (messageId: string, authorId: string, guildId: string | null, minutes: number, details: DecisionDetails | null = null) => ({ messageId, channelId: "c", guildId, authorId, outcome: "offline" as const, details, createdAt: at(minutes) });
    await db.insert(decisions).values([
      row("before", CLOSED, null, 5, { context: ["avant"] }),
      row("failed", CLOSED, null, 15, { context: ["en panne"] }),
      row("paused", CLOSED, null, 16),
      row("marked", CLOSED, null, 17, { sent: "yo", private: true }),
      row("server", CLOSED, "g", 18),
      row("other", OPEN, null, 19),
    ]);
    const correction = await readFile(new URL("../migrations/0038_private_dm_decisions.sql", import.meta.url), "utf8");
    // Twice: it changes nothing the second time.
    for (const changed of [2, 0]) expect((await conn.client.unsafe(correction)).count).toBe(changed);
    const rows = await db.select({ id: decisions.messageId, details: decisions.details }).from(decisions).orderBy(decisions.createdAt);
    expect(rows).toEqual([
      { id: "before", details: { context: ["avant"] } },
      { id: "failed", details: { context: ["en panne"], private: true } },
      { id: "paused", details: { private: true } },
      { id: "marked", details: { sent: "yo", private: true } },
      { id: "server", details: null },
      { id: "other", details: null },
    ]);
  });

  it("enforces the affinity range", async () => {
    await conn.db.insert(members).values({ id: "100000000000000001", username: "a" });
    await expect(
      conn.db.insert(relationships).values({ memberId: "100000000000000001", affinity: 150 }),
    ).rejects.toThrow();
  });

  it("deletes a member's messages with the member", async () => {
    const { db } = conn;
    await db.insert(members).values({ id: "100000000000000002", username: "b" });
    await db.insert(messages).values({
      id: "200000000000000001",
      channelId: "300000000000000001",
      authorId: "100000000000000002",
      content: "salut",
      createdAt: new Date(),
    });
    await db.delete(members).where(eq(members.id, "100000000000000002"));
    const rows = await db.select().from(messages).where(eq(messages.authorId, "100000000000000002"));
    expect(rows).toHaveLength(0);
  });
});
