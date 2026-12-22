import { createDb, listEvents, openrouterDays, recordAiUsage, recordEvent, schema, tokenPassDay, tokenPassOverview, type AiUsageInput } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { randomUUID } from "node:crypto";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkCosts, checkGatewayVersions, checkPassValues, dayWords, noticePassReturn, passAlerts, passPauseWords, reportYesterday, snapshotAccount, snapshotTokenPass, TokenPassWatch } from "./costs.ts";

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
      { keyUsageUsd: 5.5, takenAt: new Date(today) },
    ]);
    await recordAiUsage(db, [call({ costUsd: 0.2, costSource: "exact" }), call({ costUsd: 0.25, costSource: "exact" }), call({}), call({ provider: "tavily", task: "web", costUsd: 0.008 })]);
    await db.update(schema.aiUsage).set({ createdAt: new Date(yesterday + 3 * HOUR) });
    const [day] = await openrouterDays(db, 2);
    expect(day).toMatchObject({ day: new Date(yesterday).toISOString().slice(0, 10), openrouterUsd: 0.5, countedUsd: 0.45, unknown: 1, open: false });
    expect(dayWords(day ?? ({} as never))).toMatch(/^Comptes du \d\d\/\d\d : OpenRouter 0,500 \$, comptés 0,450 \$, écart \+0,050 \$, 1 appel sans coût connu$/);

    const usage = { value: 5.6 };
    const deps = { db, log, apiKey: "k", fetch: openrouter({}, usage), now: () => Math.max(Date.now(), today + HOUR) };
    expect(await snapshotAccount(deps)).toBe(true);
    expect(await snapshotAccount(deps)).toBe(false);
    expect(await reportYesterday(deps)).toBe(true);
    expect(await reportYesterday(deps)).toBe(false);
    const [event] = await listEvents(db, { kinds: ["costs"] });
    expect(event?.data).toMatchObject({ openrouterUsd: 0.5, countedUsd: 0.45, balanceUsd: 4.4 });
    const snaps = await db.select().from(schema.openrouterSnapshots);
    expect(snaps.filter((s) => s.keyUsageUsd === 5.6)).toHaveLength(1);
  });

  it("asks the gateway what each Token Pass call took", async () => {
    const { db } = conn;
    await db.delete(schema.aiUsage);
    await recordAiUsage(db, [
      call({ provider: "gateway", model: "deepseek/deepseek-v4.1-flash-1214", costUsd: 0, costSource: "token-pass", passUsd: 0.002, generationIds: ["gen_a", "gen_b"] }),
      call({ provider: "gateway", model: "deepseek/deepseek-v4.1-flash-1214", costUsd: 0, costSource: "token-pass", generationIds: ["gen_late"] }),
    ]);
    await db.update(schema.aiUsage).set({ createdAt: new Date(Date.now() - 5 * 60_000) });
    const values: Record<string, [number, number]> = { gen_a: [0.001, 0.0001], gen_b: [0.0015, 0.00015] };
    const fetch = (input: string | URL | Request) => {
      const id = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url).searchParams.get("id") ?? "";
      const v = values[id];
      return Promise.resolve(v ? Response.json({ data: { market_cost: v[0], total_cost: v[1] } }) : new Response("", { status: 404 }));
    };
    expect(await checkPassValues({ db, log, apiKey: "k", gatewayKey: "vck", fetch })).toEqual({ exact: 1, pending: 1 });
    const rows = await db.select().from(schema.aiUsage);
    expect(rows.map((r) => [r.generationIds.join(), r.passUsd, r.passDebitUsd, r.passExact]).sort()).toEqual([
      ["gen_a,gen_b", 0.0025, 0.00025, true],
      ["gen_late", null, null, false],
    ]);
  });

  it("reads the pass, says 80 % of a window or of the month once, and the day's part in the report", async () => {
    const { db } = conn;
    await db.delete(schema.botEvents);
    const ends = new Date(Date.now() + 2 * HOUR);
    let used = 0.82;
    const fetch = () =>
      Promise.resolve(
        Response.json({ token_pass: { granted: 5, remaining: 0.9, resets_at: "2027-01-20T08:00:00Z", window: { limit: 1, used, started_at: "2026-12-20T07:12:00Z", resets_at: ends.toISOString() } } }),
      );
    const pass = new TokenPassWatch();
    const deps = { db, log, apiKey: "k", gatewayKey: "vck", pass, fetch, timezone: "Europe/Paris" };
    const reading = await snapshotTokenPass(deps);
    expect(pass.windowEndsAt()).toBe(ends.getTime());
    expect(await passAlerts(deps, reading ?? ({} as never))).toBe(2);
    used = 0.9;
    expect(await passAlerts(deps, (await snapshotTokenPass(deps)) ?? ({} as never))).toBe(0);
    const events = await listEvents(db, { kinds: ["costs"] });
    expect(events.map((e) => e.summary).sort()).toEqual([
      expect.stringMatching(/^Token Pass : 82 % de la fenêtre de 5 h utilisés \(0,82 \$ sur 1 \$\), elle finit à \d\d:\d\d$/),
      "Token Pass : 82 % du mois utilisés (4,10 $ sur 5 $), il revient le 20/01 à 09:00",
    ]);

    // The day: Vercel's count went down by 0.03, our calls took 0.025.
    await db.delete(schema.tokenPassSnapshots);
    await db.delete(schema.aiUsage);
    const day = Date.parse("2026-12-19T00:00:00Z");
    const month = new Date("2027-01-20T08:00:00Z");
    await db.insert(schema.tokenPassSnapshots).values([
      { grantedUsd: 5, remainingUsd: 4.5, monthEndsAt: month, takenAt: new Date(day + 0.05 * HOUR) },
      { grantedUsd: 5, remainingUsd: 4.47, monthEndsAt: month, takenAt: new Date(day + 24.05 * HOUR) },
    ]);
    await recordAiUsage(db, [call({ provider: "gateway", costUsd: 0, costSource: "token-pass", passUsd: 0.25, passDebitUsd: 0.025 })]);
    await db.update(schema.aiUsage).set({ createdAt: new Date(day + 3 * HOUR) });
    const passDay = await tokenPassDay(db, "2026-12-19");
    expect(passDay).toMatchObject({ countedUsd: 0.025, calls: 1 });
    expect(passDay?.vercelUsd).toBeCloseTo(0.03);
    const words = dayWords({ day: "2026-12-19", openrouterUsd: 0.2, countedUsd: 0.2, unknown: 0, from: "", to: "", open: false }, passDay);
    expect(words).toBe("Comptes du 19/12 : OpenRouter 0,200 $, comptés 0,200 $, écart +0,000 $ · Token Pass 0,030 $ du pass (Vercel), 0,025 $ comptés");
  });

  it("says when the pass answers again, with the calls made by the fallback meanwhile", async () => {
    const { db } = conn;
    await db.delete(schema.botEvents);
    await db.delete(schema.aiUsage);
    const paused = new Date(Date.now() - HOUR);
    await recordEvent(db, { kind: "costs", summary: passPauseWords("pass_window", new Date(), "DeepSeek V4.1 Flash chez OpenRouter", "Europe/Paris"), data: { pass: "pass_window" }, at: paused });
    const deps = { db, log, apiKey: "k", gatewayKey: "vck" };
    expect(await noticePassReturn(deps)).toBe(false);
    const back = new Date(paused.getTime() + 30 * 60_000);
    // recordAiUsage passes its rows through: an old date is kept.
    await recordAiUsage(db, [
      { ...call({ costUsd: 0.01, costSource: "exact", fallbackReason: "gateway:deepseek/deepseek-v4.1-flash-1214 pass_window" }), createdAt: new Date(paused.getTime() + 60_000) } as AiUsageInput,
      { ...call({ provider: "gateway", costUsd: 0, costSource: "token-pass" }), createdAt: back } as AiUsageInput,
    ]);
    let told = 0;
    expect(await noticePassReturn({ ...deps, onPassBack: () => { told++; } })).toBe(true);
    expect(await noticePassReturn(deps)).toBe(false);
    const [event] = await listEvents(db, { kinds: ["costs"], limit: 1 });
    expect(event?.summary).toBe("Retour au Token Pass : nouvelle fenêtre de 5 h · 1 appel en secours pendant la pause (0,010 $)");
    expect(event?.createdAt.getTime()).toBe(back.getTime());
    expect(told).toBe(1);
  });

  it("learns Vercel's dated versions first, then says each new one once", async () => {
    const { db } = conn;
    await db.delete(schema.botEvents);
    let ids = ["deepseek/deepseek-v4.1-flash", "deepseek/deepseek-v4.1-flash-1017", "deepseek/deepseek-v4.1-flash-1214", "deepseek/deepseek-v4.1-flash-1214-fast"];
    const fetch = () => Promise.resolve(Response.json({ data: ids.map((id) => ({ id })) }));
    let now = Date.now();
    const deps = { db, log, apiKey: "k", gatewayKey: "vck", pinnedModels: ["deepseek/deepseek-v4.1-flash-1214"], fetch, now: () => now };
    expect(await checkGatewayVersions(deps)).toBe(0);
    ids = [...ids, "deepseek/deepseek-v4.1-flash-0215", "deepseek/deepseek-v4.1-flash-0215-fast"];
    expect(await checkGatewayVersions(deps)).toBe(0); // checked less than a day ago
    now += 25 * HOUR;
    expect(await checkGatewayVersions(deps)).toBe(1);
    now += 25 * HOUR;
    expect(await checkGatewayVersions(deps)).toBe(0);
    const events = await listEvents(db, { kinds: ["costs"] });
    expect(events.map((e) => e.summary)).toEqual(["Nouvelle version chez Vercel : DeepSeek V4.1 Flash -0215 (j'utilise -1214)"]);
  });

  it("gives the site the pass's month, its window, the last windows and each task's part", async () => {
    const { db } = conn;
    await db.delete(schema.tokenPassSnapshots);
    await db.delete(schema.aiUsage);
    await db.delete(schema.botEvents);
    const now = Date.now();
    const start = new Date(now - 2 * HOUR);
    await db.insert(schema.tokenPassSnapshots).values([
      { grantedUsd: 5, remainingUsd: 4.5, monthEndsAt: new Date(now + 10 * 24 * HOUR), windowLimitUsd: 1, windowUsedUsd: 1, windowStartedAt: new Date(now - 8 * HOUR), windowEndsAt: new Date(now - 3 * HOUR), takenAt: new Date(now - 4 * HOUR) },
      { grantedUsd: 5, remainingUsd: 4.46, monthEndsAt: new Date(now + 10 * 24 * HOUR), windowLimitUsd: 1, windowUsedUsd: 0.04, windowStartedAt: start, windowEndsAt: new Date(now + 3 * HOUR), takenAt: new Date(now - 60_000) },
    ]);
    await recordEvent(db, { kind: "costs", summary: "pleine", data: { pass: "pass_window" }, at: new Date(now - 5 * HOUR) });
    await recordAiUsage(db, [
      { ...call({ provider: "gateway", costUsd: 0, costSource: "token-pass", passUsd: 0.4, passDebitUsd: 0.04, inputTokens: 1000, cachedInputTokens: 900 }), createdAt: new Date(now - HOUR) } as AiUsageInput,
      { ...call({ costUsd: 0.01, costSource: "exact", fallbackReason: "gateway:x pass_window" }), createdAt: new Date(now - 4.5 * HOUR) } as AiUsageInput,
      { ...call({ task: "triage", costUsd: 0.002, costSource: "exact" }), createdAt: new Date(now - HOUR) } as AiUsageInput,
    ]);
    const view = await tokenPassOverview(db, now);
    expect(view).toMatchObject({ grantedUsd: 5, marketRatio: 10, ourMonthUsd: 0.04, window: { usedUsd: 0.04, limitUsd: 1, ourUsd: 0.04, calls: 1, cacheShare: 0.9 } });
    expect(view?.usedUsd).toBeCloseTo(0.54);
    expect(view?.windows.map((w) => [w.open, w.calls, w.fullAt !== null, w.fallbacks])).toEqual([
      [true, 1, false, null],
      [false, 0, true, 1],
    ]);
    expect(view?.byTask.map((t) => [t.task, t.passCalls, t.fallbacks]).sort()).toEqual([
      ["reply", 1, 1],
      ["triage", 0, 0],
    ]);
  });
});

