import type { JournalRows } from "@archive-9/db";
import { describe, expect, it } from "vitest";
import { buildJournal, type JournalContext } from "./journal.ts";

type Usage = JournalRows["usage"][number];
type Decision = JournalRows["decisions"][number];

const at = new Date("2026-12-12T20:00:00Z");
const usage = (runId: string, task: string, over: Partial<Usage> = {}): Usage => ({
  id: `${runId}-${task}`,
  runId,
  task,
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  servedModel: null,
  upstreamProvider: null,
  fallbackReason: null,
  inputTokens: 1000,
  outputTokens: 100,
  reasoningTokens: 0,
  costUsd: 0.01,
  durationMs: 1200,
  status: "ok",
  error: null,
  detail: null,
  replyMessageIds: null,
  version: null,
  createdAt: at,
  ...over,
} as Usage);
const decision = (runId: string, over: Partial<Decision> = {}): Decision => ({
  id: `d-${runId}`,
  runId,
  messageId: "300000000000000001",
  channelId: "200000000000000001",
  channelName: "jeux",
  guildId: "100000000000000001",
  authorId: "400000000000000001",
  authorName: "Nico",
  authorAvatar: null,
  outcome: "replied",
  reason: null,
  addressed: true,
  interest: 8,
  content: "on était combien au raid ?",
  details: { sent: "Six." },
  askedAt: at,
  createdAt: at,
  ...over,
});
const rows = (over: Partial<JournalRows> = {}): JournalRows => ({ usage: [], decisions: [], events: [], settings: [], operations: [], facts: [], corrections: [], versions: [], verdicts: [], ...over });
const ctx = (viewer: { id: string; isAdmin: boolean }): JournalContext => ({
  viewer,
  open: new Set(["200000000000000001"]),
  channelNames: new Map(),
  names: new Map(),
});
const member = ctx({ id: "400000000000000009", isAdmin: false });
const admin = ctx({ id: "400000000000000008", isAdmin: true });

describe("buildJournal", () => {
  it("puts a reply and its calls together, readable in an open channel", () => {
    const { affairs, rawAllowed } = buildJournal(rows({ usage: [usage("r1", "triage"), usage("r1", "reply")], decisions: [decision("r1")] }), member);
    expect(affairs).toHaveLength(1);
    expect(affairs[0]).toMatchObject({ key: "run:r1", kind: "reply", private: null });
    expect(affairs[0]?.calls).toHaveLength(2);
    expect(rawAllowed.has("run:r1")).toBe(true);
  });

  it("keeps someone else's DM to its outcome", () => {
    const dm = decision("r2", { guildId: null, channelId: "200000000000000002" });
    const { affairs, rawAllowed } = buildJournal(rows({ usage: [usage("r2", "reply")], decisions: [dm] }), member);
    expect(affairs[0]).toMatchObject({ private: "dm", hero: null });
    expect(JSON.stringify(affairs[0])).not.toContain("raid");
    expect(rawAllowed.has("run:r2")).toBe(false);
  });

  it("shows a DM to admins, unless it was made private", () => {
    const dm = decision("r3", { guildId: null, channelId: "200000000000000002" });
    expect(buildJournal(rows({ usage: [usage("r3", "reply")], decisions: [dm] }), admin).affairs[0]?.private).toBeNull();
    const secret = decision("r4", { guildId: null, channelId: "200000000000000002", details: { private: true } });
    expect(buildJournal(rows({ usage: [usage("r4", "reply")], decisions: [secret] }), admin).affairs[0]?.private).toBe("dm");
  });

  it("shows its author their own DM", () => {
    const dm = decision("r5", { guildId: null, channelId: "200000000000000002", details: { private: true } });
    const self = ctx({ id: "400000000000000001", isAdmin: false });
    expect(buildJournal(rows({ usage: [usage("r5", "reply")], decisions: [dm] }), self).affairs[0]?.private).toBeNull();
  });

  it("leaves vectors out", () => {
    expect(buildJournal(rows({ usage: [usage("e1", "embedding")] }), admin).affairs).toHaveLength(0);
  });

  it("hides admin-only events from members", () => {
    const event = { id: "ev1", kind: "restart", memberId: null, memberName: null, summary: "Redémarrage", data: {}, adminOnly: true, private: false, createdAt: at } as JournalRows["events"][number];
    expect(buildJournal(rows({ events: [event] }), member).affairs).toHaveLength(0);
    expect(buildJournal(rows({ events: [event] }), admin).affairs).toHaveLength(1);
  });
});
