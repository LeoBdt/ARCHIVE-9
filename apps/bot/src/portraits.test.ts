import { AiRuntime, parseRoute, type Routes } from "@archive-9/ai";
import { askPortrait, createDb, forgetMember, portraitOf, recordAiUsage, schema } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { toLook } from "@archive-9/game-protocol/look";
import { PORTRAIT_WAIT_MS } from "@archive-9/game-protocol/portrait";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockModel, mockResolver, mockResult, text } from "../../../packages/ai/src/test-utils.ts";
import { startPortraits, type PortraitDeps } from "./portraits.ts";

const url = process.env.TEST_DATABASE_URL;
const ID = "100000000000000001";
const CODE = toLook({ skin: "#e0ac85", top: { color: "#b3202f", style: "tunic" } });
const LIMITS = { waitMs: PORTRAIT_WAIT_MS, perDay: 3 };

describe.skipIf(!url)("a profile picture shown to the model", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  let stop: (() => void) | undefined;
  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 4 });
    await conn.db.insert(schema.members).values({ id: ID, username: "leo-the-member", avatar: "a_3f1c" });
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });
  beforeEach(async () => {
    stop?.();
    await conn.db.delete(schema.gamePortraits);
    await conn.db.delete(schema.aiUsage);
  });

  /** The bot, with a model that says this, and one from elsewhere behind it. */
  const bot = (says: unknown, more: Partial<PortraitDeps> = {}) => {
    const answer = says instanceof Error ? says : mockResult(text(typeof says === "string" ? says : JSON.stringify(says)), { providerMetadata: { openrouter: { usage: { cost: 0.0004 } } } });
    const [deepseek, other] = [mockModel(answer), mockModel(mockResult(text("{}")))];
    const routes = { vision: parseRoute("openrouter:deepseek/eyes,openrouter:google/eyes") } as Routes;
    const load = vi.fn<NonNullable<PortraitDeps["load"]>>(() => Promise.resolve({ frames: [{ data: new Uint8Array([1, 2, 3]), mediaType: "image/png" }], gif: false }));
    stop = startPortraits({ db: conn.db, client: conn.client, ai: new AiRuntime(routes, mockResolver({ "openrouter:deepseek/eyes": deepseek, "openrouter:google/eyes": other })), log: pino({ level: "silent" }), budget: () => 0.1, load, ...more });
    return { deepseek, other, load };
  };
  const ask = () => askPortrait(conn.db, { memberId: ID, avatar: "a_3f1c", code: CODE }, LIMITS);
  const answered = async () => {
    let row: Awaited<ReturnType<typeof portraitOf>> = null;
    await vi.waitFor(
      async () => {
        row = await portraitOf(conn.db, ID, "a_3f1c", LIMITS.waitMs);
        expect(["waiting", "asking"]).not.toContain(row?.status);
      },
      { timeout: 5_000, interval: 50 },
    );
    return row as unknown as typeof schema.gamePortraits.$inferSelect;
  };

  it("answers in free pieces, and keeps nobody's name in what the call leaves", async () => {
    const { deepseek, other, load } = bot({ verdict: "redo", subject: "person", says: "Une casquette verte.", skin: { head: "cap", back: "dragon", glasses: "laser", accent: "#1f6a45" } });
    await ask();
    expect(await answered()).toMatchObject({ status: "redo", subject: "person", says: "Une casquette verte.", look: { ...CODE, head: "cap", accent: "#1f6a45" } });
    expect(load).toHaveBeenCalledWith(`https://cdn.discordapp.com/avatars/${ID}/a_3f1c.png?size=512`);
    expect(other.doGenerateCalls).toHaveLength(0);
    // The picture, the character and the instructions: neither the name nor the ID.
    const sent = JSON.stringify(deepseek.doGenerateCalls[0]?.prompt);
    expect(sent).toContain("image/png");
    expect(sent).not.toMatch(new RegExp(`${ID}|leo-the-member|a_3f1c`));
    const usage = await conn.db.select().from(schema.aiUsage);
    expect(usage).toMatchObject([{ task: "vision", status: "ok", detail: "image image" }]);
    expect(await conn.db.select().from(schema.aiExchanges)).toEqual([]);
    // The same picture again: nothing leaves.
    await ask();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(deepseek.doGenerateCalls).toHaveLength(1);
  });

  it.each([
    ["fails", new Error("503")],
    ["answers something else", "C'est une photo de Léo, 19 ans."],
    ["says to redo it, and not how", { verdict: "redo", subject: "person", says: "Une photo." }],
  ])("says so when the model %s, and asks nobody else", async (_, says) => {
    const { other } = bot(says);
    await ask();
    expect(await answered()).toMatchObject({ status: "down", look: null, says: null });
    expect(other.doGenerateCalls).toHaveLength(0);
    // What it wrote of the picture isn't in the journal either.
    expect(JSON.stringify(await conn.db.select().from(schema.aiUsage))).not.toContain("19 ans");
  });

  it("says so when the picture can't be loaded", async () => {
    const { deepseek } = bot({}, { load: () => Promise.reject(new Error("404")) });
    await ask();
    expect(await answered()).toMatchObject({ status: "unsent" });
    expect(deepseek.doGenerateCalls).toHaveLength(0);
  });

  it.each([
    ["everything it looks at has spent the day's budget", async () => { await recordAiUsage(conn.db, [{ task: "vision", provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0.2, durationMs: 1, status: "ok", error: null, runId: crypto.randomUUID() }]); }],
    ["the pictures of players have spent their half", async () => { await conn.db.insert(schema.gamePortraits).values({ memberId: ID, avatar: "old", code: CODE, status: "ok", costUsd: 0.05 }); }],
  ])("sends nothing once %s", async (_, spend) => {
    await spend();
    const { deepseek, load } = bot({ verdict: "ok", subject: "person", says: "Lui." });
    await ask();
    expect(await answered()).toMatchObject({ status: "cap" });
    expect(load).not.toHaveBeenCalled();
    expect(deepseek.doGenerateCalls).toHaveLength(0);
  });

  it("sends nothing of someone erased while their picture loaded", async () => {
    const { deepseek } = bot({}, {
      load: async () => {
        await forgetMember(conn.db, ID);
        return { frames: [{ data: new Uint8Array([1]), mediaType: "image/png" }], gif: false };
      },
    });
    await ask();
    await vi.waitFor(async () => { expect(await conn.db.select().from(schema.gamePortraits)).toEqual([]); }, 5_000);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(deepseek.doGenerateCalls).toHaveLength(0);
    expect(await conn.db.select().from(schema.aiUsage)).toEqual([]);
  });
});
