import { applyAnalysis, applyPlannedOperation, correctOwnFact, createDb, currentFactId, deleteFact, deleteMessages, dismissPlannedOperation, eraseDmHistory, forgetOwnFacts, mergeFacts, recordAiUsage, recordDecision, recordFactOperation, rewriteFact, saveMessage, saveSetting, schema, setDmPrivate, setFieldValues, syncGuildMembers } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { JournalAffair, JournalDay } from "../client/journal-types.ts";
import { createApp, type AuthPort } from "./app.ts";

const url = process.env.TEST_DATABASE_URL;
const [OWNER, ZOE, TOM, SELF] = ["100000000000000001", "100000000000000002", "100000000000000003", "100000000000000004"] as const;
const [DM, ROOM, GUILD] = ["300000000000000001", "300000000000000002", "300000000000000003"] as const;
const auth: AuthPort = { handler: () => Promise.resolve(new Response("auth")), discordId: (headers) => Promise.resolve(headers.get("x-test-user")) };
/** In every text drawn from Zoé's DMs, and in none of the others. */
const SECRET = "violette";
const secret = (what: string) => `${what} ${SECRET}`;

describe.skipIf(!url)("what came from DMs, once their member made them private", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let app: ReturnType<typeof createApp>;
  let n = 0;

  const say = async (channelId: string, content: string, authorId: string = ZOE, decided = "un message") => {
    const id = `4000000000000000${String(++n).padStart(2, "0")}`;
    const guildId = channelId === DM ? null : GUILD;
    await saveMessage(conn.db, { id, guildId, channelId, authorId, content, replyToId: null, mentionedIds: [], createdAt: new Date() });
    if (authorId !== SELF) await recordDecision(conn.db, { messageId: id, channelId, guildId, authorId, outcome: "silent", content: decided, reason: decided });
    return id;
  };
  /** A fragment read from a message of its own; its ID and reference. */
  const learn = async (content: string, channelId: string = DM, memberId: string = ZOE) => {
    const source = await say(channelId, content);
    await conn.db.insert(schema.profileFacts).values({ memberId, category: "tastes", nature: "fact", confidence: 0.9, content, sourceMessageIds: [source] });
    const [row] = await conn.db.select().from(schema.profileFacts).where(eq(schema.profileFacts.content, content));
    if (!row) throw new Error("not learned");
    return { id: row.id, ref: row.ref, source, content };
  };
  const op = (kind: "merge" | "delete" | "rewrite", details: object, status: "done" | "planned" = "done", memberId: string = ZOE) =>
    ({ memberId, op: kind, status, reason: secret("parce que"), details, run: "nightly" }) as const;

  const get = async (path: string, user: string) => {
    const res = await app.request(path, { headers: { "x-test-user": user } });
    return { status: res.status, body: await res.text() };
  };
  /** The Journal's list and every affair of it, opened. */
  const journal = async (user: string) => {
    const list = await get("/api/journal", user);
    const day = JSON.parse(list.body) as JournalDay;
    const affairs = await Promise.all(day.rows.map((r) => get(`/api/journal/affair?day=${day.day}&key=${encodeURIComponent(r.key)}`, user)));
    expect(affairs.every((a) => a.status === 200)).toBe(true);
    return [list.body, ...affairs.map((a) => a.body)].join("\n");
  };
  const pages = async (user: string) => {
    const got = await Promise.all(["/api/technique", `/api/dossiers/${ZOE}`, `/api/dossiers/${TOM}`, "/api/relations", "/api/home", "/api/search?q=perruche", `/api/search?q=${encodeURIComponent("@zoe")}`].map((p) => get(p, user)));
    return got.map((g) => g.body).join("\n");
  };

  beforeEach(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 5 });
    const person = (id: string, username: string, isBot = false) => ({ id, username, displayName: null, isBot, isKnownAiBot: false });
    await syncGuildMembers(conn.db, [person(OWNER, "leo"), person(ZOE, "zoe"), person(TOM, "tom"), person(SELF, "archive-9", true)]);
    await saveSetting(conn.db, "channelDirectory", [{ id: ROOM, name: "général", category: null, isPublic: true }], null);
    app = createApp({ db: conn.db, auth, ownerId: OWNER, clientDir: null, siteUrl: "https://archive.example.org" });
  });
  afterEach(async () => {
    await conn.close();
    await drop();
  });

  /** Every way a fragment read from a DM ends up in the Journal. */
  const WAYS: Record<string, () => Promise<unknown>> = {
    "still there": () => learn(secret("perruche")),
    "deleted by the tidy": async () => {
      const f = await learn(secret("perruche"));
      await deleteFact(conn.db, f.id, "archive-9", op("delete", { before: f.content }));
    },
    "deleted by the tidy, about someone else": async () => {
      const f = await learn(secret("perruche"), DM, TOM);
      await deleteFact(conn.db, f.id, "archive-9", op("delete", { before: f.content }, "done", TOM));
    },
    "waiting to be deleted": async () => {
      const f = await learn(secret("perruche"));
      await recordFactOperation(conn.db, { ...op("delete", { before: f.content }, "planned"), factId: f.id });
    },
    "deleted once an admin agreed": async () => {
      const f = await learn(secret("perruche"));
      expect(await applyPlannedOperation(conn.db, await recordFactOperation(conn.db, { ...op("delete", { before: f.content }, "planned"), factId: f.id }), OWNER)).toBe("applied");
    },
    "kept by an admin": async () => {
      const f = await learn(secret("perruche"));
      await dismissPlannedOperation(conn.db, await recordFactOperation(conn.db, { ...op("delete", { before: f.content }, "planned"), factId: f.id }), OWNER);
    },
    "merged into one from a channel": async () => {
      const keep = await learn("aime les oiseaux", ROOM);
      const gone = await learn(secret("perruche"));
      const after = secret("aime les oiseaux, sa perruche est");
      await mergeFacts(conn.db, keep.id, [gone.id], after, "archive-9", op("merge", { before: keep.content, after, merged: [gone] }));
    },
    "merged, then deleted": async () => {
      const keep = await learn(secret("perruche"));
      const gone = await learn("aime les oiseaux", ROOM);
      const id = await mergeFacts(conn.db, keep.id, [gone.id], null, "archive-9", op("merge", { before: keep.content, after: keep.content, merged: [gone] }));
      await deleteFact(conn.db, id ?? "", "archive-9", op("delete", { before: keep.content }));
    },
    "waiting to be merged": async () => {
      const keep = await learn("aime les oiseaux", ROOM);
      const gone = await learn(secret("perruche"));
      await recordFactOperation(conn.db, { ...op("merge", { before: keep.content, after: secret("les deux"), merged: [gone] }, "planned"), factId: keep.id });
    },
    "rewritten": async () => {
      const f = await learn(secret("perruche"));
      const after = secret("a une perruche");
      await rewriteFact(conn.db, f.id, after, op("rewrite", { before: f.content, after }));
    },
    "filed in a new drawer": async () => {
      const f = await learn(secret("perruche"));
      await recordFactOperation(conn.db, { memberId: ZOE, factId: null, op: "drawer", status: "done", reason: secret("tout sur"), details: { drawer: { key: "x", label: secret("perruche") }, merged: [f] }, run: "nightly" });
    },
    "moved": async () => {
      const f = await learn(secret("perruche"));
      await recordFactOperation(conn.db, { memberId: ZOE, factId: f.id, op: "move", status: "done", reason: secret("parce que"), details: { from: "tastes", to: "humor" }, run: "nightly" });
    },
    "taken back by the analysis": async () => {
      const f = await learn(secret("perruche"));
      await applyAnalysis(conn.db, { facts: [], retractions: [{ ref: f.ref, memberId: ZOE, reason: secret("plus de") }], relationships: [], analysedIds: [], at: new Date() });
    },
    "removed by its person": async () => {
      const f = await learn(secret("perruche"));
      await forgetOwnFacts(conn.db, ZOE, [f.id], secret("plus de"), "discord");
    },
    "removed by an admin": async () => {
      const f = await learn(secret("perruche"));
      await forgetOwnFacts(conn.db, ZOE, [f.id], secret("plus de"), "site", OWNER);
    },
    "removed by its person, without a correction": async () => {
      const f = await learn(secret("perruche"));
      await conn.db.update(schema.profileFacts).set({ deletedAt: new Date(), deletedBy: ZOE }).where(eq(schema.profileFacts.id, f.id));
      await conn.db.insert(schema.aiUsage).values({ runId: crypto.randomUUID(), task: "analysis", provider: "openrouter", model: "m", durationMs: 1, status: "ok", detail: "3 messages", createdAt: new Date() });
    },
    "corrected, then deleted": async () => {
      const f = await learn(secret("perruche"));
      const after = secret("une perruche plutôt");
      const changed = await correctOwnFact(conn.db, ZOE, f.id, after, secret("mal compris"), "site");
      await deleteFact(conn.db, changed?.newId ?? "", "archive-9", op("delete", { before: after }));
    },
    "on the card, then cleared": async () => {
      const f = await learn(secret("perruche"));
      const card = { memberId: ZOE, key: "city" };
      await setFieldValues(conn.db, [{ ...card, value: secret("perruche"), refs: [f.ref] }], { run: "nightly", why: secret("dit") });
      await setFieldValues(conn.db, [{ ...card, value: null, refs: [] }], { run: "nightly", why: secret("plus") });
      await deleteFact(conn.db, f.id, "archive-9", op("delete", { before: f.content }));
    },
    "read from a channel too, that message gone": async () => {
      const f = await learn(secret("perruche"));
      const heard = await say(ROOM, "coucou");
      await conn.db.update(schema.profileFacts).set({ sourceMessageIds: [f.source, heard] }).where(eq(schema.profileFacts.id, f.id));
      await deleteMessages(conn.db, [heard]);
    },
    "in what a model received": async () => {
      const f = await learn(secret("perruche"));
      const runId = crypto.randomUUID();
      const call = { runId, provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 1, status: "ok" as const, error: null };
      await recordAiUsage(conn.db, [{ ...call, task: "analysis", detail: "1 messages" }]);
      const [usage] = await conn.db.select().from(schema.aiUsage).where(eq(schema.aiUsage.runId, runId));
      await conn.db.insert(schema.aiExchanges).values({ usageId: usage?.id ?? "", request: { messages: [{ role: "user", content: `21:14 #${f.source} [zoe (ID ${ZOE})] : ${secret("ma perruche est")}` }] }, steps: [] });
    },
    "in what it decided about the message": () => say(DM, "perruche", ZOE, secret("perruche")),
    "in what moved a relation": async () => {
      const source = await say(DM, secret("perruche"));
      await applyAnalysis(conn.db, { facts: [], retractions: [], relationships: [{ memberId: ZOE, affinityDelta: 0.5, trustDelta: 0, reason: secret("perruche"), sourceMessageId: source, feeling: null, howTheyTreatMe: null }], analysedIds: [], at: new Date() });
    },
  };

  it.each(Object.keys(WAYS))("%s: closed to everyone else", async (way) => {
    await WAYS[way]?.();
    // Open DMs: an admin reads it somewhere, which is what must stop.
    expect((await journal(OWNER)) + (await pages(OWNER))).toContain(SECRET);

    // Made private, the past kept: the Journal no longer tells it, nor what the tidy did.
    await setDmPrivate(conn.db, ZOE, true);
    for (const user of [OWNER, TOM]) {
      expect(await journal(user)).not.toContain(SECRET);
      expect((await get("/api/technique", user)).body).not.toContain(SECRET);
      expect((await get("/api/relations", user)).body).not.toContain(SECRET);
      // A fragment they kept is still in the dossier, and still found.
      const found = JSON.parse((await get("/api/search?q=perruche", user)).body) as Record<string, unknown>;
      expect(JSON.stringify({ ...found, fragments: [] })).not.toContain(SECRET);
      if (GONE.has(way)) expect(await pages(user)).not.toContain(SECRET);
    }
    // Their own conversation stays theirs.
    expect((await journal(ZOE)) + (await pages(ZOE))).toContain(SECRET);

    // Made private, the past erased: nowhere, and still nowhere once the DMs are opened again.
    await eraseDmHistory(conn.db, ZOE);
    for (const enabled of [true, false]) {
      await setDmPrivate(conn.db, ZOE, enabled);
      for (const user of [OWNER, TOM]) {
        expect(await journal(user)).not.toContain(SECRET);
        if (!LIVES_ON.has(way)) expect(await pages(user)).not.toContain(SECRET);
      }
    }
  });
  /** No longer in the dossier: nothing of it is left to read. */
  const GONE = new Set(Object.keys(WAYS).filter((way) => /deleted (by|once)|then (deleted|cleared)|removed|taken back|relation|decided/.test(way)));
  /** Said in a channel too, by its sources: /mp-prives leaves the fragment in the dossier. */
  const LIVES_ON = new Set(["merged into one from a channel", "read from a channel too, that message gone"]);

  it("leaves what was said in channels as it was", async () => {
    const f = await learn("aime les perruches", ROOM);
    await deleteFact(conn.db, f.id, "archive-9", { ...op("delete", { before: f.content }), reason: "dit deux fois" });
    const lost = await learn("aime les chats", ROOM);
    await deleteMessages(conn.db, [lost.source]);
    await setDmPrivate(conn.db, ZOE, true);
    await eraseDmHistory(conn.db, ZOE);
    for (const user of [OWNER, TOM]) {
      const text = await journal(user);
      expect(text).toContain("aime les perruches");
      expect(text).toContain("dit deux fois");
      expect(text).toContain("aime les chats");
    }
  });

  it("closes a fragment whose message is gone without a trace", async () => {
    const f = await learn(secret("perruche"));
    await conn.db.delete(schema.messages);
    await conn.db.delete(schema.decisions);
    await deleteFact(conn.db, f.id, "archive-9", op("delete", { before: f.content }));
    for (const user of [OWNER, TOM, ZOE]) expect(await journal(user)).not.toContain(SECRET);
    expect(await currentFactId(conn.db, f.ref)).toBeNull();
  });

  it("still says what happened, without the words", async () => {
    const f = await learn(secret("perruche"));
    await deleteFact(conn.db, f.id, "archive-9", op("delete", { before: f.content }));
    await setDmPrivate(conn.db, ZOE, true);
    const day = JSON.parse((await get("/api/journal", OWNER)).body) as JournalDay;
    const row = day.rows.find((r) => r.key.startsWith("op:"));
    expect(row?.what).toBe(`Rangement, dossier de zoe : #${f.ref} retiré : « privé, dit en MP »`);
    const affair = JSON.parse((await get(`/api/journal/affair?day=${day.day}&key=${row?.key ?? ""}`, OWNER)).body) as JournalAffair;
    expect(affair.steps[0]?.sections[0]).toEqual({ t: "p", h: "Raison", text: "privé, dit en MP" });
  });
});
