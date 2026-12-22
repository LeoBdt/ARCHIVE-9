import { AiRuntime, INITIAL_SELF_STATE, parseRoute, type Routes } from "@archive-9/ai";
import { applyAnalysis, createDb, insertMessages, markTidied, readBotState, readBotStateKey, saveSelfState, upsertMember, writeBotState } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { MockLanguageModelV4 } from "ai/test";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EVENING_KEY, startLearningJobs, type EveningRound, type JobsState } from "./jobs.ts";

const url = process.env.TEST_DATABASE_URL;
const SELF = "900000000000000000";

const model = new MockLanguageModelV4({
  doGenerate: () =>
    Promise.resolve({
      content: [{ type: "text" as const, text: JSON.stringify({ facts: [], retractions: [], relationships: [] }) }],
      finishReason: { unified: "stop" as const, raw: undefined },
      usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } },
      providerMetadata: { openrouter: { usage: { cost: 0.0001 } } },
      warnings: [],
    }),
});
const chain = parseRoute("openrouter:mock");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

describe.skipIf(!url)("the jobs' pass", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;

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

  it("publishes each step it ran, then the pass as the last one", async () => {
    await insertMessages(conn.db, [{ id: "p1", guildId: "g", channelId: "c1", authorId: "1", content: "je joue à CS2", replyToId: null, mentionedIds: [], createdAt: new Date(Date.now() - 30 * 60_000) }]);
    const stop = startLearningJobs(
      {
        db: conn.db,
        client: conn.client,
        ai: new AiRuntime(routes, () => ({ model, providerOptions: {} })),
        log: pino({ level: "silent" }),
        selfId: SELF,
        tidyDryRun: () => true,
        timezone: "Europe/Paris",
        channelName: () => "général",
        server: { id: "500000000000000000" },
      },
      // No reflection hour is ever reached: the pass ends after the analysis.
      { analysisBudgetUsd: () => 1, reflectionHours: () => ({ midday: 24, evening: 24 }), retentionDays: undefined, firstPassMs: 0 },
    );
    const started = Date.now();
    let state: JobsState | null = null;
    while (!state?.lastPass && Date.now() - started < 4_000) {
      await new Promise((r) => setTimeout(r, 50));
      state = ((await readBotState(conn.db)).jobs?.value ?? null) as JobsState | null;
    }
    stop();
    expect(state).toMatchObject({ step: null, pass: null, lastPass: { startedAt: expect.any(String) as unknown } });
    expect(state?.lastPass?.steps).toMatchObject({ purge: { note: "propositions et suivis expirés" }, analyse: { note: "1 message lu, 0 fragment" } });
    expect(Object.keys(state?.lastPass?.steps ?? {})).toEqual(["purge", "analyse"]);
    // The analysis says when it ended and what it read, for the page's « terminé » card.
    expect(state?.lastPass?.steps.analyse).toMatchObject({ endedAt: expect.any(String) as unknown, read: { messages: 1, facts: 0, failed: false } });
    // The purge ran in this first pass: the next one is 6 hours on.
    expect(Date.parse(state?.nextPurgeAt ?? "") - Date.parse(state?.lastPass?.startedAt ?? "")).toBeGreaterThanOrEqual(6 * 60 * 60_000 - 1_000);
  });

  // Each waits for whole passes, a few seconds on a busy machine.
  describe("the evening round", { timeout: 20_000 }, () => {
    /** One pass with every hour reached, until it is over. Says how many times the evening's end was told. */
    const evening = async () => {
      let told = 0;
      const before = ((await readBotState(conn.db)).jobs?.value as JobsState | undefined)?.lastPass?.startedAt;
      const stop = startLearningJobs(
        {
          db: conn.db,
          client: conn.client,
          ai: new AiRuntime(routes, () => ({ model, providerOptions: {} })),
          log: pino({ level: "silent" }),
          selfId: SELF,
          tidyDryRun: () => true,
          timezone: "Europe/Paris",
          channelName: () => "général",
          server: { id: "500000000000000000" },
          // A meeting that never ends: the pass must not wait for it.
          onEveningDone: () => {
            told += 1;
            return new Promise(() => undefined);
          },
        },
        { analysisBudgetUsd: () => 1, reflectionHours: () => ({ midday: 0, evening: 0 }), retentionDays: undefined, firstPassMs: 0 },
      );
      const started = Date.now();
      let state: JobsState | null = null;
      while ((!state?.lastPass || state.lastPass.startedAt === before) && Date.now() - started < 8_000) {
        await new Promise((r) => setTimeout(r, 50));
        state = ((await readBotState(conn.db)).jobs?.value ?? null) as JobsState | null;
      }
      stop();
      return { told, steps: Object.keys(state?.lastPass?.steps ?? {}), round: await readBotStateKey<EveningRound>(conn.db, EVENING_KEY) };
    };
    const yesterday = () => new Date(Date.now() - 24 * 60 * 60_000).toISOString();

    it("isn't cancelled by a dossier someone had tidied since the evening hour", async () => {
      await applyAnalysis(conn.db, { facts: ["Joue à Tetris.", "Nage le samedi."].map((content) => ({ memberId: "1", category: "games", nature: "fact" as const, confidence: 0.8, content, sourceMessageIds: [], reportedBy: null, replacesRef: null })), retractions: [], relationships: [], analysedIds: [], at: new Date() });
      await writeBotState(conn.db, EVENING_KEY, { startedAt: yesterday(), endedAt: yesterday() } satisfies EveningRound);
      await markTidied(conn.db, "1");
      const { told, steps, round } = await evening();
      expect(steps).toContain("rangement");
      expect(told).toBe(1);
      expect(Date.now() - Date.parse(round?.endedAt ?? "")).toBeLessThan(60_000);
    });

    it("takes place once, and is taken up again when a restart cut it", async () => {
      // The evening's reflection is done.
      await saveSelfState(conn.db, INITIAL_SELF_STATE, "reflection", null);
      expect(await evening()).toMatchObject({ told: 0 });
      await writeBotState(conn.db, EVENING_KEY, { startedAt: new Date().toISOString(), endedAt: null } satisfies EveningRound);
      const again = await evening();
      expect(again.told).toBe(1);
      expect(again.round?.endedAt).not.toBeNull();
    });

    it("isn't lost when a restart fell just after the reflection, or when midnight has passed", async () => {
      await writeBotState(conn.db, EVENING_KEY, { startedAt: yesterday(), endedAt: yesterday() } satisfies EveningRound);
      expect((await evening()).told).toBe(1);
      await writeBotState(conn.db, EVENING_KEY, { startedAt: yesterday(), endedAt: null } satisfies EveningRound);
      expect((await evening()).told).toBe(1);
      expect((await evening()).told).toBe(0);
    });
  });
});
