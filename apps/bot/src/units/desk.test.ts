import type { UnitId } from "@archive-9/core";
import type { Message } from "discord.js";
import { pino } from "pino";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  budgetSpent: vi.fn(() => Promise.resolve(false)),
  liveliestChannel: vi.fn((_db: unknown, ids: string[]) => Promise.resolve(ids.at(-1) ?? null)),
  optedOutIds: vi.fn((_db: unknown, ids: string[]) => Promise.resolve(new Set(ids.filter((id) => id === "gone")))),
  recentMessages: vi.fn(() => Promise.resolve([])),
  recordAiUsage: vi.fn(() => Promise.resolve()),
  recordDecision: vi.fn(() => Promise.resolve()),
}));
const unitAnswer = vi.hoisted(() => vi.fn());
vi.mock("@archive-9/db", async (original) => ({ ...(await original<object>()), ...db }));
vi.mock("@archive-9/ai", async (original) => ({ ...(await original<object>()), unitAnswer }));

const { UnitDesk, unitTools } = await import("./desk.ts");

const AGENTS = "500";
const accounts = new Map<string, UnitId>([["101", 1], ["303", 3], ["404", 4], ["505", 5], ["606", 6]]);
const said: { unit: UnitId; content: string; channelId: string; replyTo?: string; files?: unknown[] }[] = [];
const reacted: [UnitId, string][] = [];
let paused = false;

function make() {
  return new UnitDesk({
    db: null,
    ai: null,
    log: pino({ level: "silent" }),
    settings: { value: { get paused() { return paused; }, showWebSources: true, showFallbackTag: false, showModelAlways: false }, budgets: () => ({ reply: 1 }), isListened: (id: string) => id !== "deaf" },
    accounts: {
      directory: () => accounts,
      unitOf: (id: string) => accounts.get(id) ?? null,
      connected: () => [...accounts.values()],
      idOf: (unit: UnitId) => [...accounts].find(([, u]) => u === unit)?.[0] ?? null,
      has: (unit: UnitId) => [...accounts.values()].includes(unit),
      say: (unit: UnitId, m: { content: string; channelId: string }) => (said.push({ unit, ...m }), Promise.resolve("sent")),
      react: (unit: UnitId, _c: string, _m: string, emoji: string) => (reacted.push([unit, emoji]), Promise.resolve(true)),
      typing: () => () => undefined,
    },
    orders: null,
    discord: { guilds: { cache: new Map([["g", { channels: { cache: new Map([["a1", channel("a1", true)], ["a2", channel("a2", true)], ["deaf", channel("deaf", true)], ["x", channel("x", false)]]) } }]]) } },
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
  return { id: "msg", content, author: { id: o.from ?? "1", username: "lou", bot: o.bot ?? false }, member: { displayName: "Lou" }, channel: channel(channelId, o.agents ?? true), channelId, guildId: o.guildId === undefined ? "g" : o.guildId, mentions: { users: new Map(ids.map((id) => [id, { id }])), repliedUser: null } } as unknown as Message;
}
const directory = () => Promise.resolve({ loadedAt: 0, byId: new Map(), names: new Map(), find: () => [] });
const answers = (text: string, steps: unknown[] = []) => ({ ok: true, result: { text, steps }, ref: { id: "m", provider: "openrouter", model: "m" }, isFallback: false, usage: [] });

describe("UnitDesk", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    said.length = 0;
    reacted.length = 0;
    paused = false;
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

  it("4 never writes: it reacts", async () => {
    await make().answer(message("<@404> ça va ?"), 4, directory);
    expect(said).toEqual([]);
    expect(reacted).toEqual([[4, "👀"]]);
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
  });

  it("gives each unit the tools of its job, none that acts on the server", () => {
    const ctx = { timezone: "Europe/Paris", channel: channel("a1", true), target: message("yo"), send: {}, settings: { value: {} } } as unknown as Parameters<typeof unitTools>[1];
    const names = ([1, 2, 3, 4, 5, 6, 7, 8] as const).map((unit) => Object.keys(unitTools(unit, ctx, message("yo"))));
    expect(names).toEqual([
      ["myTeam", "whyDidI"],
      ["myTeam", "searchArchives", "readFragment", "takeOrder"],
      ["myTeam", "takeOrder"],
      ["takeOrder"],
      ["searchWeb", "readPage"],
      ["myTeam", "searchArchives", "makeFile"],
      ["myTeam"],
      ["myTeam", "myHealth", "whyDidI"],
    ]);
  });
});
