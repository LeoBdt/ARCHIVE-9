import { createDb, recordDecision, recordEvent, saveSetting, upsertMember, writeUnitNote, addUnitTask } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dayLines, mindOf, whenWords } from "./minds.ts";

const url = process.env.TEST_DATABASE_URL;

describe("a unit's day in lines", () => {
  it("leaves the zeros out, and is empty for an empty day", () => {
    expect(dayLines({ unit: 3, figures: [{ label: "dossiers rangés", value: 4 }, { label: "morceaux ratés", value: 0 }, { label: "tâches faites", value: 1 }], signals: ["Refusé par un admin."] })).toEqual(["dossiers rangés : 4, tâches faites : 1", "Refusé par un admin."]);
    expect(dayLines({ unit: 3, figures: [{ label: "dossiers rangés", value: 0 }], signals: [] })).toEqual([]);
  });

  it("says when, on the local clock", () => {
    const now = new Date("2026-12-22T21:30:00Z");
    const said = (at: string) => whenWords(new Date(at), now, "Europe/Paris");
    expect([said("2026-12-22T21:45:00Z"), said("2026-12-22T23:30:00Z"), said("2026-12-24T09:00:00Z")]).toEqual(["aujourd'hui à 22:45", "demain à 00:30", "le 24/12 à 10:00"]);
  });
});

describe.skipIf(!url)("a unit's mind", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("holds its notes, its day, its plan and who speaks to it, read again each time", async () => {
    const { db } = conn;
    const deps = { db, timezone: "Europe/Paris", accounts: { line: () => null } };
    expect(await mindOf(deps, 8)).toEqual({ memory: [], self: [], method: null, day: [], plan: [], person: null });
    await upsertMember(db, { id: "1", username: "lou", displayName: "Lou", isBot: false, isKnownAiBot: false });
    await saveSetting(db, "channelDirectory", [{ id: "c1", name: "général", category: null, isPublic: true }], null);
    for (const [kind, content] of [["memory", "Lou m'a offert une clé."], ["self", "J'aime le bruit des ventilateurs."], ["method", "Je donne la cause d'abord."]] as const) await writeUnitNote(db, { unit: 8, kind, content, reason: "r" });
    await recordEvent(db, { kind: "error", summary: "Panne de la recherche", data: {} });
    await addUnitTask(db, { unit: 8, kind: "health_check", target: {}, origin: "order", askedBy: "1" });
    await recordDecision(db, { messageId: "x", channelId: "c1", channelName: "général", guildId: "g", authorId: "1", outcome: "unit", content: "ça va ?", details: { unit: 8, sent: "Ça tourne." } });
    const mind = await mindOf(deps, 8, { id: "1", name: "Lou", channelId: "c2" });
    expect(mind).toMatchObject({ memory: ["Lou m'a offert une clé."], self: ["J'aime le bruit des ventilateurs."], method: "- Je donne la cause d'abord.", person: { name: "Lou", report: null } });
    expect(mind.day.some((l) => l.includes("Panne de la recherche"))).toBe(true);
    expect(mind.plan).toEqual([expect.stringMatching(/^dès que possible : .*, demandé par Lou$/)]);
    expect(mind.person?.before).toEqual([expect.stringMatching(/Lou : « ça va \? » ; toi : « Ça tourne\. »$/)]);
    // Said here: already under its eyes.
    expect((await mindOf(deps, 8, { id: "1", name: "Lou", channelId: "c1" })).person?.before).toEqual([]);
  });
});
