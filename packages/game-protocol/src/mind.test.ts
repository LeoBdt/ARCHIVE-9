import { describe, expect, it } from "vitest";
import { jokeTint, mindOf, type MindHistory } from "./mind.ts";

const HOURS = { midday: 12, evening: 22 };
const state = (more: Partial<MindHistory["history"][number]["state"]> = {}) => ({ notes: "", opinions: [], runningJokes: [], ...more });
const version = (n: number, more: Partial<MindHistory["history"][number]["state"]> = {}) => ({ version: n, label: n / 2, source: "reflection" as const, createdAt: "2026-12-30T10:00:00.000Z", state: state(more) });
const read = (history: MindHistory["history"]) => mindOf({ history, pending: [], reviewed: [] }, HOURS);

describe("its mind, in counts", () => {
  it("may not exist yet", () => {
    expect(read([])).toEqual({ hours: HOURS, versions: [], lists: { resolutions: 0, opinions: 0, jokes: [] }, feedback: { pending: 0, reviewed: [] } });
  });

  it("compares each version with the one before, the oldest with nothing", () => {
    const { versions, lists } = read([
      version(3, { notes: "b", opinions: ["x", "y"], runningJokes: ["k"], resolutions: ["r"], icon: "amused" }),
      version(2, { notes: "a", opinions: ["x"], runningJokes: ["j"] }),
      version(1, { notes: "a" }),
    ]);
    expect(versions.map((v) => v.changes)).toEqual([{ resolutions: 1, added: 2, removed: 1 }, { resolutions: 0, added: 2, removed: 0 }, null]);
    expect(versions.map((v) => v.page)).toEqual([true, false, true]);
    expect(versions.map((v) => v.icon)).toEqual(["amused", null, null]);
    expect(lists).toEqual({ resolutions: 1, opinions: 2, jokes: [jokeTint("k")] });
  });

  it("has no page without notes", () => {
    expect(read([version(1)]).versions[0]?.page).toBe(false);
  });

  it("doesn't know every verdict", () => {
    expect(mindOf({ history: [], pending: [1, 2], reviewed: [{ verdict: "adopted" }, { verdict: null }, { verdict: "later" }] }, HOURS).feedback).toEqual({ pending: 2, reviewed: ["adopted", null, null] });
  });
});
