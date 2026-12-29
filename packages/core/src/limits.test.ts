import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIMITS, limitsMarkdown, limitsView, limitValue } from "./limits.ts";

const ROOT = new URL("../../../", import.meta.url);
const DOC = new URL("docs/limits.md", ROOT);

describe("limits", () => {
  it("each limit still reads as its code says", () => {
    const missing = LIMITS.filter((l) => !readFileSync(new URL(l.where.file, ROOT), "utf8").includes(l.where.code)).map((l) => `${l.id}: "${l.where.code}" not in ${l.where.file}`);
    expect(missing).toEqual([]);
  });

  it("has one entry per id", () => {
    expect(new Set(LIMITS.map((l) => l.id)).size).toBe(LIMITS.length);
  });

  it("writes values the French and the English way", () => {
    const byId = (id: string) => {
      const limit = LIMITS.find((l) => l.id === id);
      if (!limit) throw new Error(id);
      return limit;
    };
    const code = byId("code-read");
    expect(limitValue(code, "fr")).toBe("200\u00a0lignes / 12\u00a0000\u00a0car.");
    expect(limitValue(code, "en")).toBe("200\u00a0lines / 12,000\u00a0characters");
    expect(limitValue(byId("budget-web"), "fr")).toBe("0,25\u00a0$");
  });

  it("keeps the game out of the site while it is closed", () => {
    expect(JSON.stringify(limitsView())).not.toMatch(/"game|Jeu"/);
  });

  // UPDATE_LIMITS_DOC=1 pnpm test limits rewrites the page after a change.
  it("matches docs/limits.md", () => {
    if (process.env.UPDATE_LIMITS_DOC) writeFileSync(DOC, limitsMarkdown());
    expect(readFileSync(DOC, "utf8"), "docs/limits.md is out of date: UPDATE_LIMITS_DOC=1 pnpm test limits").toBe(limitsMarkdown());
  });

  it("keeps each section short enough for howIWork to read whole", () => {
    const sections = limitsMarkdown().split(/^## /m).slice(1);
    for (const section of sections) expect(section.length, section.split("\n")[0]).toBeLessThan(2_500);
  });
});
