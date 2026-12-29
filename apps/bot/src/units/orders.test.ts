import type { UnitId } from "@archive-9/core";
import { addUnitTask, applyAnalysis, createDb, factCounts, forgetMember, markTidied, openUnitTasks, recordAiUsage, recordFactOperation, saveSummary, upsertMember, writeBotState, type UnitTask } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { PermissionFlagsBits, type Message } from "discord.js";
import { pino } from "pino";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const work = vi.hoisted(() => ({ tidyDossier: vi.fn(), refreshSummaries: vi.fn(), runAnalysis: vi.fn() }));
const ai = vi.hoisted(() => ({ unitSays: vi.fn() }));
vi.mock("@archive-9/ai", async (original) => ({ ...(await original<object>()), ...ai }));
vi.mock("../learning/tidy.ts", () => ({ tidyDossier: work.tidyDossier }));
vi.mock("../learning/analyse.ts", () => ({ refreshSummaries: work.refreshSummaries, runAnalysis: work.runAnalysis }));
vi.mock("../learning/jobs.ts", () => ({ ANALYSIS_LOCK: 1 }));
vi.mock("./minds.ts", () => ({ mindOf: () => Promise.resolve(null) }));

const { Orders } = await import("./orders.ts");

const url = process.env.TEST_DATABASE_URL;
const LOU = "100000000000000001";
const MAX = "100000000000000002";
const GUILD = "500000000000000000";
const AGENTS = "600";

interface Said {
  unit: UnitId | 9;
  content: string;
  channelId: string;
  replyTo?: string;
}

describe.skipIf(!url)("Orders", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let orders: InstanceType<typeof Orders>;
  const all: InstanceType<typeof Orders>[] = [];
  const said: Said[] = [];
  const reacted: [number, string][] = [];
  const settings = { paused: false, channelDirectory: [{ id: "c1", name: "labo", isPublic: true }, { id: "secret", name: "bureau", isPublic: false }] };
  let connected: UnitId[] = [];
  let budget = 1;
  const compose = vi.fn(() => Promise.resolve({ ok: true, text: "Dehors il pleut." }));

  const channels = new Map(
    ["c1", "secret", "deaf", "a1"].map((id) => [id, { id, name: id === "c1" ? "labo" : id, parentId: id === "a1" ? AGENTS : null, isTextBased: () => true, isSendable: () => true, send: (m: { content: string; reply?: { messageReference: string } }) => (said.push({ unit: 9, content: m.content, channelId: id, replyTo: m.reply?.messageReference }), Promise.resolve({ id: "x" })) }]),
  );
  function make() {
    const one = new Orders({
      learning: { db: conn.db, ai: null, log: pino({ level: "silent" }), timezone: "Europe/Paris", channelName: (id: string) => channels.get(id)?.name ?? null },
      client: conn.client,
      settings: { value: settings, budgets: () => ({ analysis: budget, reply: 1 }), isListened: (id: string) => id !== "deaf" },
      accounts: {
        has: (unit: UnitId) => connected.includes(unit),
        say: (unit: UnitId, m: Omit<Said, "unit">) => (connected.includes(unit) && channels.has(m.channelId) ? (said.push({ unit, ...m }), Promise.resolve("m")) : Promise.resolve(null)),
        react: (unit: number, _c: string, _m: string, emoji: string) => (reacted.push([unit, emoji]), Promise.resolve(true)),
      },
      discord: {
        channels: { cache: channels, fetch: (id: string) => (id === "dm" ? Promise.resolve({ ...channels.get("c1"), send: (m: { content: string }) => (said.push({ unit: 9, content: m.content, channelId: "dm" }), Promise.resolve({ id: "x" })) }) : channels.has(id) ? Promise.resolve(channels.get(id)) : Promise.reject(new Error("Unknown Channel"))) },
        guilds: { cache: new Map([[GUILD, { channels: { cache: channels } }]]) },
      },
      guildId: GUILD,
      agentsCategoryId: AGENTS,
      siteOwnerId: null,
      compose,
      retryMs: 20,
    } as unknown as ConstructorParameters<typeof Orders>[0]);
    all.push(one);
    return one;
  }
  function from(id: string, o: { admin?: boolean; bot?: boolean; dm?: boolean; channelId?: string } = {}): Message {
    const member = { id, guild: { ownerId: "owner" }, permissions: { has: (f: bigint) => Boolean(o.admin) && f === PermissionFlagsBits.Administrator } };
    return { id: `m-${id}`, author: { id, bot: o.bot ?? false }, guildId: o.dm ? null : GUILD, channelId: o.dm ? "dm" : (o.channelId ?? "c1"), client: { guilds: { cache: new Map([[GUILD, { members: { fetch: () => Promise.resolve(member) } }]]) } } } as unknown as Message;
  }
  const own = { unit: 3, memberId: LOU } as const;
  const his = { unit: 3, memberId: MAX } as const;
  const tasks = () => conn.db.query.unitTasks.findMany({ orderBy: (t, { asc }) => asc(t.createdAt) });
  const until = async (check: () => Promise<boolean> | boolean) => {
    await vi.waitFor(async () => {
      expect(await check()).toBe(true);
    }, { timeout: 15_000, interval: 10 });
  };
  const over = (n = 1) => until(async () => (await tasks()).filter((t) => t.endedAt !== null).length === n);
  const evening = (on: boolean) => Promise.all([writeBotState(conn.db, "jobs", { step: on ? "rangement" : null }), writeBotState(conn.db, "evening_tidy", { startedAt: new Date().toISOString(), endedAt: on ? null : new Date().toISOString() })]);
  const usage = (runId: string, status: "ok" | "error") => recordAiUsage(conn.db, [{ runId, task: "analysis", provider: "p", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 1, status, error: null, detail: "rangement Lou" }]);

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 4 });
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    said.length = 0;
    reacted.length = 0;
    settings.paused = false;
    connected = [2, 3, 4, 5, 8];
    budget = 1;
    for (const table of ["members", "unit_tasks", "bot_events", "bot_state", "ai_usage"]) await conn.client.unsafe(`delete from ${table}`);
    for (const [id, name] of [[LOU, "Lou"], [MAX, "Max"]] as const) {
      await upsertMember(conn.db, { id, username: name.toLowerCase(), displayName: name, isBot: false, isKnownAiBot: false });
      const facts = ["Joue au foot le dimanche.", "Déteste le café.", "Habite près du port."].map((content) => ({ memberId: id, category: "other", nature: "fact" as const, confidence: 0.8, content, sourceMessageIds: [], reportedBy: null, replacesRef: null }));
      await applyAnalysis(conn.db, { facts, retractions: [], relationships: [], analysedIds: [], at: new Date() });
    }
    // Its own words by default: the code's line.
    ai.unitSays.mockImplementation((_ai: unknown, input: { fallback: string }) => Promise.resolve({ text: input.fallback, usage: [], written: false }));
    work.tidyDossier.mockImplementation(async (_deps: unknown, memberId: string, run: "nightly", runId: string) => {
      const op = (kind: "merge" | "rewrite", status: "done" | "planned", merged: { id: string; ref: string; content: string }[] = []) => recordFactOperation(conn.db, { memberId, factId: null, op: kind, status, reason: "doublon", details: { merged }, run });
      await op("merge", "done", [{ id: "x", ref: "AAAAAA", content: "" }]);
      await op("rewrite", "done");
      await op("merge", "planned");
      await usage(runId, "ok");
      await markTidied(conn.db, memberId);
      return { read: true, done: 2, planned: 1, costUsd: 0 };
    });
    work.refreshSummaries.mockResolvedValue(1);
    work.runAnalysis.mockResolvedValue({ messages: 4, facts: 2, failed: false });
    orders = make();
  });
  afterEach(async () => {
    for (const o of all.splice(0)) o.stop();
    // What was running ends before the tables are emptied.
    await new Promise((resolve) => setTimeout(resolve, 60));
  });

  it("lets everyone order for their own dossier, and only admins for the rest", async () => {
    const report = { unit: 4, memberId: MAX } as const;
    expect(await orders.give(own, from(LOU))).toMatchObject({ ok: true });
    expect(await orders.give(his, from(LOU))).toMatchObject({ ok: false, reason: expect.stringContaining("admin") as string });
    expect(await orders.give(report, from(LOU))).toMatchObject({ ok: false });
    expect(await orders.give({ unit: 2, channelId: "c1" }, from(LOU))).toMatchObject({ ok: false, reason: expect.stringContaining("admins") as string });
    expect(await orders.give(own, from(LOU, { bot: true }))).toMatchObject({ ok: false });
    expect(await orders.isAdmin(from(LOU))).toBe(false);
    expect(await orders.isAdmin(from(LOU, { admin: true }))).toBe(true);
    expect(await orders.give(his, from(LOU, { admin: true }))).toMatchObject({ ok: true, state: "waits" });
  });

  it("says when it starts and what it really did, about this dossier only", async () => {
    await orders.start();
    const given = await orders.give(own, from(LOU));
    expect(given).toMatchObject({ ok: true, state: "starts", behind: null, announces: true, facts: expect.arrayContaining(["3 fragments dans le dossier de Lou", "jamais rangé jusqu'ici"]) as string[] });
    await over();
    await until(() => said.length === 2);
    const [task] = await tasks();
    expect(work.tidyDossier).toHaveBeenCalledExactlyOnceWith(expect.anything(), LOU, "nightly", task?.id);
    expect(reacted).toEqual([[3, "🫡"]]);
    expect(said.map((s) => [s.unit, s.replyTo])).toEqual([[3, `m-${LOU}`], [3, `m-${LOU}`]]);
    expect(said[0]?.content).toMatch(/dossier de Lou.*3 fragments/);
    expect(said[1]?.content).toMatch(/Dossier de Lou rangé en 1 s : 1 fusion, 1 fragment reformulé, 1 proposition qui attend un admin\. Je n'ai touché qu'à ce dossier/);
    expect(task).toMatchObject({ status: "done", askedBy: LOU, origin: "order", result: expect.stringContaining("1 fusion") as string });
    const [event] = await conn.db.query.botEvents.findMany({ where: (t, { eq }) => eq(t.kind, "unit_order") });
    expect(event).toMatchObject({ memberId: LOU, data: { unit: 3, taskId: task?.id, targetId: LOU } });
  });

  it("starts once the answer is out, and says so once when that answer already did", async () => {
    await orders.start();
    const answer = Promise.withResolvers<boolean>();
    expect(await orders.give(own, from(LOU), { by: 3, answered: answer.promise })).toMatchObject({ state: "starts", announces: false });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(work.tidyDossier).not.toHaveBeenCalled();
    answer.resolve(true);
    await until(() => said.length === 1);
    expect(said[0]?.content).toContain("Dossier de Lou rangé");
    // Its answer never left: it announces the start after all.
    await orders.give(his, from(MAX), { by: 3, answered: Promise.resolve(false) });
    await until(() => said.length === 3);
    expect(said[1]?.content).toMatch(/dossier de Max/);
  });

  it("waits its turn instead of refusing, one task at a time, and names what it waits for", async () => {
    const gate = Promise.withResolvers<undefined>();
    work.tidyDossier.mockImplementationOnce(async (_d: unknown, id: string, _r: string, runId: string) => {
      await gate.promise;
      await usage(runId, "ok");
      await markTidied(conn.db, id);
      return { read: true };
    });
    await orders.start();
    const [first, second] = await Promise.all([orders.give(own, from(LOU)), orders.give(his, from(MAX))]);
    expect(first).toMatchObject({ state: "starts" });
    expect(second).toMatchObject({ state: "waits", behind: "le rangement du dossier de Lou", announces: true });
    await until(() => work.tidyDossier.mock.calls.length === 1);
    expect(await orders.give(own, from(LOU))).toMatchObject({ ok: false, reason: expect.stringContaining("déjà en cours") as string });
    expect(await orders.give(his, from(MAX))).toMatchObject({ ok: false, reason: expect.stringContaining("attend son tour") as string });
    expect(await orders.give({ unit: 2, channelId: "c1" }, from(LOU, { admin: true }))).toMatchObject({ ok: false, reason: expect.stringContaining("rien de nouveau") as string });
    gate.resolve(undefined);
    await over(2);
    expect(work.tidyDossier.mock.calls.map((c) => c[1] as string)).toEqual([LOU, MAX]);
  });

  it("waits for the end of the evening round, which may have done the job", async () => {
    await evening(true);
    await orders.start();
    expect(await orders.give(own, from(LOU))).toMatchObject({ ok: true, state: "waits", behind: expect.stringContaining("tour du soir") as string });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect((await tasks())[0]).toMatchObject({ status: "waiting" });
    // The round goes through this dossier meanwhile.
    await recordFactOperation(conn.db, { memberId: LOU, factId: null, op: "delete", status: "done", reason: "bruit", details: {}, run: "nightly" });
    await markTidied(conn.db, LOU);
    await evening(false);
    orders.kick();
    await over();
    expect(work.tidyDossier).not.toHaveBeenCalled();
    await until(() => said.length === 1);
    expect(said[0]?.content).toMatch(/Le dossier de Lou a été rangé à \d\d:\d\d, pendant que la demande attendait : 1 fragment supprimé/);
    expect((await tasks())[0]).toMatchObject({ status: "done" });
  });

  it("refuses when there is nothing to do, or no budget left", async () => {
    await markTidied(conn.db, LOU);
    expect(await orders.give(own, from(LOU))).toMatchObject({ ok: false, reason: expect.stringContaining("rien de nouveau dans le dossier de Lou") as string });
    expect(await orders.give({ unit: 4, memberId: LOU }, from(LOU))).toMatchObject({ ok: false, reason: expect.stringContaining("à jour") as string });
    expect(await orders.give({ unit: 2, channelId: "deaf" }, from(LOU, { admin: true }))).toMatchObject({ ok: false, reason: expect.stringContaining("écouté") as string });
    expect(await orders.give({ unit: 2, channelId: "gone" }, from(LOU, { admin: true }))).toMatchObject({ ok: false, reason: expect.stringContaining("n'existe plus") as string });
    budget = 0;
    expect(await orders.give(his, from(MAX))).toMatchObject({ ok: false, reason: expect.stringContaining("plafond") as string });
    expect(await tasks()).toEqual([]);
  });

  it("4 speaks, ARCHIVE-9 speaks in DM and for a unit without its account", async () => {
    await saveSummary(conn.db, { memberId: LOU, summary: "Lou.", tagline: null, factCount: 1, model: "m", withFields: true });
    await conn.client`update profile_summaries set generated_at = now() - interval '1 day'`;
    await orders.start();
    await orders.give({ unit: 4, memberId: LOU }, from(LOU));
    await until(() => said.length === 2);
    expect(said.map((s) => s.unit)).toEqual([4, 4]);
    expect(said[0]?.content).not.toMatch(/\d/);
    expect(work.refreshSummaries).toHaveBeenCalledWith(expect.anything(), [LOU], expect.anything(), expect.objectContaining({ runId: (await tasks())[0]?.id }));
    // In DM, ARCHIVE-9's answer stands for the start; the end comes from it too, and the journal keeps it private.
    expect(await orders.give(own, from(LOU, { dm: true }), { by: 9 })).toMatchObject({ state: "starts", announces: false });
    await until(() => said.length === 3);
    expect(said[2]).toMatchObject({ unit: 9, channelId: "dm", content: expect.stringMatching(/^De la part d'ARCHIVE-3, Le Concierge : .*Dossier de Lou rangé/) as string });
    expect((await tasks())[1]).toMatchObject({ private: true });
    connected = [];
    expect(await orders.give(his, from(MAX), { by: 9 })).toMatchObject({ announces: false });
    await until(() => said.length === 4);
    expect(said[3]).toMatchObject({ unit: 9, channelId: "c1", replyTo: `m-${MAX}` });
  });

  it("takes up after a restart what was running, without announcing it twice", async () => {
    const cut = await addUnitTask(conn.db, { unit: 3, kind: "tidy_dossier", target: { memberId: LOU }, origin: "order", askedBy: LOU, channelId: "c1", messageId: "m1", dueAt: new Date() });
    await conn.client`update unit_tasks set status = 'running', started_at = now() where id = ${cut.id}`;
    // Nothing runs before the start.
    orders.kick();
    await orders.start();
    await over();
    await until(() => said.length === 1);
    expect(said[0]?.content).toContain("Dossier de Lou rangé");
    // Cut after the work, before its end was written: it isn't done again, nor blamed on the evening round.
    // The first one is gone by then: still running, it could take the task before it is marked as started.
    orders.stop();
    said.length = 0;
    work.tidyDossier.mockClear();
    const late = await addUnitTask(conn.db, { unit: 3, kind: "tidy_dossier", target: { memberId: MAX }, origin: "order", askedBy: MAX, channelId: "c1", messageId: "m2", dueAt: new Date() });
    await conn.client`update unit_tasks set status = 'running', started_at = now() where id = ${late.id}`;
    await recordFactOperation(conn.db, { memberId: MAX, factId: null, op: "move", status: "done", reason: "tiroir", details: {}, run: "nightly" });
    await markTidied(conn.db, MAX);
    await make().start();
    await until(() => said.length === 1);
    expect(work.tidyDossier).not.toHaveBeenCalled();
    expect(said[0]?.content).toMatch(/Dossier de Max rangé : 1 fragment déplacé/);
  });

  it("a stop in the middle leaves the task to the next start", async () => {
    work.tidyDossier.mockImplementationOnce(() => {
      orders.stop();
      return Promise.reject(new Error("CONNECTION_ENDED"));
    });
    await orders.start();
    await orders.give(own, from(LOU));
    await until(() => work.tidyDossier.mock.calls.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect((await openUnitTasks(conn.db)).map((t) => t.status)).toEqual(["running"]);
  });

  it("tells a crash and a model that never answered as they are", async () => {
    await orders.start();
    work.tidyDossier.mockRejectedValueOnce(new Error("boom"));
    await orders.give(own, from(LOU));
    await over(1);
    await until(() => said.length === 2);
    expect(said[1]?.content).toContain("planté");
    work.tidyDossier.mockImplementationOnce(async (_d: unknown, _id: string, _r: string, runId: string) => {
      await usage(runId, "error");
      return { read: false };
    });
    await orders.give(his, from(MAX));
    await over(2);
    await until(() => said.length === 4);
    expect(said[3]?.content).toContain("n'a pas bougé");
    expect((await tasks()).map((t) => t.status)).toEqual(["failed", "failed"]);
  });

  it("gives the same answer when another model takes over the reply that gave the order", async () => {
    await orders.start();
    const answered = Promise.withResolvers<boolean>();
    const message = from(LOU);
    const [first, again] = [await orders.give(own, message, { by: 9, answered: answered.promise }), await orders.give(own, message, { by: 9, answered: answered.promise })];
    expect(first.ok).toBe(true);
    expect(again).toEqual(first);
    answered.resolve(true);
    await over(1);
    expect(await tasks()).toHaveLength(1);
  });

  it("starts again after a pause nobody saw end", async () => {
    settings.paused = true;
    await orders.start();
    await addUnitTask(conn.db, { unit: 3, kind: "tidy_dossier", target: { memberId: LOU }, origin: "order", askedBy: LOU, channelId: "c1", messageId: "m1", dueAt: new Date() });
    orders.kick();
    await new Promise((resolve) => setTimeout(resolve, 30));
    settings.paused = false;
    await over(1);
  });

  it("holds everything during the pause, and speaks nowhere when the channel is gone", async () => {
    settings.paused = true;
    await orders.start();
    const task = await addUnitTask(conn.db, { unit: 3, kind: "tidy_dossier", target: { memberId: LOU }, origin: "order", askedBy: LOU, channelId: "gone", messageId: "m1", dueAt: new Date() });
    orders.kick();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect((await tasks())[0]?.status).toBe("waiting");
    settings.paused = false;
    orders.kick();
    await over();
    expect((await tasks())[0]).toMatchObject({ id: task.id, status: "done" });
    expect(said).toEqual([]);
  });

  it("keeps quiet about someone who asked to be forgotten meanwhile", async () => {
    work.tidyDossier.mockImplementationOnce(async () => {
      await forgetMember(conn.db, LOU);
      return { read: true };
    });
    await orders.start();
    await orders.give(own, from(LOU), { by: 3 });
    await until(async () => (await tasks()).length === 0);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(said).toEqual([]);
  });

  it("runs the plan at its time, in AGENTS, and never plans the same thing twice", async () => {
    await orders.start();
    const soon = new Date(Date.now() + 200);
    const search = { unit: 5, kind: "web_search", target: { about: "la météo" }, origin: "meeting", dueAt: soon } as const;
    const task = await orders.plan(search);
    expect(await orders.plan(search)).toBeNull();
    expect((await tasks()).map((t) => t.status)).toEqual(["waiting"]);
    await over();
    expect(compose).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: task?.id }), "a1");
    expect(said).toEqual([expect.objectContaining({ unit: 5, channelId: "a1", content: "Dehors il pleut." })]);
    expect((await tasks())[0]).toMatchObject({ status: "done", result: "Dehors il pleut." });
    // A planned tidy is told in one line, in AGENTS too.
    await orders.plan({ unit: 3, kind: "tidy_dossier", target: { memberId: LOU }, origin: "meeting", dueAt: new Date() });
    await until(() => said.length === 2);
    expect(said[1]).toMatchObject({ unit: 3, channelId: "a1", replyTo: undefined });
  });

  it("posts nothing for words whose day has passed, that found nothing, or without the account", async () => {
    await orders.start();
    await orders.plan({ unit: 5, kind: "talk", target: { about: "hier" }, origin: "meeting", dueAt: new Date(Date.now() - 48 * 3_600_000) });
    await over(1);
    compose.mockResolvedValueOnce({ ok: false, text: "Rien trouvé sur le web." });
    await orders.plan({ unit: 5, kind: "web_search", target: { about: "rien" }, origin: "meeting", dueAt: new Date() });
    await over(2);
    await orders.plan({ unit: 7, kind: "talk", target: { about: "le vocal" }, origin: "meeting", dueAt: new Date() });
    await over(3);
    expect((await tasks()).map((t) => [t.status, t.result])).toEqual([
      ["cancelled", "Le jour prévu est passé."],
      ["failed", "Rien trouvé sur le web."],
      ["failed", "Le compte d'ARCHIVE-7 n'est pas connecté."],
    ]);
    expect(said).toEqual([]);
  });

  it("names neither a private order nor a private channel elsewhere", async () => {
    const task = { kind: "tidy_dossier", target: { memberId: LOU }, private: true, channelId: "dm" } as Pick<UnitTask, "kind" | "target" | "private" | "channelId">;
    expect(await orders.words(task, "c1")).toBe("une demande passée en message privé");
    const read = { kind: "read_channel", target: { channelId: "secret" }, private: false, channelId: null } as typeof task;
    expect(await orders.words(read, "c1")).toBe("la lecture d'un salon privé");
    expect(await orders.words(read, "secret")).toBe("la lecture de #secret");
    expect(await orders.words({ ...read, target: { channelId: "c1" } }, null)).toBe("la lecture de #labo");
    const tidy = { ...task, private: false, channelId: "secret" };
    expect(await orders.words(tidy, "c1")).toBe("une demande passée dans un salon privé");
    expect(await orders.words(tidy, "secret")).toContain("Lou");
    expect((await factCounts(conn.db, [LOU])).get(LOU)?.facts).toBe(3);
  });
});
