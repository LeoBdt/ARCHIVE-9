import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "./context.ts";

const db = vi.hoisted(() => ({
  decisionTrail: vi.fn(),
  healthReport: vi.fn(),
  isSiteAdmin: vi.fn((_db: unknown, id: string) => Promise.resolve(id === "admin")),
  describeIntrospection: () => "- ai_calls (…) : id",
  INTROSPECT_LIMITS: { conversation: { maxRows: 100, timeoutMs: 10_000 } },
}));
vi.mock("@archive-9/db", () => db);

const { createHealthTools, messageIdFrom } = await import("./health.ts");
const opts = { toolCallId: "t", messages: [], context: {} };

const trail = (over: Record<string, unknown> = {}) => ({
  authorId: "1",
  authorName: "tom",
  guildId: "g",
  channelId: "pub",
  channelName: "général",
  createdAt: new Date("2026-12-04T18:00:00Z"),
  outcome: "replied",
  reason: "on lui parle",
  addressed: true,
  interest: 3,
  details: { steps: [{ tool: "sendReply", summary: "répondu" }], triage: { reasoning: "il parle à A9" } },
  calls: [{ task: "reply", model: "m", status: "ok", error: null, fallbackReason: null, durationMs: 900 }],
  ...over,
});

function tools(o: { author?: string; addressed?: boolean; bot?: boolean; reference?: string; introspector?: boolean } = {}) {
  const run = vi.fn(() => Promise.resolve({ ok: true, columns: ["n"], rows: [{ n: 1 }], truncated: false }));
  const ctx = {
    db: {},
    target: { author: { id: o.author ?? "1", bot: o.bot ?? false }, reference: o.reference ? { messageId: o.reference } : null },
    addressed: o.addressed ?? true,
    timezone: "Europe/Paris",
    siteOwnerId: "owner",
    introspector: o.introspector === false ? null : { run, close: () => Promise.resolve() },
    settings: { value: { channelDirectory: [{ id: "pub", isPublic: true }, { id: "priv", isPublic: false }] } },
    log: { info: vi.fn() },
  } as unknown as ToolContext;
  return { ...createHealthTools(ctx), run };
}

describe("messageIdFrom", () => {
  it("takes an ID from a link, a #id or the ID itself", () => {
    expect(messageIdFrom("https://discord.com/channels/111111111111111111/222222222222222222/333333333333333333")).toBe("333333333333333333");
    expect(messageIdFrom("#444444444444444444")).toBe("444444444444444444");
    expect(messageIdFrom("hier")).toBeNull();
    expect(messageIdFrom(undefined)).toBeNull();
  });
});

describe("whyDidI", () => {
  it("explains a public decision, defaulting to the message replied to", async () => {
    db.decisionTrail.mockResolvedValueOnce(trail());
    const out = await tools({ author: "2", reference: "555555555555555555" }).whyDidI.execute({}, opts);
    expect(db.decisionTrail).toHaveBeenLastCalledWith({}, "555555555555555555");
    expect(out).toMatchObject({ ok: true, outcome: "replied", channel: "général", triageReason: "on lui parle", steps: [{ tool: "sendReply" }] });
    expect(JSON.stringify(out)).not.toContain("content");
  });

  it("keeps someone else's DM private and says little about a private channel", async () => {
    db.decisionTrail.mockResolvedValueOnce(trail({ guildId: null, channelId: "dm" }));
    expect(await tools({ author: "2" }).whyDidI.execute({ messageId: "555555555555555555" }, opts)).toMatchObject({ ok: false });
    db.decisionTrail.mockResolvedValueOnce(trail({ channelId: "priv" }));
    const out = await tools({ author: "2" }).whyDidI.execute({ messageId: "555555555555555555" }, opts);
    expect(out).toMatchObject({ ok: true, outcome: "replied", note: expect.stringContaining("privé") as unknown });
    expect(out).not.toHaveProperty("triageReason");
    db.decisionTrail.mockResolvedValueOnce(trail({ guildId: null, channelId: "dm" }));
    expect(await tools({ author: "1" }).whyDidI.execute({ messageId: "555555555555555555" }, opts)).toMatchObject({ ok: true, channel: "message privé" });
  });

  it("asks which message when there is none", async () => {
    expect(await tools().whyDidI.execute({}, opts)).toMatchObject({ ok: false });
  });
});

describe("queryMyDatabase", () => {
  it("is for site admins who asked, and lists the views without sql", async () => {
    expect(await tools({ author: "1" }).queryMyDatabase.execute({ sql: "select 1" }, opts)).toMatchObject({ ok: false });
    expect(await tools({ author: "admin", addressed: false }).queryMyDatabase.execute({ sql: "select 1" }, opts)).toMatchObject({ ok: false });
    expect(await tools({ author: "admin", bot: true }).queryMyDatabase.execute({ sql: "select 1" }, opts)).toMatchObject({ ok: false });
    expect(await tools({ author: "admin", introspector: false }).queryMyDatabase.execute({ sql: "select 1" }, opts)).toMatchObject({ ok: false });
    expect(await tools({ author: "admin" }).queryMyDatabase.execute({}, opts)).toMatchObject({ ok: true, views: "- ai_calls (…) : id" });
    const admin = tools({ author: "admin" });
    expect(await admin.queryMyDatabase.execute({ sql: "select 1" }, opts)).toMatchObject({ ok: true, rows: [{ n: 1 }] });
    expect(admin.run).toHaveBeenCalledWith("select 1", { maxRows: 100, timeoutMs: 10_000 });
  });
});
