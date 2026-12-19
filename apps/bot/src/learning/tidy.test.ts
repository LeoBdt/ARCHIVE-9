import { AiRuntime, parseRoute, type Routes } from "@archive-9/ai";
import { applyAnalysis, cardRows, createDb, dossierFacts, factOperationLog, insertMessages, journalRows, upsertMember } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { MockLanguageModelV4 } from "ai/test";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LearningDeps } from "./analyse.ts";
import { tidyDossier } from "./tidy.ts";

const url = process.env.TEST_DATABASE_URL;
const usage = { inputTokens: { total: 1000, noCache: 1000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 100, text: 100, reasoning: 0 } };
const reply = (json: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(json) }], finishReason: { unified: "stop" as const, raw: undefined }, usage, warnings: [] });
const nothing = { moves: [], rewrites: [], merges: [], deletes: [], drawers: [], lines: [], dropLines: [] };
// Letters drawn from the fragment's number, so no two fragments look alike.
const words = (i: number) => {
  let seed = i * 7919 + 13;
  return Array.from({ length: 330 }, (_, k) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return k % 6 === 5 ? " " : String.fromCharCode(97 + (seed % 26));
  }).join("");
};

describe.skipIf(!url)("tidyDossier", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: (options) => {
      const prompt = JSON.stringify(options.prompt);
      prompts.push(prompt);
      const part = prompt.slice(prompt.indexOf("## Fragments de ce passage"));
      // The first part is too much at once; its halves go through. The other part rewrites the 60th.
      if (prompts.length === 1) return Promise.resolve({ ...reply(nothing), content: [], finishReason: { unified: "length" as const, raw: undefined } });
      const at = part.indexOf(words(59));
      const ref = at < 0 ? undefined : /#([0-9A-Z]{6}) · [^#]*$/.exec(part.slice(0, at))?.[1];
      if (ref) return Promise.resolve(reply({ ...nothing, rewrites: [{ ref: `#${ref}`, content: "Mieux dit.", why: "plus court" }] }));
      return Promise.resolve(reply(nothing));
    },
  });
  const chain = parseRoute("openrouter:mock");
  const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    await upsertMember(conn.db, { id: "1", username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    await insertMessages(conn.db, [{ id: "s1", guildId: "g", channelId: "c1", authorId: "1", content: "source", replyToId: null, mentionedIds: [], createdAt: new Date() }]);
    // 60 fragments of about 130 tokens each: two parts.
    const facts = Array.from({ length: 60 }, (_, i) => ({ memberId: "1", category: i < 30 ? "games" : "tastes", nature: "fact" as const, confidence: 0.8, content: words(i), sourceMessageIds: ["s1"], reportedBy: null, replacesRef: null }));
    await applyAnalysis(conn.db, { facts, retractions: [], relationships: [], analysedIds: ["s1"], at: new Date() });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("goes in parts, cuts an empty one in two, and logs one affair", async () => {
    const deps = { db: conn.db, ai: new AiRuntime(routes, () => ({ model, providerOptions: {} })), log: pino({ level: "silent" }), selfId: "9", tidyDryRun: () => false, timezone: "Europe/Paris", channelName: () => null, server: { id: "x" } } as LearningDeps;
    const [first] = await dossierFacts(conn.db, "1");
    const report = await tidyDossier(deps, "1", "nightly");
    expect(report.done).toBe(1);
    expect((await dossierFacts(conn.db, "1")).find((f) => f.content === "Mieux dit.")).toBeDefined();
    // Every part starts with the whole dossier, the same text for the cache.
    expect(prompts[0]).toContain("Tout le dossier, en bref");
    expect(prompts.every((p) => p.includes(`#${first?.ref ?? ""} · games`))).toBe(true);
    const { usage: calls } = await journalRows(conn.db, new Date(Date.now() - 60_000), new Date(Date.now() + 60_000));
    const tidy = calls.filter((u) => u.detail?.startsWith("rangement"));
    expect(new Set(tidy.map((u) => u.runId)).size).toBe(1);
    expect(tidy.map((u) => u.detail)).toEqual([
      "rangement Tom, morceau 1/2 · sortie inutilisable, coupé en deux",
      "rangement Tom, morceau 1/2, moitié 1/2",
      "rangement Tom, morceau 1/2, moitié 2/2",
      "rangement Tom, morceau 2/2",
    ]);
  });
});

describe.skipIf(!url)("tidyDossier and the card", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const prompts: string[] = [];
  // Proposes a line « Sport » from the first fragment of the dossier, every time.
  const model = new MockLanguageModelV4({
    doGenerate: (options) => {
      const prompt = JSON.stringify(options.prompt);
      prompts.push(prompt);
      const ref = /#([0-9A-Z]{6}) · habits/.exec(prompt)?.[1] ?? "NOPE00";
      return Promise.resolve(reply({ ...nothing, lines: [{ label: "sport", value: "Foot en club", refs: [`#${ref}`], why: "ce qu'il fait chaque semaine" }] }));
    },
  });
  const chain = parseRoute("openrouter:mock");
  const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };
  const deps = (dry: boolean) => ({ db: conn.db, ai: new AiRuntime(routes, () => ({ model, providerOptions: {} })), log: pino({ level: "silent" }), selfId: "9", tidyDryRun: () => dry, timezone: "Europe/Paris", channelName: () => null, server: { id: "x" } }) as LearningDeps;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    for (const [id, name] of [["2", "Malik"], ["3", "Lou"]]) {
      await upsertMember(conn.db, { id: id ?? "", username: name ?? "", displayName: name ?? "", isBot: false, isKnownAiBot: false });
      const facts = ["Joue au foot en club le dimanche matin.", "Joue à Rocket League."].map((content, i) => ({ memberId: id ?? "", category: i === 0 ? "habits" : "games", nature: "fact" as const, confidence: 0.8, content, sourceMessageIds: [], reportedBy: null, replacesRef: null }));
      await applyAnalysis(conn.db, { facts, retractions: [], relationships: [], analysedIds: [], at: new Date() });
    }
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("adds a line from one fragment, logged in the Journal, and not twice", async () => {
    expect((await tidyDossier(deps(false), "2", "nightly")).done).toBe(1);
    const card = (await cardRows(conn.db, ["2"])).get("2") ?? [];
    expect(card.find((r) => r.key === "sport")).toMatchObject({ label: "Sport", extra: { reason: "ce qu'il fait chaque semaine" }, value: { value: "Foot en club" } });
    expect(prompts.at(-1)).toContain("Les six champs :");
    // A second pass sees the line on the card: nothing new.
    expect((await tidyDossier(deps(false), "2", "nightly")).done).toBe(0);
    expect(prompts.at(-1)).toContain("- Sport : Foot en club");
    const ops = (await factOperationLog(conn.db)).filter((o) => o.memberId === "2");
    expect(ops.map((o) => [o.op, o.status, o.run])).toEqual([["field_add", "done", "nightly"]]);
  });

  it("waits for an admin in dry run, with the server's name for it", async () => {
    expect((await tidyDossier(deps(true), "3", "nightly")).planned).toBe(1);
    expect(prompts.at(-1)).toContain("Sport (1)");
    expect((await cardRows(conn.db, ["3"])).get("3")?.some((r) => r.key === "sport")).toBe(false);
    expect((await factOperationLog(conn.db, { status: "planned" })).map((o) => o.op)).toEqual(["field_add"]);
  });
});
