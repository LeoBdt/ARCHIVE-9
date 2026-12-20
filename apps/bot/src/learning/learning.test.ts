import { AiRuntime, parseRoute, type Routes } from "@archive-9/ai";
import type { ReflectionReads } from "@archive-9/core";
import { cardRows, cardsToFill, createDb, currentFacts, journalRows, currentSelfState, ensureServerProfile, insertMessages, markAnalysed, oldestPendingAt, profileOverview, staleSummaries, upsertMember, urgentSummaries } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { MockLanguageModelV4 } from "ai/test";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatProfile } from "../commands.ts";
import { runAnalysis, splitPacket, type LearningDeps } from "./analyse.ts";
import { estimateAnalysisCost } from "./estimate.ts";
import { ReflectionFailed, runAwakening, runReflection } from "./reflect.ts";

const url = process.env.TEST_DATABASE_URL;
const SELF = "900000000000000000";

function answer(json: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(json) }],
    finishReason: { unified: "stop" as const, raw: undefined },
    usage: {
      inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 100, text: 100, reasoning: 0 },
    },
    providerMetadata: { openrouter: { usage: { cost: 0.001 } } },
    warnings: [],
  };
}

/** Answers like the real model would, depending on which task is asking. */
const model = new MockLanguageModelV4({
  doGenerate: (options) => {
    const prompt = JSON.stringify(options.prompt);
    if (prompt.includes("première prise de conscience")) {
      return Promise.resolve(
        answer({
          mood: "éveillé",
          opinions: { add: ["a", "b", "c", "d", "e", "f"], remove: [] },
          runningJokes: { add: ["le mot de passe 10codes"], remove: [] },
          notes: "Un serveur de joueurs.",
          serverFacts: [{ category: "in_jokes", nature: "fact", confidence: 0.7, content: "Le mot de passe 10codes revient sans cesse." }],
        }),
      );
    }
    if (prompt.includes("Ta tâche ce soir")) {
      return Promise.resolve(
        answer({ mood: "amusé", opinions: { add: ["CS2 mérite mieux"], remove: [] }, runningJokes: { add: [], remove: [] }, notes: "Tom a lâché Valorant." }),
      );
    }
    if (prompt.includes("## Participants")) {
      return Promise.resolve(
        answer({
          facts: [
            { memberId: "1", category: "games", nature: "fact", confidence: 0.9, content: "Joue à CS2.", sourceMessageIds: ["m1"], reportedBy: null, replaces: null },
            { memberId: "77", category: "games", nature: "fact", confidence: 0.9, content: "Inventé.", sourceMessageIds: ["m1"], reportedBy: null, replaces: null },
            { memberId: "500000000000000000", category: "games", nature: "fact", confidence: 0.8, content: "On y débat de CS2.", sourceMessageIds: ["m1"], reportedBy: null, replaces: null },
          ],
          retractions: [],
          relationships: [{ memberId: "1", affinityDelta: 0.2, trustDelta: 0.1, reason: "sympa", sourceMessageId: "m2", feeling: "complice", howTheyTreatMe: null }],
        }),
      );
    }
    // A member's summary fills the card too, citing the fragment it read.
    const ref = /#([A-Z0-9]{6}) \[games/.exec(prompt)?.[1];
    if (prompt.includes("Sa carte")) {
      return Promise.resolve(answer({ summary: "Joueur de CS2.", tagline: "Il vise mieux qu'il ne parle.", card: [{ key: "main_game", value: "CS2", note: null, refs: ref ? [`#${ref}`] : [], unsure: false }, { key: "age", value: "30 ans", note: null, refs: ["#NOPE00"], unsure: false }] }));
    }
    return Promise.resolve(answer({ summary: "Joueur de CS2.", tagline: "Il vise mieux qu'il ne parle." }));
  },
});

const chain = parseRoute("openrouter:mock");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

describe.skipIf(!url)("learning cycle", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let deps: LearningDeps;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    const db = conn.db;
    deps = {
      db,
      ai: new AiRuntime(routes, () => ({ model, providerOptions: {} })),
      log: pino({ level: "silent" }),
      selfId: SELF,
      tidyDryRun: () => true,
      timezone: "Europe/Paris",
      channelName: () => "général",
      server: { id: "500000000000000000" },
    };
    await ensureServerProfile(db, "500000000000000000", "Le Royaume");
    await upsertMember(db, { id: SELF, username: "ARCHIVE-9", displayName: null, isBot: true, isKnownAiBot: false });
    await upsertMember(db, { id: "1", username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    const now = Date.now();
    await insertMessages(db, [
      { id: "m1", guildId: "g", channelId: "c1", authorId: "1", content: "j'ai lâché Valorant pour CS2", replyToId: null, mentionedIds: [], createdAt: new Date(now - 60 * 60_000) },
      { id: "m2", guildId: "g", channelId: "c1", authorId: SELF, content: "enfin un choix sensé", replyToId: "m1", mentionedIds: [], createdAt: new Date(now - 59 * 60_000) },
      { id: "m3", guildId: "g", channelId: "c1", authorId: "1", content: "trop récent", replyToId: null, mentionedIds: [], createdAt: new Date(now - 60_000) },
    ]);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("learns from settled conversations and rewrites the profile", async () => {
    const report = await runAnalysis(deps, { budgetUsd: 1 });
    expect(report).toMatchObject({ batches: 1, messages: 2, facts: 2, summaries: 2, failed: false, budgetReached: false });
    expect(report.costUsd).toBeCloseTo(0.003);
    expect((await currentFacts(conn.db, "500000000000000000", 10)).map((f) => f.content)).toEqual(["On y débat de CS2."]);

    const overview = await profileOverview(conn.db, "1");
    expect(overview).toMatchObject({ summary: "Joueur de CS2.", tagline: "Il vise mieux qu'il ne parle.", factCount: 1 });
    // The card's value cites its fragment; one without a fragment of the dossier is dropped.
    const card = (await cardRows(conn.db, ["1"])).get("1") ?? [];
    expect(card.find((r) => r.key === "main_game")?.value).toMatchObject({ value: "CS2", setBy: "archive-9" });
    expect(card.find((r) => r.key === "age")?.value).toBeNull();
    expect(await cardsToFill(conn.db)).toEqual([]);
    expect(overview.relationship).toMatchObject({ affinity: 0.2, trust: 25.1, feeling: "complice" });
    // The message of a minute ago waits for its conversation to end.
    expect(await oldestPendingAt(conn.db)).not.toBeNull();

    const facts = await currentFacts(conn.db, "1", 10);
    const text = formatProfile("Tom", "1", overview, facts);
    expect(text).toContain("> Il vise mieux qu'il ne parle.");
    expect(text).toContain("affinité 0.2 (−50 à 50) · confiance 25.1/50 · complice");
    expect(text).toContain("- Joue à CS2.");
  });

  it("rewrites at once only for who the person is, the rest in the evening", async () => {
    const at = (when: string) => conn.client`update profile_summaries set generated_at = ${when}::timestamptz where member_id = '1'`;
    expect(await staleSummaries(conn.db)).not.toContain("1");
    // A game noted after the summary: it waits for the evening.
    await at(new Date(Date.now() - 3_600_000).toISOString());
    expect(await staleSummaries(conn.db)).toContain("1");
    expect(await urgentSummaries(conn.db, ["1"])).toEqual([]);
    // About who they are: rewritten now. No summary yet: too.
    await conn.client`update profile_facts set category = 'identity' where member_id = '1'`;
    expect((await urgentSummaries(conn.db, ["1", SELF])).sort()).toEqual(["1", SELF]);
    await conn.client`update profile_facts set category = 'games' where member_id = '1'`;
    await at(new Date().toISOString());
    expect(await staleSummaries(conn.db)).not.toContain("1");
  });

  it("stops at the budget", async () => {
    await insertMessages(conn.db, [
      { id: "m4", guildId: null, channelId: "dm", authorId: "1", content: "en privé", replyToId: null, mentionedIds: [], createdAt: new Date(Date.now() - 30 * 60_000) },
    ]);
    const report = await runAnalysis(deps, { budgetUsd: 0, pull: { rule: "reflection" } });
    expect(report).toMatchObject({ batches: 0, budgetReached: true });
  });

  it("reflects on the day within the daily limits", async () => {
    const reads: ReflectionReads[] = [];
    expect(await runReflection(deps, { onRead: (r) => reads.push(r) })).toBe(true);
    // Told once what it rereads, before the model: « En attente » shows it.
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({ conversations: expect.any(Number) as unknown, feedback: 0 });
    expect(reads[0]?.messages).toBeGreaterThan(0);
    expect(reads[0]?.facts).toBeGreaterThan(0);
    expect(await currentSelfState(conn.db, { mood: "", opinions: [], runningJokes: [], notes: "" })).toMatchObject({
      mood: "amusé",
      opinions: ["CS2 mérite mieux"],
    });
  });

  it("builds a first self state from the whole history without counting as the evening reflection", async () => {
    expect(await runAwakening(deps, new Date(Date.now() - 30 * 24 * 60 * 60_000))).toBe(true);
    const state = await currentSelfState(conn.db, { mood: "", opinions: [], runningJokes: [], notes: "" });
    expect(state.mood).toBe("éveillé");
    expect(state.opinions).toEqual(["CS2 mérite mieux", "a", "b", "c", "d", "e"]);
    expect(state.runningJokes).toEqual(["le mot de passe 10codes"]);
    expect((await currentFacts(conn.db, "500000000000000000", 10)).map((f) => f.content)).toContain("Le mot de passe 10codes revient sans cesse.");
    expect((await profileOverview(conn.db, "500000000000000000")).factCount).toBe(2);
    expect(await runAwakening(deps, new Date())).toBe(false);

    const before = await currentSelfState(conn.db, { mood: "", opinions: [], runningJokes: [], notes: "" });
    expect(await runAwakening(deps, new Date(Date.now() - 30 * 24 * 60 * 60_000), { serverOnly: true })).toBe(true);
    expect(await currentSelfState(conn.db, { mood: "", opinions: [], runningJokes: [], notes: "" })).toEqual(before);
  });
});

async function usageRows(db: ReturnType<typeof createDb>["db"]): Promise<{ runId: string; detail: string }[]> {
  const { usage } = await journalRows(db, new Date(Date.now() - 86_400_000), new Date(Date.now() + 60_000));
  return usage.flatMap((u) => (u.detail?.includes("messages") ? [{ runId: u.runId, detail: u.detail }] : []));
}

const empty = {
  content: [],
  finishReason: { unified: "length" as const, raw: undefined },
  usage: { inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 16000, text: 0, reasoning: 16000 } },
  providerMetadata: { openrouter: { usage: { cost: 0.01 } } },
  warnings: [],
};

describe.skipIf(!url)("a packet with no usable answer", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  // Empty for any prompt holding both messages; fine for one of them alone.
  let alwaysEmpty = false;
  const prompts: string[] = [];
  const flaky = new MockLanguageModelV4({
    doGenerate: (options) => {
      const prompt = JSON.stringify(options.prompt);
      prompts.push(prompt);
      if (!prompt.includes("## Participants")) return Promise.resolve(answer({ summary: "Joueur.", tagline: "Il joue." }));
      // The second half sees the first one as context: only what is to analyse counts.
      const toRead = prompt.includes("(à analyser)") ? prompt.slice(prompt.lastIndexOf("(à analyser)")) : prompt;
      if (alwaysEmpty || (toRead.includes("CS2") && toRead.includes("Rocket"))) return Promise.resolve(empty);
      const id = toRead.includes("CS2") ? "x1" : "x2";
      return Promise.resolve(answer({ facts: [{ memberId: "1", category: "games", nature: "fact", confidence: 0.9, content: `Info ${id}.`, sourceMessageIds: [id], reportedBy: null, replaces: null }], retractions: [], relationships: [] }));
    },
  });
  const deps = (db: ReturnType<typeof createDb>["db"]): LearningDeps => ({
    db,
    ai: new AiRuntime(routes, () => ({ model: flaky, providerOptions: {} })),
    log: pino({ level: "silent" }),
    selfId: SELF,
    tidyDryRun: () => true,
    timezone: "Europe/Paris",
    channelName: () => "général",
    server: { id: "500000000000000000" },
  });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    await upsertMember(conn.db, { id: "1", username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("is cut in two, each half tried once, all in one affair", async () => {
    const now = Date.now();
    await insertMessages(conn.db, [
      { id: "x1", guildId: "g", channelId: "c1", authorId: "1", content: "je joue à CS2", replyToId: null, mentionedIds: [], createdAt: new Date(now - 60 * 60_000) },
      { id: "x2", guildId: "g", channelId: "c1", authorId: "1", content: "et à Rocket League", replyToId: null, mentionedIds: [], createdAt: new Date(now - 59 * 60_000) },
    ]);
    const report = await runAnalysis(deps(conn.db), { budgetUsd: 1, retryMs: 3_600_000 });
    expect(report).toMatchObject({ batches: 2, messages: 2, facts: 2, failed: false });
    const calls = await usageRows(conn.db);
    expect(new Set(calls.map((u) => u.runId)).size).toBe(1);
    expect(calls.map((u) => u.detail)).toEqual([
      "2 messages · lu : 1 conversation finie · sortie inutilisable, coupé en deux",
      "1 messages · moitié 1/2 · lu : 1 conversation finie",
      "1 messages · moitié 2/2 · lu : 1 conversation finie",
    ]);
  });

  it("shows a conversation that starts again after a pause how the last one ended", async () => {
    const now = Date.now();
    await insertMessages(conn.db, [
      { id: "z1", guildId: "g", channelId: "c3", authorId: "1", content: "on parle de Satisfactory ce soir", replyToId: null, mentionedIds: [], createdAt: new Date(now - 70 * 60_000) },
      { id: "z2", guildId: "g", channelId: "c3", authorId: "1", content: "ah ouais grave", replyToId: null, mentionedIds: [], createdAt: new Date(now - 40 * 60_000) },
    ]);
    await markAnalysed(conn.db, ["z1"]);
    prompts.length = 0;
    await runAnalysis(deps(conn.db), { budgetUsd: 1, retryMs: 3_600_000 });
    // 30 minutes of silence in between: two conversations, the second sees the first as context.
    expect(prompts.find((p) => p.includes("ah ouais grave"))).toContain("Satisfactory");
  });

  it("leaves its messages pending and says when it tries again", async () => {
    alwaysEmpty = true;
    await insertMessages(conn.db, [
      { id: "y1", guildId: "g", channelId: "c2", authorId: "1", content: "un", replyToId: null, mentionedIds: [], createdAt: new Date(Date.now() - 60 * 60_000) },
    ]);
    const report = await runAnalysis(deps(conn.db), { budgetUsd: 1, retryMs: 3_600_000 });
    expect(report.failed).toBe(true);
    expect(report.retryAt?.getTime()).toBeGreaterThan(Date.now());
    const last = (await usageRows(conn.db)).find((u) => u.detail.startsWith("1 messages · lu : 1 conversation finie · messages remis"));
    expect(last?.detail).toMatch(/^1 messages · lu : 1 conversation finie · messages remis en attente, prochain essai à \d\d:\d\d$/);
    expect(await oldestPendingAt(conn.db)).not.toBeNull();
  });
});

describe("splitPacket", () => {
  it("halves conversations, else the messages of the only one", () => {
    expect(splitPacket([["a"], ["b"], ["c"]])).toEqual([[["a"], ["b"]], [["c"]]]);
    expect(splitPacket([["a", "b", "c"]])).toEqual([[["a", "b"]], [["c"]]]);
    expect(splitPacket([["a"]])).toBeNull();
  });
});

describe("formatProfile", () => {
  const overview = { member: undefined, factCount: 0, messageCount: 3, summary: null, tagline: null, relationship: null };

  it("says when nothing is known yet", () => {
    expect(formatProfile("Léa", "2", overview, [])).toContain("Rien d'exploitable");
  });

  it("labels facts and stays under 2000 characters", () => {
    const fact = (i: number, nature: "reported" | "probable_joke" | "inference") => ({
      id: String(i),
      ref: `REF${String(i).padStart(3, "0")}`,
      number: i,
      memberId: "2",
      category: "other" as const,
      nature,
      confidence: 0.5,
      content: `Info numéro ${String(i)} ${"x".repeat(150)}`,
      reportedByName: nature === "reported" ? "Tom" : null,
      createdAt: new Date(),
    });
    const facts = [fact(1, "reported"), fact(2, "probable_joke"), fact(3, "inference"), ...Array.from({ length: 20 }, (_, i) => fact(i + 4, "inference"))];
    const text = formatProfile("Léa", "2", { ...overview, factCount: 30, summary: "Résumé." }, facts);
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text).toContain("*(selon Tom)*");
    expect(text).toContain("*(pour rire, je pense)*");
    expect(text).toMatch(/…et \d+ autres\./);
  });
});

describe("estimateAnalysisCost", () => {
  it("gives a range close to the planned budget for 30 days", () => {
    const estimate = estimateAnalysisCost(9_000, 450_000, 40);
    expect(estimate.batches).toBe(90);
    expect(estimate.lowUsd).toBeGreaterThan(0.03);
    expect(estimate.highUsd).toBeLessThan(0.5);
  });
});

describe.skipIf(!url)("an unreadable reflection", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  // How many unreadable answers come before a good one.
  let unreadable = 0;
  const shaky = new MockLanguageModelV4({
    doGenerate: (options) => {
      const prompt = JSON.stringify(options.prompt);
      if (!prompt.includes("Ta tâche ce soir")) return Promise.resolve(answer({ summary: "Joueur.", tagline: "Il joue." }));
      if (unreadable > 0) {
        unreadable -= 1;
        // Text that is not JSON: generateText throws, with the usage of the call.
        return Promise.resolve({ ...answer({}), content: [{ type: "text" as const, text: "{\"mood\": \"amus" }] });
      }
      return Promise.resolve(answer({ mood: "amusé", opinions: { add: [], remove: [] }, runningJokes: { add: [], remove: [] }, notes: "Calme." }));
    },
  });
  let deps: LearningDeps;
  const calls = async () => {
    const { usage } = await journalRows(conn.db, new Date(Date.now() - 86_400_000), new Date(Date.now() + 60_000));
    return usage.filter((u) => u.task === "reflection" && u.detail?.startsWith("evening"));
  };

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    deps = {
      db: conn.db,
      ai: new AiRuntime(routes, () => ({ model: shaky, providerOptions: {} })),
      log: pino({ level: "silent" }),
      selfId: SELF,
      tidyDryRun: () => true,
      timezone: "Europe/Paris",
      channelName: () => "général",
      server: { id: "500000000000000000" },
    };
    await ensureServerProfile(conn.db, "500000000000000000", "Le Royaume");
    await upsertMember(conn.db, { id: "1", username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    await insertMessages(conn.db, [{ id: "r1", guildId: "g", channelId: "c1", authorId: "1", content: "salut", replyToId: null, mentionedIds: [], createdAt: new Date(Date.now() - 60 * 60_000) }]);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("tries again at once, each failed try journaled with its number and tokens", async () => {
    unreadable = 2;
    expect(await runReflection(deps, { retryMs: 3_600_000 })).toBe(true);
    const list = await calls();
    expect(new Set(list.map((u) => u.runId)).size).toBe(1);
    expect(list.map((u) => [u.status, u.detail])).toEqual([
      ["error", "evening · essai 1 sur 3 · sortie illisible, nouvel essai tout de suite"],
      ["error", "evening · essai 2 sur 3 · sortie illisible, nouvel essai tout de suite"],
      ["ok", "evening"],
    ]);
    // The tokens of an answer that didn't parse are no longer lost.
    expect(list[0]).toMatchObject({ inputTokens: 1000, outputTokens: 100, error: expect.stringMatching(/^No object generated/) as unknown });
  });

  it("gives up after 3 tries and says when it comes back", async () => {
    unreadable = 5;
    const before = (await calls()).length;
    const failure = await runReflection(deps, { retryMs: 3_600_000 }).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ReflectionFailed);
    expect((failure as ReflectionFailed).retryAt.getTime()).toBeGreaterThan(Date.now() + 3_500_000);
    const list = (await calls()).slice(before);
    expect(list).toHaveLength(3);
    expect(list.at(-1)?.detail).toMatch(/^evening · essai 3 sur 3 · réflexion reportée, prochain essai à \d\d:\d\d$/);
  });
});
