import { describe, expect, it } from "vitest";
import { groupConversations, packConversations } from "./conversations.ts";
import { readNote, withheldNote } from "./learning-notes.ts";
import { applyAffinity, applyTrust, capDelta } from "./relationship.ts";
import { ANALYSIS_TIMING, decideConversation, decideConversations, dueReflection, formatVersionLabel, localDayAndHour, messageTokens, nextVersionLabel, readyConversations, reflectionDue } from "./schedule.ts";
import { applySelfStateChange } from "./self-state.ts";

const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 10, 0) + minutes * 60_000);

describe("groupConversations", () => {
  it("splits by channel and by silences longer than 15 minutes", () => {
    const messages = [
      { id: "a", channelId: "c1", createdAt: at(0) },
      { id: "c", channelId: "c1", createdAt: at(30) },
      { id: "b", channelId: "c1", createdAt: at(10) },
      { id: "x", channelId: "c2", createdAt: at(5) },
    ];
    expect(groupConversations(messages).map((c) => c.map((m) => m.id))).toEqual([["a", "b"], ["x"], ["c"]]);
    expect(groupConversations([])).toEqual([]);
  });
});

describe("packConversations", () => {
  it("shares batches between small conversations and splits long ones", () => {
    const conv = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}${String(i)}`);
    const batches = packConversations([conv(2, "a"), conv(2, "b"), conv(5, "c")], 4);
    expect(batches).toEqual([
      [["a0", "a1"], ["b0", "b1"]],
      [["c0", "c1", "c2", "c3"]],
      [["c4"]],
    ]);
    expect(packConversations([], 4)).toEqual([]);
  });

  it("packs by weight, a heavy message alone in its chunk", () => {
    const batches = packConversations([["a", "bbbbbb", "c"], ["dd", "e"]], 5, (s) => s.length);
    expect(batches).toEqual([[["a"]], [["bbbbbb"]], [["c"], ["dd", "e"]]]);
  });
});

describe("capDelta", () => {
  it("turns a change into a 0.1 to 0.5 step within ±1 a day", () => {
    expect(capDelta(12, 0)).toBe(0.5);
    expect(capDelta(-12, 0)).toBe(-0.5);
    expect(capDelta(0.26, 0)).toBe(0.3);
    expect(capDelta(0.04, 0)).toBe(0);
    expect(capDelta(0.06, 0)).toBe(0.1);
    expect(capDelta(0.5, 0.7)).toBe(0.3);
    expect(capDelta(0.5, 1)).toBe(0);
    expect(capDelta(-0.5, 1)).toBe(-0.5);
    expect(capDelta(-0.5, -0.8)).toBe(-0.2);
    expect(capDelta(0, 0)).toBe(0);
    expect(capDelta(Number.NaN, 0)).toBe(0);
  });

  it("keeps values in range, to one decimal", () => {
    expect(applyAffinity(49.8, 0.5)).toBe(50);
    expect(applyAffinity(-49.8, -0.5)).toBe(-50);
    expect(applyTrust(0.2, -0.5)).toBe(0);
    expect(applyTrust(25, 0.1)).toBe(25.1);
    expect(applyAffinity(0.1, 0.2)).toBe(0.3);
  });
});

describe("applySelfStateChange", () => {
  const current = { mood: "calme", opinions: ["a", "b", "c"], runningJokes: [], notes: "hier" };

  it("adds and removes a limited number of entries", () => {
    const next = applySelfStateChange(current, {
      mood: "  agacé ",
      opinions: { add: ["d", "B", "e", "f", " "], remove: [1, 1, 3, 2, 9] },
      runningJokes: { add: ["le serveur qui rame"], remove: [] },
      notes: "aujourd'hui",
    });
    expect(next).toEqual({ mood: "agacé", opinions: ["b", "d", "e"], runningJokes: ["le serveur qui rame"], notes: "aujourd'hui", resolutions: [] });
  });

  it("keeps at most 8 resolutions, even from a state that had none", () => {
    const seven = { ...current, resolutions: Array.from({ length: 7 }, (_, i) => `r${String(i)}`) };
    const change = { mood: "", opinions: { add: [], remove: [] }, runningJokes: { add: [], remove: [] }, notes: "" };
    const next = applySelfStateChange(seven, { ...change, resolutions: { add: ["piquer moins", "écouter avant de vanner"], remove: [] } });
    expect(next.resolutions).toHaveLength(8);
    expect(next.resolutions?.at(-1)).toBe("écouter avant de vanner");
    expect(applySelfStateChange(current, change).resolutions).toEqual([]);
  });

  it("keeps the current mood and notes when empty, and drops the oldest entries when full", () => {
    const full = { ...current, opinions: Array.from({ length: 10 }, (_, i) => `o${String(i)}`) };
    const next = applySelfStateChange(
      full,
      { mood: "", opinions: { add: ["new"], remove: [] }, runningJokes: { add: [], remove: [] }, notes: "" },
      { changesPerList: 2, maxItems: 10, maxResolutions: 8 },
    );
    expect(next.mood).toBe("calme");
    expect(next.notes).toBe("hier");
    expect(next.opinions).toHaveLength(10);
    expect(next.opinions[0]).toBe("o1");
    expect(next.opinions.at(-1)).toBe("new");
  });
});

describe("readyConversations", () => {
  const now = at(120);
  const conv = (...minutes: number[]) => minutes.map((m, i) => ({ id: `${String(m)}-${String(i)}`, channelId: "c", createdAt: at(m), content: "salut" }));
  const ids = (list: { createdAt: Date }[][]) => list.map((c) => c.map((m) => (m.createdAt.getTime() - at(0).getTime()) / 60_000));

  it("takes finished conversations in full", () => {
    expect(ids(readyConversations([conv(90, 100, 105)], now))).toEqual([[90, 100, 105]]);
  });

  it("waits for ongoing conversations, unless their oldest message is an hour old", () => {
    expect(readyConversations([conv(80, 100, 115)], now)).toEqual([]);
    expect(ids(readyConversations([conv(50, 100, 115)], now))).toEqual([[50, 100]]);
  });

  it("reads the settled part of an ongoing one that weighs a packet", () => {
    const heavy = conv(100, 108, 115).map((m) => ({ ...m, content: "x".repeat(600) }));
    // 3 messages of 224 tokens: far from a packet.
    expect(readyConversations([heavy], now)).toEqual([]);
    expect(decideConversation(heavy, now, null, { ...ANALYSIS_TIMING, fullTokens: 600 })).toMatchObject({ rule: "full" });
    expect(ids(readyConversations([heavy], now, null, { ...ANALYSIS_TIMING, fullTokens: 600 }))).toEqual([[100, 108]]);
  });

  it("takes the settled part of ongoing conversations a reflection pulls in, or only one channel's", () => {
    expect(ids(readyConversations([conv(100, 108, 115)], now, { rule: "reflection" }))).toEqual([[100, 108]]);
    expect(readyConversations([conv(115, 118)], now, { rule: "reflection" })).toEqual([]);
    expect(readyConversations([[]], now, { rule: "reflection" })).toEqual([]);
    const other = conv(100, 108, 115).map((m) => ({ ...m, channelId: "d" }));
    const decided = decideConversations([conv(100, 108, 115), other], now, { rule: "catchup", channelId: "d" });
    expect(decided.map((d) => [d.rule, d.read[0]?.channelId])).toEqual([["catchup", "d"]]);
  });

  it("says in the journal's words why a packet was read", () => {
    expect(readNote(["done", "full", "done"])).toBe("lu : 2 conversations finies, 1 qui remplit un paquet");
    expect(readNote(["long"])).toBe("lu : 1 conversation en attente depuis 1 h");
    expect(readNote(["catchup", "catchup"])).toBe("lu : 2 conversations lues pendant un rattrapage");
  });

  it("weighs a message as the analysis prompt does", () => {
    expect(messageTokens({ content: "" })).toBe(24);
    expect(messageTokens({ content: "x".repeat(5_000) })).toBe(224);
  });
});

describe("reflectionDue", () => {
  const tz = "Europe/Paris";
  it("runs once per local day after the given hour", () => {
    const evening = new Date("2026-07-01T21:05:00Z"); // 23:05 in Paris
    expect(localDayAndHour(evening, tz)).toEqual({ day: "2026-07-01", hour: 23 });
    expect(reflectionDue(new Date("2026-07-01T20:00:00Z"), null, tz, 23)).toBe(false);
    expect(reflectionDue(evening, null, tz, 23)).toBe(true);
    expect(reflectionDue(evening, new Date("2026-06-30T21:10:00Z"), tz, 23)).toBe(true);
    expect(reflectionDue(evening, new Date("2026-07-01T21:01:00Z"), tz, 23)).toBe(false);
  });
});

describe("dueReflection", () => {
  const tz = "Europe/Paris";
  const none = { midday: null, evening: null };
  it("runs the midday one between noon and the evening, then the evening one", () => {
    expect(dueReflection(new Date("2026-07-01T08:00:00Z"), none, tz)).toBeNull();
    expect(dueReflection(new Date("2026-07-01T10:30:00Z"), none, tz)).toBe("midday");
    const doneAtNoon = { midday: new Date("2026-07-01T10:31:00Z"), evening: null };
    expect(dueReflection(new Date("2026-07-01T15:00:00Z"), doneAtNoon, tz)).toBeNull();
    expect(dueReflection(new Date("2026-07-01T20:05:00Z"), doneAtNoon, tz)).toBe("evening");
  });
  it("never stacks the midday one after a late start", () => {
    const yesterday = { midday: new Date("2026-06-30T10:00:00Z"), evening: new Date("2026-06-30T20:00:00Z") };
    expect(dueReflection(new Date("2026-07-01T20:30:00Z"), yesterday, tz)).toBe("evening");
    const tonight = { ...yesterday, evening: new Date("2026-07-01T20:31:00Z") };
    expect(dueReflection(new Date("2026-07-01T21:00:00Z"), tonight, tz)).toBeNull();
  });
});

describe("nextVersionLabel", () => {
  it("counts in half steps, midday whole, evening ,5", () => {
    expect(nextVersionLabel(null, "evening")).toBe(1);
    expect(nextVersionLabel(4.5, "midday")).toBe(5);
    expect(nextVersionLabel(5, "evening")).toBe(5.5);
    expect(nextVersionLabel(4.5, "evening")).toBe(5.5);
    expect(nextVersionLabel(5.5, "other")).toBe(6);
    expect(formatVersionLabel(4.5)).toBe("4,5");
    expect(formatVersionLabel(5)).toBe("5");
  });
});

describe("withheldNote", () => {
  it("says how many and of what kind, never what they were", () => {
    expect(withheldNote(["password"])).toBe("1 info écartée pour sécurité : mot de passe");
    expect(withheldNote(["key", "bank", "key"])).toBe("3 infos écartées pour sécurité : clé, info bancaire");
  });
});
