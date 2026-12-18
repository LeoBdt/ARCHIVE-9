import { describe, expect, it } from "vitest";
import { nextPass, passAfter, planConversation, reflectionPass, type PlanContext } from "./waiting.ts";

const MIN = 60_000;
const NOW = Date.parse("2026-12-18T19:00:00Z");
const msg = (minutesAgo: number, authorId = "a") => ({ createdAt: new Date(NOW - minutesAgo * MIN), authorId });
const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({ now: NOW, next: NOW + 3 * MIN, tickMs: 5 * MIN, retryAt: null, running: false, busy: false, reflectionAt: null, catchUp: null, ...over });

describe("the pass grid", () => {
  it("keeps the published pass while it is ahead, and moves to the next notch once it is behind", () => {
    expect(nextPass(NOW + MIN, 5 * MIN, NOW)).toBe(NOW + MIN);
    // A long analysis skipped the pass of two minutes ago: the next one is three minutes ahead, not « 00:00 ».
    expect(nextPass(NOW - 2 * MIN, 5 * MIN, NOW)).toBe(NOW + 3 * MIN);
    expect(passAfter(NOW, 5 * MIN, NOW + 11 * MIN)).toBe(NOW + 15 * MIN);
  });

  it("finds the first pass of the evening reflection, not the hour itself", () => {
    // Bot started at :03, so passes fall on :03, :08… The evening one is the first pass after 22:00 in Paris.
    const next = Date.parse("2026-12-18T19:03:00Z");
    const at = reflectionPass(next, 5 * MIN, { midday: new Date("2026-12-18T11:04:00Z"), evening: new Date("2026-12-17T21:05:00Z") }, "Europe/Paris", { midday: 12, evening: 22 }, null);
    expect(at).toEqual({ at: Date.parse("2026-12-18T21:03:00Z"), kind: "evening" });
  });

  it("says a reflection already done today waits for tomorrow", () => {
    const next = Date.parse("2026-12-18T21:33:00Z");
    const at = reflectionPass(next, 5 * MIN, { midday: new Date("2026-12-18T11:04:00Z"), evening: new Date("2026-12-18T21:03:00Z") }, "Europe/Paris", { midday: 12, evening: 22 }, null);
    expect(at?.kind).toBe("midday");
    expect(at?.at).toBe(Date.parse("2026-12-19T11:03:00Z"));
  });

  it("skips tomorrow's midday one when asked for the evening", () => {
    const next = Date.parse("2026-12-18T21:33:00Z");
    const at = reflectionPass(next, 5 * MIN, { midday: new Date("2026-12-18T11:04:00Z"), evening: new Date("2026-12-18T21:03:00Z") }, "Europe/Paris", { midday: 12, evening: 22 }, null, "evening");
    expect(at).toEqual({ at: Date.parse("2026-12-19T21:03:00Z"), kind: "evening" });
  });
});

describe("when a conversation is read", () => {
  it("reads a finished one whole at the next pass", () => {
    expect(planConversation([msg(40), msg(20)], ctx())).toMatchObject({ kind: "done", at: NOW + 3 * MIN, read: 2, reading: false });
  });

  it("reads an ongoing one at the pass after its 15 minutes of silence", () => {
    // Last message 3 min ago: quiet at +12, the pass at +13.
    expect(planConversation([msg(9), msg(3)], ctx())).toMatchObject({ kind: "open", quietAt: NOW + 12 * MIN, at: NOW + 13 * MIN, read: 2 });
  });

  it("reads the part settled by its pass of a conversation that lasts over an hour", () => {
    const list = Array.from({ length: 31 }, (_, i) => msg(64 - i * 2));
    expect(planConversation(list, ctx())).toMatchObject({ kind: "long", at: NOW + 3 * MIN, read: 29 });
  });

  it("reads settled parts at once when someone has many messages waiting", () => {
    expect(planConversation([msg(20), msg(14), msg(2)], ctx({ busy: true }))).toMatchObject({ kind: "busy", at: NOW + 3 * MIN, read: 2 });
  });

  it("lets the next reflection pull in what is settled", () => {
    expect(planConversation([msg(30), msg(12), msg(1)], ctx({ reflectionAt: NOW + 8 * MIN }))).toMatchObject({ kind: "reflection", at: NOW + 8 * MIN, read: 2 });
  });

  it("waits for the end of a pause", () => {
    expect(planConversation([msg(40)], ctx({ retryAt: NOW + 38 * MIN })).at).toBe(NOW + 38 * MIN);
  });

  it("says a ready conversation is read in the running analysis", () => {
    expect(planConversation([msg(40)], ctx({ running: true }))).toMatchObject({ reading: true, at: NOW });
  });

  it("puts what is ready behind a running catch-up", () => {
    expect(planConversation([msg(40)], ctx({ catchUp: { endsAt: NOW + 9 * MIN } }))).toMatchObject({ afterCatchUp: true, at: NOW + 9 * MIN });
    expect(planConversation([msg(4)], ctx({ catchUp: { endsAt: NOW + 2 * MIN } }))).toMatchObject({ afterCatchUp: false, at: NOW + 13 * MIN });
  });
});
