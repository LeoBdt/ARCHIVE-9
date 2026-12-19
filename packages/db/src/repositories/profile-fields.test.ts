import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Database } from "../client.ts";
import { createTestDatabase } from "../test-utils.ts";
import { applyPlannedOperation, factOperationLog } from "./fragments.ts";
import { journalCounts } from "./journal.ts";
import { upsertMember } from "./members.ts";
import { memberContexts } from "./relationships.ts";
import { addLine, cardLines, cardRows, fieldHistory, removeLine, serverLines, setFieldHidden, setFieldValues } from "./profile-fields.ts";

const url = process.env.TEST_DATABASE_URL;
const NICO = "200000000000000001";
const LOU = "200000000000000002";

describe.skipIf(!url)("profile fields", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let db: Database;
  const op = { run: "analysis" as const, why: "résumé refait" };
  const ops = async (memberId: string) => (await factOperationLog(db, { limit: 100 })).filter((o) => o.memberId === memberId && o.op.startsWith("field_"));

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    await upsertMember(db, { id: NICO, username: "nico", displayName: "Nico", isBot: false, isKnownAiBot: false });
    await upsertMember(db, { id: LOU, username: "lou", displayName: "Lou", isBot: false, isKnownAiBot: false });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("gives everyone the six fields, unknown until written", async () => {
    const card = (await cardRows(db, [NICO])).get(NICO) ?? [];
    expect(card.map((r) => r.label)).toEqual(["Prénom", "Âge", "Ville", "Études / travail", "Joue surtout à", "Langues"]);
    expect(card.every((r) => r.value === null)).toBe(true);
  });

  it("keeps the old value when a new one comes, and logs each change", async () => {
    const said = new Date("2026-02-03T10:00:00Z");
    await setFieldValues(db, [{ memberId: NICO, key: "age", value: "23 ans", refs: ["K7QX3M"], saidAt: said }], op);
    // The same words again: no new row, no Journal line.
    await setFieldValues(db, [{ memberId: NICO, key: "age", value: "23 ans", refs: ["K7QX3M", "AB12CD"], saidAt: said }], op);
    await setFieldValues(db, [{ memberId: NICO, key: "age", value: "24 ans", note: "depuis le 2 nov.", refs: ["ZZ99ZZ"] }], op);
    const history = (await fieldHistory(db, NICO)).filter((h) => h.key === "age");
    expect(history.map((h) => [h.value, h.supersededAt === null])).toEqual([
      ["23 ans", false],
      ["24 ans", true],
    ]);
    // The first value holds since its fragment said it.
    expect(history[0]?.validFrom.toISOString()).toBe(said.toISOString());
    expect(history[0]?.refs).toEqual(["K7QX3M", "AB12CD"]);
    const lines = await ops(NICO);
    expect(lines.map((o) => [o.details.field?.before ?? null, o.details.field?.after ?? null])).toEqual([
      ["23 ans", "24 ans"],
      [null, "23 ans"],
    ]);
  });

  it("clears a value nobody says any more", async () => {
    await setFieldValues(db, [{ memberId: NICO, key: "city", value: "Annecy", refs: ["AAAAAA"] }], op);
    const done = await setFieldValues(db, [{ memberId: NICO, key: "city", value: null }], op);
    expect(done.cleared).toBe(1);
    expect((await cardRows(db, [NICO])).get(NICO)?.find((r) => r.key === "city")?.value).toBeNull();
  });

  it("adds a line, reuses its name for someone else, and removes it", async () => {
    const key = await addLine(db, { memberId: NICO, label: "Sport", value: "Escalade en salle", refs: ["SP0RT1"], reason: "Une activité régulière." }, { run: "nightly", why: "Une activité régulière." });
    expect(key).toBe("sport");
    // « sport » again, other case: the same line, not a new name.
    expect(await addLine(db, { memberId: LOU, label: "SPORT", value: "Trail", refs: ["TRA1L1"], reason: "Elle prépare un 40 km." }, { run: "nightly", why: "x" })).toBe("sport");
    expect(await addLine(db, { memberId: NICO, label: "sport", value: "Escalade", refs: [], reason: "x" }, { run: "nightly", why: "x" })).toBeNull();
    // A base field is never a line.
    expect(await addLine(db, { memberId: NICO, label: "Age", value: "24", refs: [], reason: "x" }, { run: "nightly", why: "x" })).toBeNull();
    expect(await serverLines(db)).toEqual([{ key: "sport", label: "Sport", people: 2 }]);
    expect((await cardLines(db, [NICO])).get(NICO)).toBe("Âge : 24 ans (depuis le 2 nov.) · Sport : Escalade en salle");

    expect(await removeLine(db, LOU, "sport", "Elle a arrêté le trail.", { run: "nightly", why: "Elle a arrêté le trail." })).toBe(true);
    expect((await cardRows(db, [LOU])).get(LOU)?.some((r) => r.key === "sport")).toBe(false);
    expect((await ops(LOU)).map((o) => o.op)).toEqual(["field_remove", "field_add"]);
    expect(await serverLines(db)).toEqual([{ key: "sport", label: "Sport", people: 1 }]);
  });

  it("waits for an admin in dry run, then applies", async () => {
    await addLine(db, { memberId: LOU, label: "Rythme", value: "De nuit", refs: ["N1GHT1"], reason: "Son métier règle ses journées." }, { run: "nightly", why: "Son métier règle ses journées.", status: "planned" });
    expect((await cardRows(db, [LOU])).get(LOU)?.some((r) => r.key === "rythme")).toBe(false);
    const planned = (await ops(LOU)).find((o) => o.status === "planned");
    expect(await applyPlannedOperation(db, planned?.id ?? "", LOU)).toBe("applied");
    expect((await cardRows(db, [LOU])).get(LOU)?.find((r) => r.key === "rythme")?.value?.value).toBe("De nuit");
  });

  it("hides a field on the site, the card still holds it", async () => {
    const day = async () => Object.values(await journalCounts(db, "Europe/Paris", new Date(Date.now() - 86_400_000), new Date(Date.now() + 86_400_000))).reduce((a, b) => a + b, 0);
    const before = await day();
    expect(await setFieldHidden(db, NICO, "age", true, NICO, "")).toBe(true);
    expect(await setFieldHidden(db, NICO, "age", true, NICO, "")).toBe(false);
    expect((await cardLines(db, [NICO])).get(NICO)).toContain("Âge : 24 ans");
    expect((await memberContexts(db, [NICO])).get(NICO)?.card).toContain("Âge : 24 ans");
    // A change made by hand counts in the Journal's calendar; the summary's ones come with its model call.
    expect(await day()).toBe(before + 1);
    const hide = (await ops(NICO)).find((o) => o.op === "field_hide");
    expect(hide?.details.field).toMatchObject({ key: "age", hidden: true, by: NICO });
  });
});
