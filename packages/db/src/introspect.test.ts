import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client.ts";
import { describeIntrospection, ensureIntrospection, introspectProblem, type Introspector } from "./introspect.ts";
import { recordAiUsage } from "./repositories/ai-usage.ts";
import { recordDecision } from "./repositories/decisions.ts";
import { noteTrialOpened, saveAllTrials, saveSetting, saveTester, saveTrialChoice } from "./repositories/settings.ts";
import { decisionTrail, healthReport, isSiteAdmin } from "./repositories/health.ts";
import { upsertMember } from "./repositories/members.ts";
import { createScreenKey } from "./repositories/live-screens.ts";
import { insertMessages } from "./repositories/messages.ts";
import { closedSkills, createSkill, deleteSkill } from "./repositories/skills.ts";
import { grantSiteAdmin } from "./repositories/site.ts";
import { siteAdmins } from "./schema.ts";
import { createTestDatabase } from "./test-utils.ts";

describe("introspectProblem", () => {
  it("lets one read through, nothing else", () => {
    expect(introspectProblem("select count(*) from ai_calls;")).toBeNull();
    expect(introspectProblem("with x as (select 1) select * from x")).toBeNull();
    expect(introspectProblem("delete from ai_calls")).toContain("select");
    expect(introspectProblem("select 1; select 2")).toContain("une seule");
    expect(introspectProblem("  ")).toContain("vide");
  });

  it("describes every view with its columns", () => {
    const text = describeIntrospection();
    expect(text).toContain("- ai_calls (");
    expect(text).toMatch(/- decisions \(.*\) : id, run_id, message_id, channel_id, channel_name, in_dm,/);
    expect(text).not.toContain("public.");
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("introspection", () => {
  let conn: ReturnType<typeof createDb>;
  let db: ReturnType<typeof createDb>["db"];
  let drop: () => Promise<void>;
  let introspector: Introspector;
  const run = randomUUID();

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 3 });
    db = conn.db;
    for (const [id, name] of [["1", "tom"], ["2", "lea"], ["3", "gone"]] as const) {
      await upsertMember(db, { id, username: name, displayName: null, isBot: false, isKnownAiBot: false });
    }
    await db.execute(sql`update members set opted_out_at = now() where id = '3'`);
    await insertMessages(db, [
      { id: "m1", guildId: "g", channelId: "c1", authorId: "1", content: "un secret", replyToId: null, mentionedIds: [], createdAt: new Date() },
      { id: "m2", guildId: null, channelId: "dm", authorId: "2", content: "en privé", replyToId: null, mentionedIds: [], createdAt: new Date() },
    ]);
    await recordAiUsage(db, [
      { runId: run, task: "reply", provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0.01, durationMs: 900, status: "ok", error: null, detail: "sendReply" },
      { runId: run, task: "reply", provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, costUsd: null, durationMs: 300, status: "error", error: "boom", detail: null },
      { runId: randomUUID(), task: "triage", provider: "groq", model: "t", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 100, status: "ok", error: null, detail: "Tom parle de son secret" },
    ]);
    await recordDecision(db, { runId: run, messageId: "m1", channelId: "c1", channelName: "général", guildId: "g", authorId: "1", outcome: "replied", reason: "on lui parle", addressed: true, inAgents: false, interest: 3, content: "un secret", details: { steps: [{ tool: "sendReply", summary: "répondu" }], sent: "ok" } });
    await recordDecision(db, { runId: null, messageId: "m2", channelId: "dm", channelName: null, guildId: null, authorId: "2", outcome: "replied", reason: "MP sur un sujet privé", addressed: true, inAgents: false, interest: 3, content: "en privé", details: null });
    await createScreenKey(db, "1", "Bureau");
    await saveSetting(db, "spontaneity", 2, "1");
    await saveSetting(db, "paused", false, "3");
    await (await ensureIntrospection(conn.client, test.url)).close();
    // Twice, as on every start: the password changes.
    introspector = await ensureIntrospection(conn.client, test.url);
  });

  afterAll(async () => {
    await introspector.close();
    await conn.close();
    await drop();
  });

  it("reads its views, without message text, triage reasons or DM details", async () => {
    const calls = await introspector.run("select task, status, detail from ai_calls order by task::text, status::text");
    expect(calls).toMatchObject({ ok: true, rows: [{ task: "reply", status: "error", detail: null }, { task: "reply", status: "ok", detail: "sendReply" }, { task: "triage", detail: null }] });
    const dm = await introspector.run("select in_dm, reason, channel_name from decisions where in_dm");
    expect(dm).toMatchObject({ ok: true, rows: [{ in_dm: true, reason: null, channel_name: null }] });
    expect(await introspector.run("select * from messages")).toMatchObject({ ok: true, columns: expect.not.arrayContaining(["content"]) as unknown });
  });

  it("sees the screens' keys without the key, and how much each table weighs", async () => {
    const keys = await introspector.run("select * from screen_keys");
    expect(keys).toMatchObject({ ok: true, rows: [{ name: "Bureau", settings_bytes: expect.any(Number) as unknown }] });
    expect(keys.ok && keys.columns).not.toEqual(expect.arrayContaining(["key_hash"]));
    expect(keys.ok && keys.columns).not.toEqual(expect.arrayContaining(["hint"]));
    const tables = await introspector.run("select name, dead_rows, total_bytes from tables where name = 'screen_keys'");
    expect(tables).toMatchObject({ ok: true, rows: [{ name: "screen_keys", total_bytes: expect.any(String) as unknown }] });
  });

  it("sees its settings and who changed them, never an opted-out member's ID", async () => {
    const rows = await introspector.run("select key, value, updated_by from settings where key in ('spontaneity', 'paused') order by key");
    expect(rows).toMatchObject({ ok: true, rows: [{ key: "paused", value: false, updated_by: null }, { key: "spontaneity", value: 2, updated_by: "1" }] });
  });

  it("doesn't see the game's trials, nor who may see them", async () => {
    await saveTrialChoice(db, "beau", "on", ["beau"], "1");
    await saveTester(db, "2", "play", "1");
    await noteTrialOpened(db, "2");
    await saveAllTrials(db, "off", ["beau"], "1");
    expect(await introspector.run("select key from settings where key like 'game_%'")).toMatchObject({ ok: true, rows: [] });
  });

  it("leaves out people who asked to be forgotten", async () => {
    expect(await introspector.run("select id from members order by id")).toMatchObject({ rows: [{ id: "1" }, { id: "2" }] });
  });

  it("can't reach the tables themselves, nor write anything", async () => {
    expect(await introspector.run("select content from public.messages")).toMatchObject({ ok: false, error: expect.stringContaining("permission denied") as unknown });
    expect(await introspector.run("select * from web_session")).toMatchObject({ ok: false });
    expect(await introspector.run("with x as (delete from ai_calls returning 1) select * from x")).toMatchObject({ ok: false });
    // Its login user belongs to no other role: it can't take the bot's back.
    expect(await introspector.run("select set_config('role', 'postgres', false)")).toMatchObject({ ok: false });
    expect(await introspector.run("select set_config('session_authorization', 'postgres', false)")).toMatchObject({ ok: false });
    expect(await introspector.run("select current_user, session_user")).toMatchObject({ rows: [{ current_user: "archive9_introspect", session_user: "archive9_introspect" }] });
    const [row] = await db.execute<{ n: number }>(sql`select count(*)::int as n from ai_usage`);
    expect(row?.n).toBe(3);
  });

  it("stops at its row and time limits", async () => {
    const many = await introspector.run("select generate_series(1, 30) as n", { maxRows: 10, timeoutMs: 5_000 });
    expect(many).toMatchObject({ ok: true, truncated: true });
    expect(many.ok && many.rows).toHaveLength(10);
    expect(await introspector.run("select pg_sleep(2)", { maxRows: 10, timeoutMs: 200 })).toMatchObject({ ok: false, error: expect.stringContaining("timeout") as unknown });
  });

  it("sums up its health and explains a decision", async () => {
    const report = await healthReport(db, new Date(Date.now() - 60 * 60_000));
    expect(report.byTask.find((t) => t.task === "reply")).toMatchObject({ calls: 2, errors: 1 });
    expect(report.decisions).toEqual({ replied: 2 });
    expect(report.pendingMessages).toBe(2);
    expect(report.errors[0]).toMatchObject({ task: "reply", error: "boom", count: 1, recovered: false });
    const trail = await decisionTrail(db, "m1");
    expect(trail).toMatchObject({ outcome: "replied", authorName: "tom", calls: [{ status: "ok" }, { status: "error", error: "boom" }] });
    expect(await decisionTrail(db, "nope")).toBeNull();
  });

  it("knows the site's admins: the owner and those granted", async () => {
    expect(await isSiteAdmin(db, "1", "1")).toBe(true);
    expect(await isSiteAdmin(db, "2", "1")).toBe(false);
    await grantSiteAdmin(db, "2", "1");
    expect(await isSiteAdmin(db, "2", null)).toBe(true);
    await db.delete(siteAdmins);
  });

  it("lists closed skills with who closed them", async () => {
    const id = await createSkill(db, { name: "Pirate", kind: "permanent", triggers: [], rule: "Parle comme un pirate.", channelId: null, memberId: null }, "1");
    await deleteSkill(db, id ?? "", "2");
    expect(await closedSkills(db)).toMatchObject([{ name: "Pirate", deletedBy: "lea", authorName: "tom" }]);
  });
});
