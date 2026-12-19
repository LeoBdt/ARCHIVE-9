import { createDb, listEvents, openrouterDays, recordAiUsage, schema, type AiUsageInput } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { randomUUID } from "node:crypto";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkCosts, dayWords, reportYesterday, snapshotAccount } from "./costs.ts";

const url = process.env.TEST_DATABASE_URL;
const log = pino({ level: "silent" });
const HOUR = 60 * 60_000;

const call = (over: Partial<AiUsageInput>): AiUsageInput => ({
  runId: randomUUID(),
  task: "reply",
  provider: "openrouter",
  model: "deepseek/deepseek-v3.2",
  upstreamProvider: null,
  fallbackReason: null,
  inputTokens: 1000,
  outputTokens: 100,
  reasoningTokens: 0,
  costUsd: null,
  durationMs: 1000,
  status: "ok",
  error: null,
  ...over,
});

/** OpenRouter as the tests see it: generation costs, the key's usage, the account's credits. */
function openrouter(costs: Record<string, number>, usage: { value: number }) {
  return (input: string | URL | Request) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
    if (u.pathname.endsWith("/generation")) {
      const cost = costs[u.searchParams.get("id") ?? ""];
      return cost === undefined ? json({ error: "not found" }, 404) : json({ data: { total_cost: cost } });
    }
    if (u.pathname.endsWith("/key")) return json({ data: { usage: usage.value } });
    if (u.pathname.endsWith("/credits")) return json({ data: { total_credits: 10, total_usage: usage.value } });
    return json({}, 404);
  };
}

describe.skipIf(!url)("costs", () => {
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

  it("prices every generation of a call afterwards, and waits for those OpenRouter doesn't know yet", async () => {
    const { db } = conn;
    await recordAiUsage(db, [
      call({ costUsd: 0.001, costSource: "reported", generationIds: ["gen-a", "gen-b"] }),
      call({ status: "error", error: "No object generated", generationIds: ["gen-c"] }),
      call({ generationIds: ["gen-late"] }),
      call({ provider: "groq", model: "g", costUsd: 0, costSource: "free" }),
    ]);
    await db.update(schema.aiUsage).set({ createdAt: new Date(Date.now() - 5 * 60_000) });
    const fetch = openrouter({ "gen-a": 0.001, "gen-b": 0.0025, "gen-c": 0.004 }, { value: 0 });
    expect(await checkCosts({ db, log, apiKey: "k", fetch })).toEqual({ exact: 2, pending: 1 });
    const rows = await db.select().from(schema.aiUsage);
    expect(rows.map((r) => [r.generationIds.join(), r.costUsd, r.costSource]).sort()).toEqual([
      ["", 0, "free"],
      ["gen-a,gen-b", 0.0035, "exact"],
      ["gen-c", 0.004, "exact"],
      ["gen-late", null, null],
    ]);
    expect(rows.find((r) => r.generationIds[0] === "gen-late")?.costChecks).toBe(1);
    // Exact ones aren't asked again.
    expect(await checkCosts({ db, log, apiKey: "k", fetch })).toEqual({ exact: 0, pending: 1 });
  });

  it("compares OpenRouter's count with ours per UTC day, and says yesterday's in the journal", async () => {
    const { db } = conn;
    await db.delete(schema.aiUsage);
    const today = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const yesterday = today - 24 * HOUR;
    await db.insert(schema.openrouterSnapshots).values([
      { keyUsageUsd: 5, takenAt: new Date(yesterday + 0.1 * HOUR) },
      { keyUsageUsd: 5.3, takenAt: new Date(yesterday + 12 * HOUR) },
      { keyUsageUsd: 5.5, takenAt: new Date(today + 0.1 * HOUR) },
    ]);
    await recordAiUsage(db, [call({ costUsd: 0.2, costSource: "exact" }), call({ costUsd: 0.25, costSource: "exact" }), call({}), call({ provider: "tavily", task: "web", costUsd: 0.008 })]);
    await db.update(schema.aiUsage).set({ createdAt: new Date(yesterday + 3 * HOUR) });
    const [day] = await openrouterDays(db, 2);
    expect(day).toMatchObject({ day: new Date(yesterday).toISOString().slice(0, 10), openrouterUsd: 0.5, countedUsd: 0.45, unknown: 1, open: false });
    expect(dayWords(day ?? ({} as never))).toMatch(/^Comptes du \d\d\/\d\d : OpenRouter 0,500 \$, comptés 0,450 \$, écart \+0,050 \$, 1 appel sans coût connu$/);

    const usage = { value: 5.6 };
    const deps = { db, log, apiKey: "k", fetch: openrouter({}, usage), now: () => today + 2 * HOUR };
    expect(await snapshotAccount(deps)).toBe(true);
    expect(await snapshotAccount(deps)).toBe(false);
    expect(await reportYesterday(deps)).toBe(true);
    expect(await reportYesterday(deps)).toBe(false);
    const [event] = await listEvents(db, { kinds: ["costs"] });
    expect(event?.data).toMatchObject({ openrouterUsd: 0.5, countedUsd: 0.45, balanceUsd: 4.4 });
    const snaps = await db.select().from(schema.openrouterSnapshots);
    expect(snaps.filter((s) => s.keyUsageUsd === 5.6)).toHaveLength(1);
  });
});
