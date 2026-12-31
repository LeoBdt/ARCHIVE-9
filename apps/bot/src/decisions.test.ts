import { PRIVATE_DM_MARK } from "@archive-9/core";
import { createDb, schema, setDmPrivate, upsertMember } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import type { Message } from "discord.js";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { reply, seeImage, readFileText } = vi.hoisted(() => ({ reply: vi.fn(), seeImage: vi.fn(), readFileText: vi.fn() }));
vi.mock("@archive-9/ai", async (original) => ({ ...(await original<object>()), reply, seeImage, readFileText }));

const { describeRun, Pipeline, toolSummary } = await import("./pipeline.ts");

describe("describeRun", () => {
  it("tells what it had in mind, what it did and what it sent", () => {
    const details = describeRun(
      {
        reasoningText: "Elle demande une correction. ",
        steps: [
          { toolCalls: [{ toolName: "myFacts", input: {} }], toolResults: [{ toolName: "myFacts", output: { ok: true } }] },
          { toolCalls: [{ toolName: "sendReply", input: { content: "C'est fait." } }] },
        ],
      },
      {
        participants: [{ id: "1", name: "Léa", isBot: false, summary: null, affinity: 38, trust: 80, feeling: "curieuse", introduced: true, preferences: ["Vouvoie-moi."] }],
        authorId: "1",
        skills: ["Donut"],
        resolutions: ["je pique moins"],
        mentionNote: null,
        fallback: null,
        freeOnly: false,
      },
    );
    expect(details).toMatchObject({
      context: ["Léa : affinité 38, confiance 80, « curieuse »", "Ses préférences : Vouvoie-moi.", "Skills appliquées : Donut", "Mes résolutions : je pique moins"],
      reasoning: "Elle demande une correction.",
      steps: [
        { tool: "myFacts", summary: '{"ok":true}' },
        { tool: "sendReply", summary: "message envoyé" },
      ],
      sent: "C'est fait.",
    });
  });

  it("shows what Discord got and why it kept quiet", () => {
    const ctx = { participants: [], authorId: "1", skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly: false };
    const sent = describeRun({ steps: [{ toolCalls: [{ toolName: "sendReply", input: { content: "Bonne idée — tu verras." } }] }] }, ctx);
    expect(sent.sent).toBe("Bonne idée, tu verras.");
    const silent = describeRun(
      { steps: [{ toolCalls: [{ toolName: "staySilent", input: { reason: "rien à ajouter" } }], toolResults: [{ toolName: "staySilent", output: { silent: true } }] }] },
      ctx,
    );
    expect(silent.steps).toEqual([{ tool: "staySilent", summary: "rien à ajouter", input: { reason: "rien à ajouter" }, output: { silent: true } }]);
  });

  it("keeps a tool's whole result beside a short glance", () => {
    const ctx = { participants: [], authorId: "1", skills: [], resolutions: [], mentionNote: null, fallback: null, freeOnly: false };
    const page = { url: "https://exemple.fr", text: "x".repeat(5000) };
    const run = describeRun({ steps: [{ toolCalls: [{ toolName: "readPage", input: { url: page.url } }], toolResults: [{ toolName: "readPage", output: page }] }], reasoningText: "r".repeat(6000) }, ctx);
    expect(run.steps[0]).toEqual({ tool: "readPage", summary: "{ url, text }", input: { url: page.url }, output: page });
    expect(run.reasoning).toHaveLength(6000);
  });
});

describe("toolSummary", () => {
  it("names the file made and the channel found by a close name", () => {
    expect(toolSummary("makeFile", { ok: true, file: "commandes.csv", size: "1,2 Ko", where: "#commandes" })).toBe("fichier commandes.csv (1,2 Ko) pour #commandes");
    expect(toolSummary("readChannel", { ok: true, channel: "🦆・coin-coin", asked: "coin coin", foundByName: true, search: "Max" })).toBe("« coin coin » → #🦆・coin-coin, cherché : « Max »");
    expect(toolSummary("readChannel", { ok: true, channel: "général" })).toBe("#général");
    expect(toolSummary("readChannel", { ok: false, refused: "je n'archive pas #x" })).toBeNull();
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Pipeline in a DM", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const LOU = "100000000000000001";
  const settings = { value: { paused: false, debounceMs: 1, botLoopMax: 3, channelDirectory: [] }, budgets: () => ({ reply: 1 }), isListened: () => true };
  let sent = 0;

  function dm(content: string, attachments: object[] = []): Message {
    const users = { has: () => false, some: () => false, filter: () => [], keys: () => [] };
    const channel = { id: "dm", isDMBased: () => true, isThread: () => false, isSendable: () => true, sendTyping: () => Promise.resolve(), messages: { fetch: () => Promise.resolve(new Map()) } };
    return {
      id: `m${String(++sent)}`, content, createdAt: new Date(), author: { id: LOU, username: "lou", globalName: null, bot: false }, member: null,
      channel, channelId: "dm", guildId: null, attachments: new Map(attachments.map((a, i) => [String(i), a])), embeds: [], reference: null, mentions: { users, repliedUser: null }, client: { channels: { cache: new Map() } },
      reply: () => Promise.resolve({ id: "r1" }),
    } as unknown as Message;
  }
  /** What the journal keeps of this message. */
  async function decided(content: string, attachments: object[] = []) {
    const message = dm(content, attachments);
    const pipeline = new Pipeline({
      db: conn.db, ai: {}, settings, log: pino({ level: "silent" }), selfId: "909", knownAiBotIds: new Set(), aliases: ["archive-9"], softAliases: [], timezone: "Europe/Paris",
      server: { id: "g" }, agentsCategoryId: "500", version: "test", startedAt: new Date(), siteUrl: null, vision: { db: conn.db, ai: {}, log: pino({ level: "silent" }), budget: () => 1 },
    } as unknown as ConstructorParameters<typeof Pipeline>[0]);
    await pipeline.handle(message);
    // Written on the side.
    return vi.waitFor(async () => {
      const row = (await conn.db.select().from(schema.decisions)).find((d) => d.messageId === message.id);
      if (!row) throw new Error("not recorded yet");
      return row;
    });
  }
  const failing = (speaks: boolean) =>
    reply.mockImplementationOnce(async (_ai: unknown, _input: unknown, build: (ref: object, fallback: boolean) => Record<string, { execute: (input: unknown, o: unknown) => Promise<unknown> }>) => {
      if (speaks) await build({ id: "m", provider: "openrouter", model: "m" }, false).sendReply?.execute({ content: "Attends." }, {});
      return { ok: false, usage: [], skipped: [] };
    });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 3 });
    await upsertMember(conn.db, { id: LOU, username: "lou", displayName: "Lou", isBot: false, isKnownAiBot: false });
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("marks every decision of a private DM, whatever goes wrong", async () => {
    await setDmPrivate(conn.db, LOU, true);
    failing(false);
    expect(await decided("mon secret")).toMatchObject({ outcome: "offline", content: "mon secret", details: { private: true, context: expect.any(Array) as unknown } });
    failing(true);
    expect(await decided("encore un")).toMatchObject({ outcome: "replied", details: { private: true } });
    settings.value.paused = true;
    expect(await decided("en pause")).toMatchObject({ outcome: "ignored", details: { private: true } });
    settings.value.paused = false;
  });

  it("keeps the mark when they open their DMs again before the answer", async () => {
    await setDmPrivate(conn.db, LOU, true);
    reply.mockImplementationOnce(async () => {
      await setDmPrivate(conn.db, LOU, false);
      return { ok: false, usage: [], skipped: [] };
    });
    expect((await decided("dit en privé")).details).toMatchObject({ private: true });
  });

  it("keeps the images and files of a private DM with its answer", async () => {
    await setDmPrivate(conn.db, LOU, true);
    const seen = { description: "Un chat.", ref: null, usage: [{ task: "vision", provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 1, status: "ok", error: null }] };
    seeImage.mockResolvedValueOnce(seen);
    readFileText.mockResolvedValueOnce(seen);
    vi.stubGlobal("fetch", vi.fn((link: string) => Promise.resolve(new Response("du texte", { headers: { "content-type": link.endsWith(".png") ? "image/png" : "text/plain" } }))));
    failing(false);
    const decision = await decided("regarde", [{ id: "a1", url: "https://cdn.example/chat.png", name: "chat.png", contentType: "image/png", size: 8 }, { id: "a2", url: "https://cdn.example/notes.txt", name: "notes.txt", contentType: "text/plain", size: 8 }]);
    vi.unstubAllGlobals();
    const calls = (await conn.db.select().from(schema.aiUsage)).filter((u) => u.task === "vision");
    expect(calls.map((u) => [u.runId, u.detail]).sort()).toEqual([[decision.runId, `fichier text · ${PRIVATE_DM_MARK}`], [decision.runId, `image image · ${PRIVATE_DM_MARK}`]]);
    expect(await conn.db.select().from(schema.messageImages)).toEqual([]);
  });

  it("leaves an open DM unmarked", async () => {
    await setDmPrivate(conn.db, LOU, false);
    failing(false);
    expect((await decided("rien de secret")).details).not.toHaveProperty("private");
  });
});

describe.skipIf(!url)("Pipeline and its units", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const events: string[] = [];
  const give = vi.fn();
  const desk = {
    isUnit: (id: string) => id === "505",
    humanSpoke: () => undefined,
    heard: () => undefined,
    followUp: () => Promise.resolve(false),
    alsoCalled: vi.fn(() => Promise.resolve([] as { unit: number }[])),
    called: () => null,
    callable: () => Promise.resolve([5]),
    team: () => [],
    speaksHere: () => false,
    wordsIn: (word: { given: { unit: number }[] }) => (word.given),
    giveWord: vi.fn((_m: unknown, words: { unit: number }[], said: { id: string } | null) => (events.push(`word to ${words.map((w) => String(w.unit)).join(", ")} under ${said?.id ?? "nothing"}`), Promise.resolve())),
  };
  const make = () =>
    new Pipeline({
      db: conn.db,
      ai: {},
      settings: { value: { paused: false, debounceMs: 1, botLoopMax: 3, showWebSources: true, channelDirectory: [] }, budgets: () => ({ reply: 1 }), isListened: () => true },
      log: pino({ level: "silent" }),
      selfId: "909",
      knownAiBotIds: new Set(),
      aliases: ["archive-9"],
      softAliases: [],
      timezone: "Europe/Paris",
      server: { id: "g" },
      agentsCategoryId: "500",
      version: "test",
      startedAt: new Date(),
      siteUrl: null,
      vision: {},
      units: { desk, accounts: {}, orders: { give }, meetings: {} },
    } as unknown as ConstructorParameters<typeof Pipeline>[0]);
  function message(o: { from?: string; agents?: boolean } = {}): Message {
    const channel = { id: "c1", name: "labo", parentId: (o.agents ?? true) ? "500" : null, isDMBased: () => false, isThread: () => false, isSendable: () => true, sendTyping: () => Promise.resolve() };
    const users = Object.assign(new Map([["909", { id: "909" }]]), { some: (f: (u: { id: string }) => boolean) => f({ id: "909" }), filter: () => [] });
    return {
      id: "m1", content: "<@909> range mon dossier", createdAt: new Date(), author: { id: o.from ?? "100000000000000001", username: "lou", globalName: null, bot: false }, member: { displayName: "Lou" },
      channel, channelId: "c1", guildId: "g", attachments: new Map(), embeds: [], reference: null, mentions: { users, repliedUser: null }, client: { channels: { cache: new Map() } },
      reply: (m: { content: string }) => (events.push(`says ${m.content}`), Promise.resolve({ id: "r1" })),
    } as unknown as Message;
  }
  type Tools = Record<string, { execute: (input: unknown, o: unknown) => Promise<unknown> }>;
  /** A model that calls these tools, then nothing more. */
  const model = (calls: [string, unknown][]) => {
    reply.mockImplementationOnce(async (_ai: unknown, _input: unknown, build: (ref: object, fallback: boolean) => Tools) => {
      const tools = build({ id: "m", provider: "openrouter", model: "m" }, false);
      for (const [name, input] of calls) await tools[name]?.execute(input, {});
      return { ok: true, usage: [], ref: { id: "m", provider: "openrouter", model: "m" }, isFallback: false, result: { text: "", steps: [{ toolCalls: calls.map(([toolName, input]) => ({ toolName, input })) }] } };
    });
  };

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 3 });
  });
  afterAll(async () => {
    // The decisions are written on the side.
    await new Promise((resolve) => setTimeout(resolve, 50));
    await conn.close();
    await drop();
  });
  beforeEach(() => {
    events.length = 0;
    vi.clearAllMocks();
  });

  it("gives the word once its own answer is out, in AGENTS only", async () => {
    model([["callUnit", { unit: 5, what: "la météo ?" }], ["sendReply", { content: "Je lui passe la parole." }]]);
    await make().handle(message());
    expect(events).toEqual(["says Je lui passe la parole.", "word to 5 under r1"]);
    model([["callUnit", { unit: 5, what: "la météo ?" }], ["sendReply", { content: "Pas ici." }]]);
    await make().handle(message({ agents: false }));
    expect(desk.giveWord).toHaveBeenCalledOnce();
  });

  it("lets those mentioned with it speak too, and forgets whom a failed model called", async () => {
    desk.alsoCalled.mockResolvedValueOnce([{ unit: 3 }]);
    reply.mockImplementationOnce(async (_ai: unknown, _input: unknown, build: (ref: object, fallback: boolean) => Tools) => {
      const ref = { id: "m", provider: "openrouter", model: "m" };
      await build(ref, false).callUnit?.execute({ unit: 5, what: "la météo ?" }, {});
      await build(ref, true).sendReply?.execute({ content: "Il pleut." }, {});
      return { ok: true, usage: [], ref, isFallback: true, result: { text: "", steps: [] } };
    });
    await make().handle(message());
    expect(events).toEqual(["says Il pleut.", "word to 3 under r1"]);
  });

  it("tells an order when the answer that took it is out, and whether it said something", async () => {
    let answered: Promise<boolean> | undefined;
    give.mockImplementation((_o: unknown, _m: unknown, taker: { answered: Promise<boolean> }) => {
      answered = taker.answered.then((spoke) => (events.push(`answered ${String(spoke)}`), spoke));
      return Promise.resolve({ ok: true, state: "starts", behind: null, taskId: "t", facts: [], announces: true });
    });
    model([["askUnit", { unit: "concierge", member: "serveur" }], ["sendReply", { content: "Transmis." }]]);
    await make().handle(message());
    expect(await answered).toBe(true);
    expect(events).toEqual(["says Transmis.", "answered true"]);
    reply.mockImplementationOnce(async (_ai: unknown, _input: unknown, build: (ref: object, fallback: boolean) => Tools) => {
      await build({ id: "m", provider: "openrouter", model: "m" }, false).askUnit?.execute({ unit: "concierge", member: "serveur" }, {});
      throw new Error("boom");
    });
    await make().handle(message());
    expect(await answered).toBe(false);
  });

  it("never answers its units", async () => {
    await make().handle(message({ from: "505" }));
    expect(reply).not.toHaveBeenCalled();
  });
});
