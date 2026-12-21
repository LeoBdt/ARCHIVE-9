import { PermissionFlagsBits, type Message } from "discord.js";
import { pino } from "pino";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  aiCostSince: vi.fn(() => Promise.resolve(0)),
  factCounts: vi.fn(() => Promise.resolve(new Map([["1", { facts: 12, tidiedAt: new Date(), changed: true }], ["2", { facts: 12, tidiedAt: new Date(), changed: true }]]))),
  isSiteAdmin: vi.fn(() => Promise.resolve(false)),
  pendingInChannel: vi.fn(() => Promise.resolve(4)),
  readBotStateKey: vi.fn(() => Promise.resolve(null as unknown)),
  recordEvent: vi.fn(() => Promise.resolve()),
  staleSummaries: vi.fn(() => Promise.resolve(["1", "2"])),
  withAdvisoryLock: vi.fn(async (_c: unknown, _k: unknown, run: () => Promise<unknown>) => ({ acquired: true, value: await run() })),
}));
const work = vi.hoisted(() => ({
  tidyDossiers: vi.fn(() => Promise.resolve({ dossiers: 1, done: 3, planned: 1, costUsd: 0 })),
  refreshSummaries: vi.fn(() => Promise.resolve(1)),
  runAnalysis: vi.fn(() => Promise.resolve({ messages: 4, facts: 2, failed: false })),
}));
vi.mock("@archive-9/db", () => db);
vi.mock("../learning/tidy.ts", () => ({ tidyDossiers: work.tidyDossiers }));
vi.mock("../learning/analyse.ts", () => ({ refreshSummaries: work.refreshSummaries, runAnalysis: work.runAnalysis }));
vi.mock("../learning/jobs.ts", () => ({ ANALYSIS_LOCK: 1 }));

const { Orders } = await import("./orders.ts");

const said: { unit: number; content?: string }[] = [];
const reacted: [number, string][] = [];
let online = true;
function make() {
  return new Orders({
    learning: { db: null, log: pino({ level: "silent" }) },
    client: null,
    settings: { budgets: () => ({ analysis: 0.1 }), isListened: (id: string) => id !== "deaf" },
    accounts: {
      say: (unit: number, m: { content?: string }) => (online ? (said.push({ unit, ...m }), Promise.resolve("m")) : Promise.resolve(null)),
      react: (unit: number, _c: string, _m: string, emoji: string) => (online ? (reacted.push([unit, emoji]), Promise.resolve(true)) : Promise.resolve(false)),
    },
    guildId: "g",
    siteOwnerId: null,
  } as unknown as ConstructorParameters<typeof Orders>[0]);
}
const reply = vi.fn(() => Promise.resolve());
function from(id: string, o: { admin?: boolean; bot?: boolean; dm?: boolean } = {}): Message {
  const member = { id, guild: { ownerId: "owner" }, permissions: { has: (f: bigint) => Boolean(o.admin) && f === PermissionFlagsBits.Administrator } };
  const guild = { members: { fetch: () => Promise.resolve(member) } };
  return { id: "msg", author: { id, bot: o.bot ?? false }, guildId: o.dm ? null : "g", channelId: "c", client: { guilds: { cache: new Map([["g", guild]]) } }, reply } as unknown as Message;
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("Orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    said.length = 0;
    reacted.length = 0;
    online = true;
  });

  it("lets everyone order for their own dossier, and only admins for the rest", async () => {
    const own = { unit: 3, memberId: "1", whose: "de Lou" } as const;
    const other = { unit: 3, memberId: "2", whose: "de Max" } as const;
    const channel = { unit: 2, channelId: "c1", parentId: null, channel: "labo" } as const;
    expect(await make().give(own, from("1"))).toEqual({ ok: true });
    expect(await make().give(other, from("1"))).toMatchObject({ ok: false, reason: expect.stringContaining("admin") as string });
    expect(await make().give({ unit: 4, memberId: "2", whose: "de Max" }, from("1"))).toMatchObject({ ok: false });
    expect(await make().give(channel, from("1"))).toMatchObject({ ok: false, reason: expect.stringContaining("admins") as string });
    expect(await make().give(other, from("1", { admin: true }))).toEqual({ ok: true });
    expect(await make().give(channel, from("1", { admin: true }))).toEqual({ ok: true });
    db.isSiteAdmin.mockResolvedValueOnce(true);
    expect(await make().give(channel, from("1"))).toEqual({ ok: true });
    expect(await make().give(own, from("1", { bot: true }))).toMatchObject({ ok: false });
    await settle();
  });

  it("runs once at a time, notes the order, and the unit says it's done", async () => {
    const orders = make();
    const own = { unit: 3, memberId: "1", whose: "de Lou" } as const;
    const [a, b] = await Promise.all([orders.give(own, from("1")), orders.give(own, from("1"))]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    await settle();
    expect(work.tidyDossiers).toHaveBeenCalledOnce();
    expect(db.recordEvent).toHaveBeenCalledOnce();
    expect(reacted).toEqual([[3, "🫡"]]);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatchObject({ unit: 3, content: expect.stringContaining("Dossier de Lou : 3 changements, 1 proposition qui attend un admin.") as string });
    expect(await orders.give(own, from("1"))).toEqual({ ok: true });
    await settle();
  });

  it("refuses when there is nothing to do, or no budget left", async () => {
    db.factCounts.mockResolvedValueOnce(new Map([["1", { facts: 12, tidiedAt: new Date(), changed: false }]]));
    expect(await make().give({ unit: 3, memberId: "1", whose: "de Lou" }, from("1"))).toMatchObject({ ok: false, reason: expect.stringContaining("rien de nouveau") as string });
    db.staleSummaries.mockResolvedValueOnce([]);
    expect(await make().give({ unit: 4, memberId: "1", whose: "de Lou" }, from("1"))).toMatchObject({ ok: false, reason: expect.stringContaining("à jour") as string });
    db.pendingInChannel.mockResolvedValueOnce(0);
    expect(await make().give({ unit: 2, channelId: "c1", parentId: null, channel: "labo" }, from("1", { admin: true }))).toMatchObject({ ok: false });
    expect(await make().give({ unit: 2, channelId: "deaf", parentId: null, channel: "privé" }, from("1", { admin: true }))).toMatchObject({ ok: false });
    db.readBotStateKey.mockResolvedValueOnce({ step: "rangement" });
    expect(await make().give({ unit: 3, memberId: "1", whose: "de Lou" }, from("1"))).toMatchObject({ ok: false });
    db.aiCostSince.mockResolvedValueOnce(0.2);
    expect(await make().give({ unit: 3, memberId: "1", whose: "de Lou" }, from("1"))).toMatchObject({ ok: false, reason: expect.stringContaining("plafond") as string });
    expect(db.recordEvent).not.toHaveBeenCalled();
  });

  it("4 only reacts; ARCHIVE-9 says it in DM and for a unit without its account", async () => {
    const report = { unit: 4, memberId: "1", whose: "de Lou" } as const;
    await make().give(report, from("1"));
    await settle();
    expect(reacted).toEqual([[4, "🫡"], [4, "✅"]]);
    expect(said).toEqual([]);
    expect(reply).not.toHaveBeenCalled();
    await make().give(report, from("1", { dm: true }));
    await settle();
    expect(reply).toHaveBeenCalledOnce();
    expect(db.recordEvent).toHaveBeenLastCalledWith(null, expect.objectContaining({ private: true }));
    online = false;
    await make().give({ unit: 3, memberId: "1", whose: "de Lou" }, from("1"));
    await settle();
    expect(reply).toHaveBeenCalledTimes(2);
  });
});
