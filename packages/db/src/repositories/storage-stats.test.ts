import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Database } from "../client.ts";
import { createTestDatabase } from "../test-utils.ts";
import { deleteFact, dossierFacts, storageStats } from "./fragments.ts";
import { applyAnalysis, correctOwnFact, type AnalysisWrite } from "./learning.ts";
import { saveMessage } from "./messages.ts";
import { upsertMember } from "./members.ts";

const url = process.env.TEST_DATABASE_URL;
const TOM = "100000000000000001";

describe.skipIf(!url)("storage stats", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let db: Database;
  const fact = (content: string, sourceMessageIds: string[]): AnalysisWrite["facts"][number] => ({
    memberId: TOM,
    category: "other",
    nature: "fact",
    confidence: 0.8,
    content,
    sourceMessageIds,
    reportedBy: null,
    replacesRef: null,
  });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    await upsertMember(db, { id: TOM, username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    for (const id of ["m1", "m2", "m3", "m4", "m5"]) {
      await saveMessage(db, { id, guildId: "g", channelId: "c", authorId: TOM, content: `message ${id}`, replyToId: null, mentionedIds: [], createdAt: new Date() });
    }
    // m1 cited twice, m2 by a fragment corrected later, m3 by a deleted one,
    // "gone" is not a stored message, m4 and m5 are cited by nothing.
    await applyAnalysis(db, {
      facts: [fact("Aime les pâtes.", ["m1"]), fact("Fait du vélo.", ["m1", "m2", "gone"]), fact("A un chat.", ["m3"])],
      retractions: [],
      relationships: [],
      analysedIds: [],
      at: new Date(),
    });
    const facts = await dossierFacts(db, TOM);
    const velo = facts.find((f) => f.content === "Fait du vélo.");
    const chat = facts.find((f) => f.content === "A un chat.");
    await correctOwnFact(db, TOM, velo?.id ?? "", "Fait du vélo le dimanche.", "plus précis", "site");
    await deleteFact(db, chat?.id ?? "", "archive-9", { memberId: TOM, op: "delete", status: "done", reason: "bruit", details: {}, run: "nightly" });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("counts each stored message cited by any version of a fragment once", async () => {
    const { counts } = await storageStats(db);
    // The count it replaced, one lookup per message.
    const [old] = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from messages
      where exists (select 1 from profile_facts f where f.source_message_ids @> array[messages.id])`);
    expect(counts.source_messages).toBe(3);
    expect(counts.source_messages).toBe(old?.n);
  });
});
