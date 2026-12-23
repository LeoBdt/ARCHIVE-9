import { createDb, schema, upsertMember, saveMessage, listEvents } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteWebhookDossier, markWebhookDossiers, type WebhookDeps } from "./webhook-dossiers.ts";

const url = process.env.TEST_DATABASE_URL;
const SELF = "900000000000000000";
const HOOK = "800000000000000001";
const REAL_BOT = "800000000000000002";
const TOM = "800000000000000003";
const silent = pino({ level: "silent" });
const unknownUser = Object.assign(new Error("Unknown User"), { code: 10013 });

describe.skipIf(!url)("webhook dossiers", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const deps = (fetchUser: WebhookDeps["fetchUser"]): WebhookDeps => ({
    db: conn.db,
    log: silent,
    selfId: SELF,
    fetchUser,
    isUnit: () => false,
    ownerId: TOM,
  });
  const accounts: WebhookDeps["fetchUser"] = (id) => (id === HOOK ? Promise.reject(unknownUser) : Promise.resolve({ id }));

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    const { db } = conn;
    for (const [id, name, isBot] of [[SELF, "ARCHIVE-9", true], [HOOK, "Tomtom", true], [REAL_BOT, "RealBot", true], [TOM, "Tomtom", false]] as const) {
      await upsertMember(db, { id, username: name, displayName: name, isBot, isKnownAiBot: isBot && id !== SELF, avatar: null });
    }
    const base = { guildId: "g", channelId: "c1", replyToId: null, mentionedIds: [], createdAt: new Date() };
    await saveMessage(db, { ...base, id: "w1", authorId: HOOK, content: "salut" });
    await saveMessage(db, { ...base, id: "t1", authorId: TOM, content: "yo" });
    await db.insert(schema.profileFacts).values([
      { memberId: HOOK, category: "tastes", content: "Aime les chats.", confidence: 0.9, nature: "fact", sourceMessageIds: ["w1"] },
      { memberId: TOM, category: "tastes", content: "Joue à Valorant.", confidence: 0.9, nature: "fact", sourceMessageIds: ["t1"], reportedBy: HOOK },
      { memberId: TOM, category: "tastes", content: "Aime le café.", confidence: 0.9, nature: "fact", sourceMessageIds: ["t1"] },
    ]);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("marks only the ID Discord calls Unknown User, never on another error", async () => {
    const flaky: WebhookDeps["fetchUser"] = () => Promise.reject(new Error("network down"));
    expect(await markWebhookDossiers(deps(flaky))).toBe(0);
    expect(await markWebhookDossiers(deps(accounts))).toBe(1);
    const rows = await conn.db.select({ id: schema.members.id, w: schema.members.isWebhook }).from(schema.members);
    expect(rows.filter((r) => r.w).map((r) => r.id)).toEqual([HOOK]);
  });

  it("refuses a real account, even a bot, and a dossier never marked", async () => {
    for (const id of [REAL_BOT, TOM, SELF]) expect(await deleteWebhookDossier(deps(accounts), id, TOM, "Léo")).toMatchObject({ ok: false });
    // Marked once, but Discord now knows the ID as an account: asked again, nothing goes.
    expect(await deleteWebhookDossier(deps(() => Promise.resolve({})), HOOK, TOM, "Léo")).toMatchObject({ ok: false });
    expect((await conn.db.select().from(schema.messages)).filter((m) => m.authorId === HOOK)).toHaveLength(1);
  });

  it("refuses anyone but the owner", async () => {
    expect(await deleteWebhookDossier(deps(accounts), HOOK, REAL_BOT, "x")).toMatchObject({ ok: false });
    expect(await deleteWebhookDossier({ ...deps(accounts), ownerId: null }, HOOK, TOM, "x")).toMatchObject({ ok: false });
  });

  it("deletes the dossier, what it wrote elsewhere, and journals a line without content", async () => {
    await conn.db.insert(schema.unitNotes).values({ unit: 1, kind: "self", content: "Tomtom aime le café." });
    const done = await deleteWebhookDossier(deps(accounts), HOOK, TOM, "Léo");
    expect(done).toEqual({ ok: true, messages: 1, facts: 2, elsewhere: 1 });
    const { db } = conn;
    expect((await db.select().from(schema.members)).map((m) => m.id)).not.toContain(HOOK);
    expect((await db.select().from(schema.messages)).map((m) => m.authorId)).toEqual([TOM]);
    const facts = await db.select({ c: schema.profileFacts.content }).from(schema.profileFacts);
    expect(facts.map((f) => f.c)).toEqual(["Aime le café."]);
    // What names the real member stays: the webhook only borrowed the name.
    expect(await db.select().from(schema.unitNotes)).toHaveLength(1);
    const [line] = await listEvents(db, { kinds: ["access"], limit: 5 });
    expect(line?.summary).toBe("Dossier de Tomtom supprimé par Léo : c'était un webhook, 1 messages et 2 fragments effacés (dont 1 écrits dans d'autres dossiers).");
  });
});
