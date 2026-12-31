import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PRIVATE_DM_MARK } from "@archive-9/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.ts";
import { runMigrations } from "./migrate.ts";
import { aiExchanges, aiUsage, decisions, members, messageImages, messages, relationships, type DecisionDetails } from "./schema.ts";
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

  it("puts the images of private DMs with their answer, only when what was seen says which", async () => {
    const { db } = conn;
    const start = Date.UTC(2026, 11, 2, 12);
    const at = (seconds: number) => new Date(start + seconds * 1000);
    /** A Discord ID made at that time. */
    const idAt = (seconds: number) => String((BigInt(at(seconds).getTime()) - 1420070400000n) << 22n);
    const call = async (task: "vision" | "reply", runId: string, seconds: number, exchange: { read?: string; wrote?: string } = {}, status: "ok" | "error" = "ok") => {
      const [row] = await db.insert(aiUsage).values({ runId, task, provider: "p", model: "m", durationMs: 1, status, detail: task === "vision" ? "image image" : null, createdAt: at(seconds) }).returning({ id: aiUsage.id });
      await db.insert(aiExchanges).values({ usageId: row?.id ?? "", request: { messages: [{ role: "user", content: exchange.read ?? "" }] }, steps: exchange.wrote ? [{ text: exchange.wrote, reasoning: null, toolCalls: [], toolResults: [] }] : [] });
      return runId;
    };
    const answer = async (seconds: number, read: string, guildId: string | null = null, details: DecisionDetails | null = { private: true }) => {
      const runId = await call("reply", randomUUID(), seconds + 30, { read });
      await db.insert(decisions).values({ runId, messageId: idAt(seconds), channelId: "c", guildId, authorId: "1", outcome: "replied", details, createdAt: at(seconds + 31) });
      return runId;
    };
    const sight = (what: string) => `Une capture d'écran : ${what}, avec "des guillemets" et du texte en dessous.`;
    const line = (what: string) => `[Lou] : regarde [image : ${sight(what)}]`;

    const secret = await answer(0, line("le secret"));
    // The first model failed: both calls are the same look.
    const look = await call("vision", randomUUID(), 5, {}, "error");
    await call("vision", look, 6, { wrote: sight("le secret").replace(" : ", " :\n") });
    const left = [
      // Someone else's, meanwhile.
      await call("vision", randomUUID(), 7, { wrote: sight("ailleurs") }),
      // Before the message, and after the answer.
      await call("vision", randomUUID(), -60, { wrote: sight("le secret") }),
      await call("vision", randomUUID(), 60, { wrote: sight("le secret") }),
      // Too short to tell.
      await call("vision", randomUUID(), 8, { wrote: "Une capture" }),
    ];
    // Stored: it came from elsewhere.
    await db.insert(members).values({ id: "100000000000000013", username: "i" });
    await db.insert(messages).values({ id: "m-image", channelId: "c", guildId: "g", authorId: "100000000000000013", content: "", createdAt: at(0) });
    await db.insert(messageImages).values({ id: "i1", messageId: "m-image", url: "u", kind: "image", description: sight("publique") });
    await answer(1000, line("publique"));
    left.push(await call("vision", randomUUID(), 1005, { wrote: sight("publique") }));
    // An open DM, and a channel.
    await answer(2000, line("ouvert"), null, null);
    left.push(await call("vision", randomUUID(), 2005, { wrote: sight("ouvert") }));
    await answer(3000, line("salon"), "g", null);
    left.push(await call("vision", randomUUID(), 3005, { wrote: sight("salon") }));
    // Two answers read it: nobody can say whose it was.
    await answer(4000, line("deux fois"));
    await answer(4001, line("deux fois"));
    left.push(await call("vision", randomUUID(), 4005, { wrote: sight("deux fois") }));

    const correction = await readFile(new URL("../migrations/0039_private_dm_images.sql", import.meta.url), "utf8");
    for (const changed of [2, 0]) expect((await conn.client.unsafe(correction)).count).toBe(changed);
    const seen = await db.select({ run: aiUsage.runId, detail: aiUsage.detail }).from(aiUsage).where(eq(aiUsage.task, "vision"));
    expect(seen.filter((u) => u.run === secret).map((u) => u.detail)).toEqual([`image image · ${PRIVATE_DM_MARK}`, `image image · ${PRIVATE_DM_MARK}`]);
    expect(seen.filter((u) => u.run !== secret).sort((a, b) => a.run.localeCompare(b.run))).toEqual(left.map((run) => ({ run, detail: "image image" })).sort((a, b) => a.run.localeCompare(b.run)));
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
