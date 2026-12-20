import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { aiUsage, decisions } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { analysisPace, recordAiUsage, type AiUsageInput } from "./ai-usage.ts";
import { recordEvent } from "./events.ts";
import { applyPlannedOperation, deleteFact, dossierFacts, markTidied, recordFactOperation, tidySummary } from "./fragments.ts";
import { applyAnalysis, saveSummary } from "./learning.ts";
import { upsertMember } from "./members.ts";
import { dayBounds, journalCounts, journalRows, journalSpan, lastReflection, summaryChanges } from "./journal.ts";
import { saveSelfState } from "./self-state.ts";
import { saveSetting } from "./settings.ts";

const url = process.env.TEST_DATABASE_URL;
const TZ = "Europe/Paris";

const call = (runId: string, task: AiUsageInput["task"]): AiUsageInput => ({
  runId,
  task,
  provider: "anthropic",
  model: "claude-haiku-5-5",
  upstreamProvider: null,
  fallbackReason: null,
  inputTokens: 10,
  outputTokens: 5,
  reasoningTokens: 0,
  costUsd: 0.001,
  durationMs: 100,
  status: "ok",
  error: null,
});

describe.skipIf(!url)("journal", () => {
  let conn: ReturnType<typeof createDb>;
  let db: ReturnType<typeof createDb>["db"];
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    const run = "00000000-0000-4000-8000-000000000001";
    await recordAiUsage(db, [call(run, "triage"), call(run, "reply"), call("00000000-0000-4000-8000-000000000002", "embedding")]);
    await recordEvent(db, { kind: "restart", summary: "Redémarrage" });
    await recordEvent(db, { kind: "status", summary: "Statut" });
    await saveSetting(db, "paused", true, null);
    await saveSetting(db, "statusLines", ["un statut"], null);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("counts a day: one per run, events but status, setting changes", async () => {
    const { today, first } = await journalSpan(db, TZ);
    expect(first).toBe(today);
    const { from, to } = await dayBounds(db, today, TZ);
    // A run of two calls, the restart, the pause; vectors, the status and its unlogged lines don't count.
    expect(await journalCounts(db, TZ, from, to)).toEqual({ [today]: 3 });
  });

  it("brings back the raw rows of a day", async () => {
    const { today } = await journalSpan(db, TZ);
    const { from, to } = await dayBounds(db, today, TZ);
    const rows = await journalRows(db, from, to);
    expect(rows.usage).toHaveLength(3);
    expect(rows.events.map((e) => e.kind).sort()).toEqual(["restart", "status"]);
    expect(rows.settings.map((s) => s.key)).toEqual(["paused"]);
  });

  it("finds nothing outside the day", async () => {
    const { from } = await dayBounds(db, "2020-01-01", TZ);
    const { to } = await dayBounds(db, "2020-01-02", TZ);
    expect(await journalCounts(db, TZ, from, to)).toEqual({});
  });

  it("gives the last reflection's versions as numbers", async () => {
    const state = {} as Parameters<typeof saveSelfState>[1];
    await saveSelfState(db, state, "reflection", null);
    await saveSelfState(db, state, "midday", null);
    const last = await lastReflection(db);
    expect(typeof last?.label).toBe("number");
    expect(typeof last?.previous).toBe("number");
  });

  it("tells a merged version from a new fragment, and counts the admin's decision", async () => {
    const tom = "100000000000000001";
    await upsertMember(db, { id: tom, username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    const fact = (content: string) => ({ memberId: tom, category: "other", nature: "fact" as const, confidence: 0.8, content, sourceMessageIds: [], reportedBy: null, replacesRef: null });
    await applyAnalysis(db, { facts: [fact("A une moto rouge."), fact("Joue à Valorant le soir.")], retractions: [], relationships: [], analysedIds: [], at: new Date() });
    const [keep, other] = await dossierFacts(db, tom);
    const { today } = await journalSpan(db, TZ);
    const { from, to } = await dayBounds(db, today, TZ);
    const before = (await journalCounts(db, TZ, from, to))[today] ?? 0;
    const id = await recordFactOperation(db, { memberId: tom, factId: keep?.id ?? null, op: "merge", status: "planned", reason: "test", details: { merged: [{ id: other?.id ?? "", ref: other?.ref ?? "", content: other?.content ?? "" }], after: "A une moto rouge, joue à Valorant." }, run: "nightly" });
    expect(await applyPlannedOperation(db, id, tom)).toBe("applied");
    const rows = await journalRows(db, from, to);
    expect(rows.facts.filter((f) => f.memberId === tom).map((f) => f.replaces).sort()).toEqual([false, false, true]);
    expect(rows.operations.find((o) => o.id === id)).toMatchObject({ status: "applied", createdInSpan: true, decidedInSpan: true, decidedByName: "Tom" });
    expect((await journalCounts(db, TZ, from, to))[today]).toBe(before + 1);
  });

  it("sums up a tidy and lists the reports out of date", async () => {
    const since = new Date(Date.now() - 60 * 60_000);
    // The merge applied by Tom took one fragment away; nothing was moved or rewritten.
    expect(await tidySummary(db, { run: "nightly", since })).toMatchObject({ operations: 1, merges: 1, removed: 1, moved: 0, rewritten: 0, waiting: 0, dossiers: 0 });
    expect((await tidySummary(db, { run: "nightly", since: new Date(Date.now() + 60_000) })).operations).toBe(0);
    const tom = "100000000000000001";
    await markTidied(db, tom);
    expect((await tidySummary(db, { run: "nightly", since })).dossiers).toBe(1);
    await saveSummary(db, { memberId: tom, summary: "Tom.", tagline: null, factCount: 1, model: "test" });
    expect(await summaryChanges(db)).toEqual([]);
    const [fact] = await dossierFacts(db, tom);
    await deleteFact(db, fact?.id ?? "", tom);
    expect(await summaryChanges(db)).toEqual([{ memberId: tom, corrected: 0, removed: 1 }]);
  });

  it("measures the analysis pace from its answered calls only", async () => {
    const since = new Date(Date.now() - 60_000);
    expect(await analysisPace(db, since)).toBeNull();
    const run = "00000000-0000-4000-8000-000000000009";
    await recordAiUsage(db, [{ ...call(run, "analysis"), inputTokens: 1_000, durationMs: 20_000 }, { ...call(run, "analysis"), inputTokens: 3_000, durationMs: 40_000 }, { ...call(run, "analysis"), status: "error", inputTokens: 10, durationMs: 90_000 }]);
    expect(await analysisPace(db, since)).toBe(15);
  });

  it("finds a day's decisions by the day's runs, even past midnight", async () => {
    const { from, to } = await dayBounds(db, "2026-11-10", TZ);
    const at = (iso: string) => new Date(iso);
    const run = (n: number) => `00000000-0000-4000-8000-00000000010${String(n)}`;
    const usage = (runId: string, createdAt: Date, task: "triage" | "embedding" = "triage") => ({ runId, task, provider: "x", model: "m", durationMs: 1, status: "ok" as const, createdAt });
    // Paris: the day runs from 23:00 UTC to 23:00 UTC.
    await db.insert(aiUsage).values([usage(run(1), at("2026-11-10T22:59:50Z")), usage(run(2), at("2026-11-10T23:00:01Z")), usage(run(3), at("2026-11-10T12:00:00Z"), "embedding")]);
    const decision = (messageId: string, runId: string | null, createdAt: Date, outcome = "replied") => ({ messageId, channelId: "c", authorId: "a", outcome, runId, createdAt });
    await db.insert(decisions).values([
      decision("late", run(1), at("2026-11-10T23:00:05Z")),
      decision("next-day-run", run(2), at("2026-11-10T22:59:59Z")),
      decision("with-vectors", run(3), at("2026-11-10T12:00:01Z")),
      decision("no-run", null, at("2026-11-10T10:00:00Z")),
      decision("no-run-ignored", null, at("2026-11-10T10:00:00Z"), "ignored"),
      decision("no-run-next-day", null, at("2026-11-10T23:30:00Z")),
    ]);
    const rows = await journalRows(db, from, to);
    expect(rows.decisions.map((d) => d.messageId).sort()).toEqual(["late", "no-run", "with-vectors"]);
    expect(rows.usage.map((u) => u.runId).sort()).toEqual([run(1), run(3)]);
  });

  it("leaves out of a decision what the journal never shows", async () => {
    const { from, to } = await dayBounds(db, "2026-11-12", TZ);
    const details = {
      sent: "Six.",
      reasoning: "parce que",
      context: ["il aime le padel"],
      steps: [{ tool: "searchWeb", summary: "padel", input: { q: "padel" }, output: "résultats" }],
      triage: { transcript: "tout ce qu'il a lu", reasoning: "adressé", addressed: true, interest: 8, reason: "question", model: null, fallbackReason: null, durationMs: 1, inputTokens: 1, outputTokens: 1 },
      people: [{ id: "a", name: "Nico", affinity: 1, trust: 1, feeling: null }],
      skills: ["météo"],
      memory: { messages: 1, places: [], mood: "calme" },
      private: true,
    };
    await db.insert(decisions).values({ messageId: "heavy", channelId: "c", authorId: "a", outcome: "replied", runId: null, createdAt: new Date("2026-11-12T10:00:00Z"), details });
    const rows = await journalRows(db, from, to);
    const triage = { ...details.triage, transcript: undefined };
    expect(rows.decisions.find((d) => d.messageId === "heavy")?.details).toEqual({ sent: "Six.", reasoning: "parce que", context: ["il aime le padel"], steps: details.steps, triage: JSON.parse(JSON.stringify(triage)) as unknown, private: true });
  });
});
