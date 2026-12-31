import { parseSearchQuery } from "@archive-9/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Database } from "../client.ts";
import { decisions } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { dossierFacts, rewriteFact } from "./fragments.ts";
import { applyAnalysis, type AnalysisWrite } from "./learning.ts";
import { upsertMember } from "./members.ts";
import { saveMessage } from "./messages.ts";
import { fuseFragments, searchArchives, similarFacts, type FragmentHit } from "./search.ts";
import { dropStaleEmbeddings, EMBEDDING_DIMENSIONS, ensureVectorStore, saveEmbeddings } from "./vectors.ts";

const hit = (id: string, similarity: number | null = null): FragmentHit => ({
  id,
  ref: id,
  memberId: "m",
  memberName: "M",
  avatar: null,
  category: "other",
  categoryLabel: null,
  nature: "fact",
  confidence: 0.8,
  content: id,
  createdAt: "",
  score: similarity === null ? 1 : 0,
  similarity,
});

describe("one ranking for words and meaning", () => {
  it("puts what both find first, then takes turns", () => {
    const fused = fuseFragments([hit("a"), hit("b"), hit("c")], [hit("c", 0.9), hit("d", 0.7)]);
    expect(fused.map((f) => f.id)).toEqual(["c", "a", "b", "d"]);
    expect(fused[0]).toMatchObject({ score: 1, similarity: 0.9 });
  });

  it("keeps a single list as it is", () => {
    expect(fuseFragments([hit("a"), hit("b")], []).map((f) => f.id)).toEqual(["a", "b"]);
    expect(fuseFragments([], [hit("x", 0.8), hit("y", 0.6)]).map((f) => f.id)).toEqual(["x", "y"]);
  });
});

const url = process.env.TEST_DATABASE_URL;
const TOM = "100000000000000001";
const LEA = "100000000000000002";

/** A unit vector along one axis, leaning towards a second one: 0.89 from either alone. */
const towards = (main: number, lean?: number) => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, k) => (k === main ? 1 : k === lean ? 0.5 : 0));

describe.skipIf(!url)("search by meaning", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let db: Database;
  let vectors = false;
  const viewer = { id: TOM, isAdmin: false };
  const cooking = towards(0);
  const search = (query: string, mode: "text" | "vector" | "both" = "both") =>
    searchArchives(db, parseSearchQuery(query), viewer, { publicChannelIds: ["c"], limit: 12, mode, vector: cooking, minSimilarity: 0.4 });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    vectors = await ensureVectorStore(conn.client);
    if (!vectors) return;
    await upsertMember(db, { id: TOM, username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    await upsertMember(db, { id: LEA, username: "lea", displayName: "Léa", isBot: false, isKnownAiBot: false });
    await saveMessage(db, { id: "m1", guildId: "g", channelId: "c", authorId: TOM, content: "je cuisine ce soir", replyToId: null, mentionedIds: [], createdAt: new Date() });
    const fact = (memberId: string, content: string, category = "other"): AnalysisWrite["facts"][number] => ({
      memberId,
      category,
      nature: "fact",
      confidence: 0.8,
      content,
      sourceMessageIds: ["m1"],
      reportedBy: null,
      replacesRef: null,
    });
    await applyAnalysis(db, {
      facts: [
        fact(TOM, "Fait ses pâtes lui-même."),
        fact(TOM, "Cuisine des lasagnes le dimanche."),
        fact(TOM, "Joue à Valorant le soir.", "games"),
        fact(TOM, "Adore les jeux de cuisine sur Switch.", "games"),
        fact(LEA, "Mange italien tous les vendredis."),
        fact(LEA, "Collectionne les vinyles."),
      ],
      retractions: [],
      relationships: [],
      analysedIds: [],
      at: new Date(),
    });
    const placed: Record<string, number[]> = {
      "Fait ses pâtes lui-même.": towards(0),
      "Cuisine des lasagnes le dimanche.": towards(0, 1),
      "Joue à Valorant le soir.": towards(2),
      "Adore les jeux de cuisine sur Switch.": towards(0, 2),
      "Mange italien tous les vendredis.": towards(0, 3),
      "Collectionne les vinyles.": towards(4),
    };
    const facts = [...(await dossierFacts(db, TOM)), ...(await dossierFacts(db, LEA))];
    await saveEmbeddings(db, "test", facts.map((f) => ({ factId: f.id, vector: placed[f.content] ?? towards(9) })));
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("finds by meaning what no word matches, with its score", async (t) => {
    if (!vectors) t.skip();
    const found = await search("plats italiens", "vector");
    const [first, ...rest] = found.fragments;
    expect(first).toMatchObject({ content: "Fait ses pâtes lui-même.", score: 0, similarity: expect.closeTo(1, 3) as number });
    expect(rest.map((f) => f.content).sort()).toEqual(["Adore les jeux de cuisine sur Switch.", "Cuisine des lasagnes le dimanche.", "Mange italien tous les vendredis."]);
    expect(rest.every((f) => Math.abs((f.similarity ?? 0) - 0.894) < 0.01)).toBe(true);
    expect(found.messages).toEqual([]);
  });

  it("ranks words and meaning together", async (t) => {
    if (!vectors) t.skip();
    const both = await search("cuisine");
    expect(both.fragments[0]?.similarity).toBeGreaterThan(0.8);
    expect(both.fragments[0]?.score).toBeGreaterThan(0);
    expect(both.fragments.map((f) => f.content)).toContain("Fait ses pâtes lui-même.");
    expect(both.messages.map((m) => m.id)).toEqual(["m1"]);
    const words = await search("cuisine", "text");
    expect(words.fragments.every((f) => f.similarity === null)).toBe(true);
    expect(words.fragments.map((f) => f.content)).not.toContain("Fait ses pâtes lui-même.");
  });

  it("applies the filters to meaning too", async (t) => {
    if (!vectors) t.skip();
    const content = async (query: string) => (await search(query, "vector")).fragments.map((f) => f.content);
    expect(await content("plats @léa")).toEqual(["Mange italien tous les vendredis."]);
    expect(await content("plats tiroir:jeux")).toEqual(["Adore les jeux de cuisine sur Switch."]);
    expect(await content("plats nature:blague")).toEqual([]);
    expect(await content("plats après:2099-01-01")).toEqual([]);
    expect(await content("plats @personne")).toEqual([]);
  });

  it("never returns a replaced version", async (t) => {
    if (!vectors) t.skip();
    const pasta = (await dossierFacts(db, TOM)).find((f) => f.content.startsWith("Fait ses pâtes"));
    await rewriteFact(db, pasta?.id ?? "", "Fait ses pâtes fraîches lui-même.");
    const near = await similarFacts(db, cooking, { memberIds: [TOM], min: 0.4 });
    expect(near.map((f) => f.id)).not.toContain(pasta?.id);
    expect(await dropStaleEmbeddings(db)).toBe(1);
    expect(await dropStaleEmbeddings(db)).toBe(0);
  });
});

describe.skipIf(!url)("what the search finds in the journal", () => {
  const MAX = "100000000000000003";
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    for (const [id, username] of [[TOM, "tom"], [LEA, "lea"], [MAX, "max"]] as const) await upsertMember(conn.db, { id, username, displayName: null, isBot: false, isKnownAiBot: false });
    const answer = (messageId: string, guildId: string | null, channelId: string, details: { private?: boolean } = {}) => ({ messageId, guildId, channelId, channelName: channelId, authorId: TOM, outcome: "replied", content: "une histoire de girafe", details: { sent: "La girafe dort debout.", ...details } });
    await conn.db.insert(decisions).values([answer("public", "g", "c"), answer("staff", "g", "staff"), answer("dm", null, "dm"), answer("closed", null, "dm", { private: true })]);
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("is what the Journal lets the viewer read", async () => {
    const found = async (id: string, isAdmin = false, publicChannelIds = ["c"]) =>
      (await searchArchives(conn.db, parseSearchQuery("girafe"), { id, isAdmin }, { publicChannelIds })).journal.map((j) => j.messageId).sort();
    expect(await found(LEA)).toEqual(["public"]);
    expect(await found(LEA, false, [])).toEqual([]);
    expect(await found(MAX, true)).toEqual(["dm", "public", "staff"]);
    expect(await found(TOM)).toEqual(["closed", "dm", "public", "staff"]);
  });
});
