import { describe, expect, it } from "vitest";
import type { CardLine, CardValue, Dossier, Fact } from "../../api.ts";
import { busiestHours, fieldsAt, itemsAt } from "./model.ts";

const value = (v: string, from: string, to: string | null): CardValue => ({ value: v, note: null, refs: [], unsure: false, saidAt: from, validFrom: from, supersededAt: to, by: null, reason: null });

describe("the card at a date", () => {
  const city: CardLine = { key: "city", label: "Ville", periods: [], hidden: false, values: [value("Annecy", "2026-12-01T10:00:00Z", "2026-12-10T10:00:00Z"), value("Grenoble", "2026-12-10T10:00:00Z", null)] };
  const sport: CardLine = { key: "sport", label: "Sport", periods: [{ reason: "il grimpe chaque semaine", addedAt: "2026-12-05T10:00:00Z", removedAt: "2026-12-15T10:00:00Z" }], hidden: false, values: [value("Escalade", "2026-12-05T10:00:00Z", null)] };

  it("gives each value as it was that day, with the one before", () => {
    const [before] = fieldsAt([city], "2026-12-05");
    expect(before?.value?.value).toBe("Annecy");
    expect(before?.prev).toBeNull();
    const [after] = fieldsAt([city], "2026-12-12");
    expect(after?.value?.value).toBe("Grenoble");
    expect(after?.prev?.value).toBe("Annecy");
    expect(fieldsAt([city], "2026-11-20")[0]?.value).toBeNull();
  });

  it("shows a line only while ARCHIVE-9 had it on the card", () => {
    expect(fieldsAt([sport], "2026-12-01")).toEqual([]);
    expect(fieldsAt([sport], "2026-12-08")[0]?.added?.reason).toBe("il grimpe chaque semaine");
    expect(fieldsAt([sport], "2026-12-16")).toEqual([]);
    expect(fieldsAt([sport], null)).toEqual([]);
  });

  it("locks a hidden field the viewer can't read", () => {
    const [f] = fieldsAt([{ ...city, hidden: true, values: [] }], null);
    expect(f?.locked).toBe(true);
  });
});

describe("the fragments at a date", () => {
  const fact = (ref: string, createdAt: string): Fact => ({ id: ref, category: "identity", nature: "fact", confidence: 0.9, content: ref, reportedByName: null, source: null, sourceMessageId: null, ref, number: 1, createdAt, sources: 1, corrected: null });
  const data = {
    facts: [fact("AAAAAA", "2026-12-10T10:00:00Z")],
    past: [{ ref: "AAAAAA", category: "identity", nature: "fact" as const, confidence: 0.7, content: "old words", number: 1, createdAt: "2026-12-01T10:00:00Z", endedAt: "2026-12-10T10:00:00Z" }],
  } as unknown as Dossier;

  it("keeps the version that existed that day", () => {
    expect(itemsAt(data, [], null).map((i) => i.f.content)).toEqual(["AAAAAA"]);
    expect(itemsAt(data, [], "2026-12-05").map((i) => i.f.content)).toEqual(["old words"]);
    expect(itemsAt(data, [], "2026-12-11").map((i) => i.f.content)).toEqual(["AAAAAA"]);
    expect(itemsAt(data, [], "2026-11-30")).toEqual([]);
  });
});

describe("busiest hours", () => {
  it("finds the shortest stretch holding half the messages, past midnight too", () => {
    const row = Array.from({ length: 24 }, (_, h) => (h === 23 || h === 0 ? 10 : h === 12 ? 1 : 0));
    expect(busiestHours([row])).toEqual([23, 1]);
    expect(busiestHours([Array.from({ length: 24 }, () => 0)])).toBeNull();
  });
});
