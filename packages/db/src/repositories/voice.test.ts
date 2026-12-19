import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Database } from "../client.ts";
import { members } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { setDmPrivate } from "./fragments.ts";
import { applyAnalysis, type AnalysisWrite } from "./learning.ts";
import { upsertMember } from "./members.ts";
import { saveMessage } from "./messages.ts";
import { recordWelcomes, welcomeFragments, welcomeMemory, welcomeSkips } from "./voice.ts";

const url = process.env.TEST_DATABASE_URL;
const TOM = "100000000000000001";
const LEA = "100000000000000002";
const MAX = "100000000000000003";
const BOT = "100000000000000004";

describe.skipIf(!url)("voice welcomes", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let db: Database;
  const fact = (memberId: string, content: string, sourceMessageIds: string[], confidence = 0.8): AnalysisWrite["facts"][number] => ({
    memberId,
    category: "other",
    nature: "fact",
    confidence,
    content,
    sourceMessageIds,
    reportedBy: null,
    replacesRef: null,
  });
  const message = (id: string, authorId: string, channelId: string, guildId: string | null) =>
    saveMessage(db, { id, guildId, channelId, authorId, content: "…", replyToId: null, mentionedIds: [], createdAt: new Date() });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    for (const [id, name, isBot] of [[TOM, "tom", false], [LEA, "lea", false], [MAX, "max", false], [BOT, "bot", true]] as const) {
      await upsertMember(db, { id, username: name, displayName: null, isBot, isKnownAiBot: false });
    }
    await message("pub", TOM, "general", "g");
    await message("priv", TOM, "staff", "g");
    await message("dm", TOM, "dm-tom", null);
    await message("lea", LEA, "general", "g");
    await message("max", MAX, "general", "g");
    await applyAnalysis(db, {
      facts: [
        fact(TOM, "Joue à Valorant le soir.", ["pub"]),
        fact(TOM, "Prépare un concours.", ["priv"]),
        fact(TOM, "Collectionne les cailloux.", ["dm"]),
        fact(TOM, "Aime les trains.", ["pub", "dm"]),
        fact(TOM, "Serait pilote, peut-être.", ["pub"], 0.3),
        fact(TOM, "Source disparue.", ["gone"]),
        fact(TOM, "Écrit sur le site : fan de jazz.", []),
        fact(LEA, "Dessine des dragons.", ["lea"]),
        fact(MAX, "Fait du vélo.", ["max"]),
      ],
      retractions: [],
      relationships: [],
      analysedIds: [],
      at: new Date(),
    });
    await setDmPrivate(db, LEA, true);
    await db.update(members).set({ optedOutAt: new Date() }).where(eq(members.id, MAX));
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("only offers sure fragments from channels everyone present can read, never from a DM", async () => {
    const found = await welcomeFragments(db, [TOM, LEA, MAX], ["general"]);
    // Private DMs only concern DMs: the dossier stays open in voice.
    expect(found.map((f) => f.content).sort()).toEqual(["Dessine des dragons.", "Joue à Valorant le soir.", "Écrit sur le site : fan de jazz."]);
    expect(found.find((f) => f.content.startsWith("Joue"))).toMatchObject({ memberId: TOM, nature: "fact", confidence: 0.8, reportedByName: null, readAt: null });
    const everyoneSeesStaff = await welcomeFragments(db, [TOM], ["general", "staff"]);
    expect(everyoneSeesStaff.map((f) => f.content).sort()).toEqual(["Joue à Valorant le soir.", "Prépare un concours.", "Écrit sur le site : fan de jazz."]);
    expect(await welcomeFragments(db, [TOM], [])).toEqual([]);
    expect(await welcomeFragments(db, [], ["general"])).toEqual([]);
  });

  it("says when it last read each fragment to them", async () => {
    const before = await welcomeFragments(db, [TOM], ["general"]);
    const ref = before[0]?.ref ?? null;
    await recordWelcomes(db, [
      { memberId: TOM, factRef: ref, said: "Tom ! Valorant, encore ?" },
      { memberId: LEA, factRef: null, said: "Salut Léa." },
    ]);
    const after = await welcomeFragments(db, [TOM], ["general"]);
    expect(after.find((f) => f.ref === ref)?.readAt).toBeInstanceOf(Date);
    expect(after.filter((f) => f.readAt === null).map((f) => f.ref)).toEqual(before.slice(1).map((f) => f.ref));
    await recordWelcomes(db, []);
  });

  it("remembers what it said lately, to everyone and to each", async () => {
    await recordWelcomes(db, [{ memberId: TOM, factRef: null, said: null }]);
    const tom = await welcomeMemory(db, TOM, new Date());
    expect(tom.toGuest).toEqual(["Tom ! Valorant, encore ?"]);
    expect(tom.recent.sort()).toEqual(["Salut Léa.", "Tom ! Valorant, encore ?"]);
    expect(tom.lately).toBe(2);
    expect(tom.lastAt).toBeInstanceOf(Date);
    const later = await welcomeMemory(db, TOM, new Date(Date.now() + 13 * 60 * 60_000));
    expect(later.lately).toBe(0);
    expect(await welcomeMemory(db, MAX, new Date())).toMatchObject({ toGuest: [], lately: 0, lastAt: null });
  });

  it("knows who gets no welcome", async () => {
    expect(await welcomeSkips(db, [TOM, LEA, MAX, BOT])).toEqual(new Set([MAX]));
    expect(await welcomeSkips(db, [])).toEqual(new Set());
  });
});
