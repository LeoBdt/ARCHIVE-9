import { describe, expect, it } from "vitest";
import { DOSSIER_TIDY_SYSTEM, TIDY_MAX, tidyChunks } from "./tidy.ts";

const facts = (counts: Record<string, number>) => Object.entries(counts).flatMap(([category, n]) => Array.from({ length: n }, (_, i) => ({ id: `${category}-${String(i)}`, category })));

describe("tidyChunks", () => {
  it("keeps a small dossier whole", () => {
    expect(tidyChunks(facts({ games: 30, tastes: 20 }), 120)).toHaveLength(1);
  });

  it("splits a big one by drawer, every fragment once", () => {
    const all = facts({ games: 90, tastes: 60, other: 40 });
    const parts = tidyChunks(all, 120);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 120)).toBe(true);
    expect(parts.flat().map((f) => f.id).sort()).toEqual(all.map((f) => f.id).sort());
    // A drawer that fits stays in one part.
    expect(parts.filter((p) => p.some((f) => f.category === "tastes"))).toHaveLength(1);
  });

  it("cuts a drawer too big for one part", () => {
    const parts = tidyChunks(facts({ games: 250 }), 120);
    expect(parts.map((p) => p.length)).toEqual([120, 120, 10]);
  });
});

describe("tidy prompt", () => {
  it("says the caps the code applies", () => {
    expect(DOSSIER_TIDY_SYSTEM).toContain(`Au plus ${String(TIDY_MAX.moves)} déplacements`);
  });
});
