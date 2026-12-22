import type { UnitId } from "@archive-9/core";
import type { Message } from "discord.js";
import { pino } from "pino";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => new Map<string, unknown>());
const db = vi.hoisted(() => ({
  budgetSpent: vi.fn(() => Promise.resolve(false)),
  healthReport: vi.fn(() => Promise.resolve({ byTask: [{ calls: 40, errors: 2, fallbacks: 3 }, { calls: 60, errors: 0, fallbacks: 0 }], errors: [{ model: "deepseek", error: "timeout", count: 2, recovered: true }], pendingMessages: 7 })),
  memberDirectory: vi.fn(() => Promise.resolve([])),
  readBotStateKey: vi.fn((_db: unknown, key: string) => Promise.resolve(state.get(key) ?? null)),
  writeBotState: vi.fn((_db: unknown, key: string, value: unknown) => Promise.resolve(void state.set(key, value))),
  liveliestChannel: vi.fn((_db: unknown, ids: string[]) => Promise.resolve(ids.at(-1) ?? null)),
  optedOutIds: vi.fn((_db: unknown, ids: string[]) => Promise.resolve(new Set(ids.filter((id) => id === "gone")))),
  recentMessages: vi.fn(() => Promise.resolve([])),
  recordAiUsage: vi.fn(() => Promise.resolve()),
  recordDecision: vi.fn(() => Promise.resolve()),
}));
const unitAnswer = vi.hoisted(() => vi.fn());
const unitSays = vi.hoisted(() => vi.fn());
const mindOf = vi.hoisted(() => vi.fn(() => Promise.resolve({ memory: ["Lou aime le foot."] })));
vi.mock("@archive-9/db", async (original) => ({ ...(await original<object>()), ...db }));
vi.mock("@archive-9/ai", async (original) => ({ ...(await original<object>()), unitAnswer, unitSays }));
vi.mock("./minds.ts", () => ({ mindOf }));

const { UnitDesk, unitTools } = await import("./desk.ts");

const AGENTS = "500";
const accounts = new Map<string, UnitId>([["101", 1], ["303", 3], ["404", 4], ["505", 5], ["606", 6]]);
const said: { unit: UnitId; content: string; channelId: string; replyTo?: string; files?: unknown[] }[] = [];
const reacted: [UnitId, string][] = [];
let paused = false;
let nextId = 0;

function make() {
  return new UnitDesk({
    db: null,
    ai: { cooling: () => [] },
    log: pino({ level: "silent" }),
    settings: { value: { get paused() { return paused; }, showWebSources: true, showFallbackTag: false, showModelAlways: false }, budgets: () => ({ reply: 1 }), isListened: (id: string) => id !== "deaf" },
    accounts: {
      directory: () => accounts,
      unitOf: (id: string) => accounts.get(id) ?? null,
      connected: () => [...accounts.values()],
      idOf: (unit: UnitId) => [...accounts].find(([, u]) => u === unit)?.[0] ?? null,
      has: (unit: UnitId) => [...accounts.values()].includes(unit),
      say: (unit: UnitId, m: { content: string; channelId: string }) => (said.push({ unit, ...m }), Promise.resolve(`s${String(++nextId)}`)),
      react: (unit: UnitId, _c: string, _m: string, emoji: string) => (reacted.push([unit, emoji]), Promise.resolve(true)),
      typing: () => () => undefined,
    },
    orders: null,
    discord: { user: { id: "909", username: "ARCHIVE-9", globalName: null }, channels: { cache: new Map([["a2", channel("a2", true)]]) }, guilds: { cache: new Map([["g", { channels: { cache: new Map([["a1", channel("a1", true)], ["a2", channel("a2", true)], ["deaf", channel("deaf", true)], ["x", channel("x", false)]]) } }]]) } },
    selfId: "909",
    guildId: "g",
    agentsCategoryId: AGENTS,
    siteOwnerId: null,
    timezone: "Europe/Paris",
    version: "test",
    introspector: null,
    source: null,
    web: {},
  } as unknown as ConstructorParameters<typeof UnitDesk>[0]);
}
const channel = (id: string, agents: boolean) => ({ id, name: id, parentId: agents ? AGENTS : null, isDMBased: () => false, isThread: () => false, isSendable: () => true, isTextBased: () => true });
function message(content: string, o: { from?: string; bot?: boolean; agents?: boolean; channelId?: string; guildId?: string | null } = {}): Message {
  const ids = [...content.matchAll(/<@(\d+)>/g)].map((m) => m[1] ?? "");
  const channelId = o.channelId ?? "a1";
  return { id: "msg", content, author: { id: o.from ?? "1", username: "lou", bot: o.bot ?? false }, member: { displayName: "Lou" }, channel: channel(channelId, o.agents ?? true), channelId, guildId: o.guildId === undefined ? "g" : o.guildId, reference: null, attachments: new Map(), mentions: { users: new Map(ids.map((id) => [id, { id }])), repliedUser: null } } as unknown as Message;
}
const directory = () => Promise.resolve({ loadedAt: 0, byId: new Map(), names: new Map(), find: () => [] });
const answers = (text: string, steps: unknown[] = []) => ({ ok: true, result: { text, steps }, ref: { id: "m", provider: "openrouter", model: "m" }, isFallback: false, usage: [] });

describe("UnitDesk", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    said.length = 0;
    reacted.length = 0;
    paused = false;
    nextId = 0;
    state.clear();
    unitSays.mockImplementation((_ai: unknown, input: { fallback: string }) => Promise.resolve({ text: input.fallback, usage: [], written: false }));
    unitAnswer.mockResolvedValue(answers("Trois à un."));
  });

  it("answers in its own name when spoken to, and the journal knows who did", async () => {
    const desk = make();
    const m = message("<@505> le score ?", { agents: false });
    expect(desk.called(m)).toBe(5);
    await desk.answer(m, 5, directory);
    expect(said).toMatchObject([{ unit: 5, content: "Trois à un.", replyTo: "msg" }]);
    expect(db.recordDecision).toHaveBeenCalledWith(null, expect.objectContaining({ outcome: "unit", details: expect.objectContaining({ unit: 5, sent: "Trois à un." }) as unknown }));
  });

  it("never answers a bot, an opted-out member, a deaf channel, a pause or a DM", async () => {
    const desk = make();
    await desk.answer(message("<@505> yo", { bot: true }), 5, directory);
    await desk.answer(message("<@505> yo", { from: "gone" }), 5, directory);
    await desk.answer(message("<@505> yo", { channelId: "deaf" }), 5, directory);
    paused = true;
    await desk.answer(message("<@505> yo"), 5, directory);
    expect(unitAnswer).not.toHaveBeenCalled();
    expect(said).toEqual([]);
    expect(desk.called(message("<@505> yo", { guildId: null }))).toBeNull();
  });

  it("4 talks like the others, with what it has in mind about the person", async () => {
    unitAnswer.mockResolvedValue(answers("Un visage à contre-jour."));
    await make().answer(message("<@404> ça va ?"), 4, directory);
    expect(said).toMatchObject([{ unit: 4, content: "Un visage à contre-jour." }]);
    expect(reacted).toEqual([]);
    expect(mindOf).toHaveBeenCalledWith(expect.anything(), 4, { id: "1", name: "Lou", channelId: "a1" });
    expect(unitAnswer.mock.calls[0]?.[1]).toMatchObject({ mind: { memory: ["Lou aime le foot."] }, calledBy: null });
  });

  it("says it has no model with a reaction", async () => {
    unitAnswer.mockResolvedValue({ ok: false, usage: [], skipped: [] });
    await make().answer(message("<@505> le score ?"), 5, directory);
    expect(said).toEqual([]);
    expect(reacted).toEqual([[5, "💤"]]);
  });

  it("1 closes the door once, in AGENTS, until a human writes", async () => {
    const desk = make();
    const bot = message("et toi ?", { bot: true });
    await desk.closeDoor(bot);
    await desk.closeDoor(bot);
    await desk.closeDoor(message("et toi ?", { bot: true, agents: false, channelId: "x" }));
    expect(said.map((s) => [s.unit, s.channelId])).toEqual([[1, "a1"]]);
    desk.humanSpoke("a1");
    await desk.closeDoor(bot);
    expect(said).toHaveLength(2);
  });

  it("3 tells the evening tidy in a listened AGENTS channel, and nothing when no dossier was tidied", async () => {
    const desk = make();
    await desk.tidied({ dossiers: 0, done: 0, planned: 0, costUsd: 0 });
    expect(said).toEqual([]);
    await desk.tidied({ dossiers: 6, done: 14, planned: 2, costUsd: 0 });
    expect(db.liveliestChannel).toHaveBeenCalledWith(null, ["a1", "a2"]);
    expect(said).toMatchObject([{ unit: 3, channelId: "a2", content: expect.stringMatching(/6 dossiers.*14 changements, 2 propositions qui attendent un admin/) as string }]);
    expect(unitSays.mock.calls[0]?.[1]).toMatchObject({ unit: 3, situation: expect.stringContaining("aucun ordre") as string, facts: expect.arrayContaining(["dossiers relus : 6"]) as string[] });
  });

  it("gives each unit the tools of its job, none that acts on the server", () => {
    const ctx = { addressed: true, timezone: "Europe/Paris", channel: channel("a1", true), target: message("yo"), send: {}, settings: { value: {} } } as unknown as Parameters<typeof unitTools>[1];
    const names = ([1, 2, 3, 4, 5, 6, 7, 8] as const).map((unit) => Object.keys(unitTools(unit, ctx, message("yo"))));
    expect(names).toEqual([
      ["myTeam", "whyDidI"],
      ["myTeam", "searchArchives", "readFragment", "takeOrder"],
      ["myTeam", "takeOrder"],
      ["searchArchives", "takeOrder"],
      ["searchWeb", "readPage"],
      ["myTeam", "searchArchives", "makeFile"],
      ["myTeam"],
      ["myTeam", "myHealth", "whyDidI"],
    ]);
    // Called by a colleague, it takes no order; in AGENTS it may give the word.
    expect(Object.keys(unitTools(3, { ...ctx, addressed: false, word: { to: [5], given: [] } }, message("yo")))).toEqual(["myTeam", "callColleague"]);
    expect(Object.keys(unitTools(3, { ...ctx, word: { to: [], given: [] } }, message("yo")))).not.toContain("callColleague");
  });

  /** Each unit's answers, one after the other: what it says, and whom it gives the word to. */
  function script(lines: Partial<Record<UnitId, { text: string; to?: UnitId; before?: () => Promise<void> }[]>>) {
    unitAnswer.mockImplementation(async (_ai: unknown, input: { unit: UnitId }, tools: Record<string, { execute?: (i: unknown, o: unknown) => unknown }>) => {
      const line = lines[input.unit]?.shift();
      if (!line) return { ok: false, usage: [], skipped: [] };
      await line.before?.();
      if (line.to) await tools.callColleague?.execute?.({ unit: line.to, what: `et toi, le ${String(line.to)} ?` }, {});
      return answers(line.text);
    });
  }
  const inputs = () => unitAnswer.mock.calls.map((c) => c[1] as { unit: UnitId; colleagues: UnitId[]; calledBy: { unit: UnitId; what: string } | null; targetId: string; transcript: string });

  it("units answer each other in AGENTS, as long as they give each other the word", async () => {
    script({ 3: [{ text: "Quel bazar.", to: 5 }, { text: "Bon, je range.", to: 1 }], 5: [{ text: "J'ai vu pire dehors.", to: 6 }], 6: [{ text: "Moi je tamponne.", to: 3 }] });
    await make().answer(message("<@303> ça va ?"), 3, directory);
    expect(said.map((s) => [s.unit, s.replyTo])).toEqual([[3, "msg"], [5, "s1"], [6, "s2"], [3, "s3"]]);
    expect(inputs().map((i) => i.colleagues)).toEqual([[1, 4, 5, 6], [1, 3, 4, 6], [1, 3, 4, 5], [1, 4, 5, 6], [3, 4, 5, 6]]);
    expect(inputs()[1]).toMatchObject({ calledBy: { unit: 3, what: "et toi, le 5 ?" }, targetId: "s1" });
    // The archives may be late: what was just said is in the thread all the same.
    expect(inputs()[1]?.transcript).toContain("Quel bazar.");
    expect(db.recordDecision).toHaveBeenCalledWith(null, expect.objectContaining({ messageId: "s3", authorId: "606", content: "Moi je tamponne.", reason: expect.stringContaining("ARCHIVE-6 lui donne la parole") as string }));
  });

  it("a talk that never ends stops once the human's message is out of sight", async () => {
    const lines = (to: UnitId) => Array.from({ length: 40 }, () => ({ text: "Et toi ?", to }));
    script({ 3: lines(5), 5: lines(3) });
    await make().answer(message("<@303> parle avec le 5"), 3, directory);
    expect(said).toHaveLength(20);
    expect(inputs().at(-1)?.colleagues).toEqual([]);
  });

  it("gives the word to nobody outside AGENTS", async () => {
    script({ 3: [{ text: "Ici je suis seul.", to: 5 }] });
    await make().answer(message("<@303> yo", { agents: false }), 3, directory);
    expect(inputs().map((i) => i.colleagues)).toEqual([[]]);
    expect(said.map((s) => s.unit)).toEqual([3]);
  });

  it("whoever was asked by a human or by ARCHIVE-9 answers, whatever is said meanwhile", async () => {
    const desk = make();
    let second: Promise<void> | undefined;
    script({
      3: [{ text: "Présent.", before: () => { second = desk.answer(message("<@606> et toi ?", { from: "2" }), 6, directory); return Promise.resolve(); } }],
      5: [{ text: "Présent aussi." }, { text: "Il fait beau." }],
      6: [{ text: "Moi ça va." }],
    });
    await Promise.all([desk.answer(message("<@303> <@505> vous êtes là ?"), 3, directory), desk.giveWord(message("la météo ?"), [{ unit: 5, what: "la météo" }], null, directory)]);
    await second;
    expect(said.map((s) => s.unit).sort()).toEqual([3, 5, 5, 6]);
  });

  it("answers every message, however many wait", async () => {
    const desk = make();
    await Promise.all(Array.from({ length: 9 }, () => desk.answer(message("<@505> yo"), 5, directory)));
    expect(said).toHaveLength(9);
  });

  it("whoever it just answered goes on without naming it, unless it isn't for it", async () => {
    const desk = make();
    expect(await desk.followUp(message("et demain ?"), directory)).toBe(false);
    await desk.answer(message("<@505> le score ?"), 5, directory);
    expect(await desk.followUp(message("et demain ?"), directory)).toBe(true);
    expect(unitAnswer.mock.lastCall?.[1]).toMatchObject({ unit: 5, followUp: true });
    expect(await desk.followUp(message("et demain ?", { from: "2" }), directory)).toBe(false);
    expect(await desk.followUp(message("et demain ?", { agents: false }), directory)).toBe(false);
    unitAnswer.mockResolvedValueOnce(answers("SILENCE."));
    expect(await desk.followUp(message("bon Tom tu viens ?"), directory)).toBe(false);
    expect(said).toHaveLength(2);
    // Someone else wrote in between.
    desk.heard(message("salut", { from: "2" }));
    expect(await desk.followUp(message("et demain ?"), directory)).toBe(false);
  });

  it("reads the files it is given, and answers too when mentioned along with ARCHIVE-9", async () => {
    const desk = make();
    const see = vi.fn(() => Promise.resolve(new Map([["f", "ligne 1"]])));
    db.recentMessages.mockResolvedValueOnce([{ id: "msg", authorId: "1", authorName: "Lou", authorIsBot: false, isSelf: false, content: "lis ça", replyToId: null, createdAt: new Date(), files: [{ id: "f", name: "a.txt", summary: "un texte", problem: null }] }] as never);
    await desk.answer(message("<@606> lis ça"), 6, directory, see);
    expect(inputs()[0]?.transcript).toContain("ligne 1");
    expect((await desk.alsoCalled(message("<@909> <@303> <@505> ça va ?", { agents: false }))).map((w) => w.unit)).toEqual([3, 5]);
    for (const m of [message("<@303>", { from: "gone" }), message("<@303>", { bot: true }), message("<@303>", { channelId: "deaf" })]) expect(await desk.alsoCalled(m)).toEqual([]);
  });

  it("a human who speaks to one of them ends their chatter, and so does the pause", async () => {
    const desk = make();
    let second: Promise<void> | undefined;
    script({
      3: [{ text: "À toi.", to: 5, before: () => { second = desk.answer(message("<@606> et toi ?"), 6, directory); return Promise.resolve(); } }],
      6: [{ text: "Moi ça va." }],
      5: [{ text: "Jamais dit." }],
    });
    await desk.answer(message("<@303> yo"), 3, directory);
    await second;
    expect(said.map((s) => s.unit).sort()).toEqual([3, 6]);
    said.length = 0;
    script({ 3: [{ text: "À toi.", to: 5, before: () => { paused = true; return Promise.resolve(); } }], 5: [{ text: "Jamais dit." }] });
    await desk.answer(message("<@303> yo"), 3, directory);
    expect(said.map((s) => s.unit)).toEqual([3]);
  });

  it("two units calling each other from two exchanges never wait for one another", async () => {
    script({ 3: [{ text: "a", to: 5 }, { text: "b" }], 5: [{ text: "c", to: 3 }, { text: "d" }] });
    const desk = make();
    await Promise.all([desk.answer(message("<@303> yo", { channelId: "a1" }), 3, directory), desk.answer(message("<@505> yo", { channelId: "a2" }), 5, directory)]);
    expect(said).toHaveLength(4);
  });

  it("speaks after ARCHIVE-9 when it gives the word, never under a foreign bot's message", async () => {
    const desk = make();
    unitAnswer.mockResolvedValue(answers("Présent."));
    const human = message("demande au 5");
    expect(await desk.callable(human)).toEqual([1, 3, 4, 5, 6]);
    await desk.giveWord(human, [{ unit: 5, what: "raconte" }], { id: "nine", text: "Je lui passe la parole." }, directory);
    expect(said).toMatchObject([{ unit: 5, replyTo: "nine" }]);
    expect(inputs()[0]).toMatchObject({ calledBy: { unit: 9, what: "raconte" } });
    expect(inputs()[0]?.transcript).toContain("Je lui passe la parole.");
    for (const m of [message("yo", { bot: true }), message("yo", { from: "gone" }), message("yo", { agents: false }), message("yo", { channelId: "deaf" })]) expect(await desk.callable(m)).toEqual([]);
    await desk.giveWord(message("yo", { bot: true }), [{ unit: 5, what: "raconte" }], null, directory);
    expect(said).toHaveLength(1);
  });

  it("all those ARCHIVE-9 mentions answer in turn, each once, reading the ones before", async () => {
    const desk = make();
    const text = "Briefing : <@101>, <@303>, <@505> et <@404>, dites bonsoir à Lou.";
    // 1 throws the ball to 5, who was waiting its turn anyway; 3 has no model.
    script({ 1: [{ text: "Bonsoir. <@505> aussi ?" }], 4: [{ text: "Une soirée bleue." }], 5: [{ text: "Bonsoir, j'arrive !" }] });
    const words = desk.wordsIn({ to: [1, 3, 4, 5], given: [] }, text);
    expect(words.map((w) => w.unit)).toEqual([1, 3, 5, 4]);
    await desk.giveWord(message("parle à tous les autres"), words, { id: "nine", text }, directory);
    expect(said.map((s) => [s.unit, s.replyTo])).toEqual([[1, "nine"], [5, "nine"], [4, "nine"]]);
    expect(inputs().at(-1)?.transcript).toContain("Bonsoir, j'arrive !");
    expect(inputs().every((i) => i.calledBy?.unit === 9)).toBe(true);
  });

  it("several mentioned by a human all answer", async () => {
    const desk = make();
    await desk.answer(message("<@505> <@404> vous dormez ?", { agents: false }), 5, directory);
    expect(said.map((s) => [s.unit, s.replyTo])).toEqual([[5, "msg"], [4, "msg"]]);
  });

  it("8 tells a pass gone dry once, however many models leave it, and a version that changes something", async () => {
    const desk = make();
    accounts.set("808", 8);
    try {
      const until = new Date(Date.now() + 3_600_000);
      const news = { reason: "pass_window" as const, until, next: "GPT-OSS chez Groq" };
      await Promise.all([desk.passGone(news), desk.passGone({ ...news, until: new Date(until.getTime() + 900) })]);
      expect(said).toMatchObject([{ unit: 8, channelId: "a2", content: expect.stringContaining("GPT-OSS chez Groq") as string }]);
      state.set("unit_pass_told", { reason: "pass_window", until: new Date(Date.now() - 1_000).toISOString() });
      await desk.passGone(news);
      expect(said).toHaveLength(2);
      await desk.released({ label: "Novahe", items: [] });
      await desk.released({ label: "Novahe", items: ["Le tri est plus rapide."] });
      expect(said).toHaveLength(3);
      expect(said[2]?.content).toContain("Novahe");
    } finally {
      accounts.delete("808");
    }
  });

  const task = (over: object) => ({ id: "00000000-0000-4000-8000-000000000001", unit: 5, kind: "talk", target: { about: "le foot" }, why: null, ...over }) as unknown as Parameters<InstanceType<typeof UnitDesk>["compose"]>[0];

  it("writes a planned message on the task's run, and nothing when no model does", async () => {
    unitSays.mockResolvedValueOnce({ text: "Le foot, c'est rond.", usage: [{ model: "m" }], written: true });
    expect(await make().compose(task({}), "a2")).toEqual({ ok: true, text: "Le foot, c'est rond." });
    expect(db.recordAiUsage).toHaveBeenCalledWith(null, [expect.objectContaining({ runId: "00000000-0000-4000-8000-000000000001" })]);
    expect(await make().compose(task({}), "a2")).toMatchObject({ ok: false });
  });

  it("8 checks the machines from the real numbers", async () => {
    expect(await make().compose(task({ unit: 8, kind: "health_check", target: {} }), "a2")).toEqual({ ok: true, text: "Contrôle des machines : 100 appels sur 24 h, 2 ratés, tous les modèles debout, 7 messages en attente d'analyse." });
  });

  it("5 posts a search only when it really looked", async () => {
    const search = task({ kind: "web_search" });
    unitAnswer.mockResolvedValueOnce(answers("Rien cherché, mais je brode."));
    expect(await make().compose(search, "a2")).toMatchObject({ ok: false });
    expect(unitAnswer.mock.calls[0]?.[1]).toMatchObject({ colleagues: [], calledBy: { unit: 9, what: expect.stringContaining("le foot") as string } });
  });
});
