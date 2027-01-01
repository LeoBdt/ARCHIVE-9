import type { JournalRows } from "@archive-9/db";
import { describe, expect, it } from "vitest";
import { binsOf, statusOf } from "../client/pages/equipe/units.ts";
import type { TeamNow, TeamUnit } from "../client/team-types.ts";
import type { JournalContext } from "./journal.ts";
import { freeAt, teamUnits } from "./team.ts";

type Usage = JournalRows["usage"][number];
type Decision = JournalRows["decisions"][number];

const at = new Date("2026-12-12T20:00:00Z");
const usage = (runId: string, task: string, over: Partial<Usage> = {}) => ({ id: `${runId}-${task}`, runId, task, provider: "openrouter", model: "m", servedModel: null, upstreamProvider: null, fallbackReason: null, inputTokens: 10, outputTokens: 10, reasoningTokens: 0, costUsd: 0.01, passDebitUsd: null, durationMs: 700, status: "ok", error: null, detail: null, replyMessageIds: null, version: null, createdAt: at, ...over }) as Usage;
const decision = (runId: string, over: Partial<Decision> = {}) => ({ id: `d-${runId}`, runId, messageId: "300000000000000001", channelId: "open", channelName: "jeux", guildId: "g", authorId: "4", authorName: "Nico", authorAvatar: null, outcome: "replied", reason: null, addressed: true, interest: 8, content: "secret du message", details: { sent: "Six." }, askedAt: at, createdAt: at, ...over });
const rows = (over: Partial<JournalRows>): JournalRows => ({ closed: new Map(), usage: [], decisions: [], events: [], settings: [], operations: [], facts: [], corrections: [], versions: [], verdicts: [], removed: [], passReadings: [], ...over });
const member: JournalContext = { viewer: { id: "9", isAdmin: false }, open: new Set(["open"]), channelNames: new Map(), names: new Map() };
const units = (over: Partial<JournalRows>, ctx = member) => {
  const list = teamUnits(rows(over), [], ctx, { summaries: { total: 3, stale: 1 }, version: null });
  return (id: number) => {
    const unit = list.find((u) => u.id === id);
    if (!unit) throw new Error(`no unit ${String(id)}`);
    return unit;
  };
};
const search = { tool: "searchWeb", summary: "maladie rare", input: { query: "maladie rare" }, output: { results: "1. Un titre\nhttps://a.fr" } };

describe("teamUnits", () => {
  it("gives each call to its unit: the triage to 1, the search to 5, the reply to 9", () => {
    const of = units({ usage: [usage("r", "triage"), usage("r", "reply", { passDebitUsd: 0.2 })], decisions: [decision("r", { details: { sent: "Six.", steps: [search] } as unknown as Decision["details"] })] });
    expect(of(1).works.map((w) => w.what)).toEqual(["Pour ARCHIVE-9"]);
    expect(of(5).works.map((w) => w.what)).toEqual(["« maladie rare » : 1 résultat"]);
    expect(of(9).works).toMatchObject([{ what: "Réponse à Nico dans #jeux", key: "run:r", day: "2026-12-12" }]);
    expect(of(9).passUsd).toBe(0.2);
    expect(of(1).figures[0]).toEqual(["1", "tri"]);
  });

  it("tells nothing of a DM or a private channel but that it happened", () => {
    for (const over of [{ guildId: null, channelId: "dm" }, { channelId: "closed", channelName: "bureau-secret" }]) {
      const of = units({ usage: [usage("r", "triage"), usage("r", "reply")], decisions: [decision("r", { ...over, reason: "il parle de sa santé", details: { sent: "Six.", steps: [search] } as unknown as Decision["details"] })] });
      const told = JSON.stringify([1, 5, 9].map((id) => of(id).works));
      expect(of(9).works).toHaveLength(1);
      expect(of(5).works).toHaveLength(1);
      expect(told).not.toMatch(/Nico|maladie|santé|bureau-secret|secret du message/);
    }
  });

  it("credits an answer given in a unit's own name to that unit, not to ARCHIVE-9", () => {
    const of = units({
      usage: [usage("r", "reply", { detail: "unité 5 · réponse" }), usage("s", "reply", { detail: "unité 4 · réponse" })],
      decisions: [decision("r", { outcome: "unit", details: { unit: 5, sent: "Six.", steps: [search] } as unknown as Decision["details"] }), decision("s", { outcome: "unit", details: { unit: 4, steps: [] } as unknown as Decision["details"] })],
    });
    expect(of(5).works.map((w) => w.what).sort()).toEqual(["Réponse à Nico dans #jeux", "« maladie rare » : 1 résultat"]);
    expect(of(4).works.map((w) => w.what)).toEqual(["Réaction à Nico dans #jeux"]);
    expect(of(9).works).toEqual([]);
    expect(of(9).figures[0]).toEqual(["0", "réponse"]);
  });

  it("counts the reports still to write", () => {
    expect(units({})(4).figures.slice(2)).toEqual([["2", "dossiers à jour"], ["1", "en retard"]]);
  });
});

describe("freeAt", () => {
  const call = (hour: number, costUsd: number) => ({ createdAt: new Date(Date.UTC(2026, 11, 12, hour)), costUsd });
  it("is when enough of the oldest spending is 24 h old", () => {
    expect(freeAt([call(8, 0.04), call(3, 0.01), call(12, 0.06)], 0.1)?.toISOString()).toBe("2026-12-13T08:00:00.000Z");
    expect(freeAt([call(8, 0.04)], 0.1)).toBeNull();
  });
});

describe("statusOf", () => {
  const unit = (over: Partial<TeamUnit> = {}): TeamUnit => ({ id: 5, works: [], figures: [], model: null, passUsd: 0, life: null, cap: { label: "Web", spentUsd: 0.1, capUsd: 0.1, stops: true, freeAt: at.toISOString() }, ...over });
  const now = (over: Partial<TeamNow> = {}): TeamNow => ({ now: at.toISOString(), offlineSince: null, pausedSince: null, jobs: [], accounts: [9], meeting: null, ...over });
  const say = (u: TeamUnit, n: TeamNow) => statusOf(u, n, () => "21:00", (v) => `${String(v)} $`);
  it("puts offline first, then the work, the pause and the cap", () => {
    const job = { unit: 5 as const, what: "Lit une page", since: at.toISOString() };
    expect(say(unit(), now({ offlineSince: at.toISOString(), jobs: [job] })).chip).toBe("HORS LIGNE");
    expect(say(unit(), now({ pausedSince: at.toISOString(), jobs: [job] })).state).toBe("work");
    expect(say(unit(), now({ pausedSince: at.toISOString() })).chip).toBe("EN PAUSE");
    expect(say(unit(), now())).toMatchObject({ state: "cap", text: "0.1 $ dépensés, prochaine sortie vers 21:00" });
    expect(say(unit({ id: 9 }), now()).state).toBe("cap");
    // The triage goes on with free models past its cap.
    expect(say(unit({ id: 1, cap: { label: "Tri", spentUsd: 1, capUsd: 0.2, stops: false, freeAt: null } }), now()).state).toBe("free");
    expect(say(unit({ id: 2 }), now({ pausedSince: at.toISOString() })).state).toBe("cap");
  });
});

describe("binsOf", () => {
  it("counts by half hour, and leaves out what's older", () => {
    const bins = binsOf([{ at: "2026-12-12T00:10:00Z" }, { at: "2026-12-12T00:29:59Z" }, { at: "2026-12-12T23:59:00Z" }, { at: "2026-12-11T23:59:00Z" }], "2026-12-12T00:00:00Z");
    expect([bins.length, bins[0], bins[1], bins[47]]).toEqual([48, 2, 0, 1]);
  });
});
