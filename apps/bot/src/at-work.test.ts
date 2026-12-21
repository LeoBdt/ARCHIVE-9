import type { Database } from "@archive-9/db";
import { pino } from "pino";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AtWork, during, SHOWN_MS } from "./at-work.ts";

const written = vi.hoisted(() => [] as { jobs: { unit: number }[] }[]);
let fail = false;
vi.mock("@archive-9/db", () => ({
  writeBotState: (_db: unknown, _key: string, value: { jobs: { unit: number }[] }) => {
    if (fail) return Promise.reject(new Error("down"));
    written.push(value);
    return Promise.resolve();
  },
}));
const units = () => written.at(-1)?.jobs.map((j) => j.unit);
const make = () => new AtWork(null as unknown as Database, pino({ level: "silent" }));

describe("AtWork", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    written.length = 0;
    fail = false;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("forgets what a stopped bot left, then shows a job a few seconds at least", async () => {
    const atWork = make();
    await vi.advanceTimersByTimeAsync(0);
    expect(units()).toEqual([]);
    expect(await atWork.during({ unit: 1, kind: "triage" }, () => Promise.resolve("done"))).toBe("done");
    await vi.advanceTimersByTimeAsync(SHOWN_MS - 100);
    expect(units()).toEqual([1]);
    await vi.advanceTimersByTimeAsync(200);
    expect(units()).toEqual([]);
  });

  it("takes a failed job off too, and lets its error through", async () => {
    const atWork = make();
    await expect(atWork.during({ unit: 5, kind: "search" }, () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    await vi.advanceTimersByTimeAsync(SHOWN_MS + 100);
    expect(units()).toEqual([]);
  });

  it("never breaks the work when the database is away", async () => {
    fail = true;
    expect(await make().during({ unit: 9, kind: "reply" }, () => Promise.resolve(1))).toBe(1);
    expect(await during(undefined, { unit: 9, kind: "reply" }, () => Promise.resolve(2))).toBe(2);
  });

  it("says what one unit does, what it holds, and the last job it finished", async () => {
    const atWork = make();
    let finish: () => void = () => undefined;
    const tidy = atWork.during({ unit: 3, kind: "tidy", memberId: "1" }, () => new Promise<void>((resolve) => (finish = resolve)));
    atWork.mark(3, "meeting:3", true, { kind: "meeting" });
    expect(atWork.doing(3)).toMatchObject({ jobs: [{ kind: "tidy", memberId: "1" }], held: [{ kind: "meeting" }], last: null });
    expect(atWork.doing(2)).toEqual({ jobs: [], held: [], last: null });
    finish();
    await tidy;
    await vi.advanceTimersByTimeAsync(SHOWN_MS + 100);
    atWork.mark(3, "meeting:3", false);
    expect(atWork.doing(3)).toMatchObject({ jobs: [], held: [], last: { kind: "tidy" } });
    await expect(atWork.hold(2, () => Promise.reject(new Error("no")), { kind: "read", channelIds: ["c1"] })).rejects.toThrow("no");
    expect(atWork.working().size).toBe(0);
  });
});
