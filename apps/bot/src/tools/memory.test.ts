import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "./context.ts";

const db = vi.hoisted(() => ({
  searchArchives: vi.fn(() =>
    Promise.resolve({
      people: [],
      fragments: [
        { id: "f1", ref: "K7QX3M", rank: 2, memberName: "Tom", category: "other", categoryLabel: "Divers", nature: "fact", confidence: 0.8, content: "Fait ses pâtes.", createdAt: "2026-12-01T10:00:00Z", score: 0.4, similarity: null },
        { id: "f2", ref: "B30X09", rank: 1, memberName: "Léa", category: "other", categoryLabel: "Divers", nature: "fact", confidence: 0.7, content: "Mange italien.", createdAt: "2026-12-02T10:00:00Z", score: 0, similarity: 0.8123 },
      ],
      messages: [],
      dossiers: [],
      skills: [],
      journal: [],
      relations: [],
    }),
  ),
  vectorStoreReady: vi.fn(() => Promise.resolve(true)),
}));
const ai = vi.hoisted(() => ({ embedTexts: vi.fn(() => Promise.resolve({ vectors: [[0.1, 0.2]], usage: { task: "embedding" } })) }));
vi.mock("@archive-9/db", () => db);
vi.mock("@archive-9/ai", () => ai);

const { createMemoryTools, docSections, findSections } = await import("./memory.ts");
const opts = { toolCallId: "t", messages: [], context: {} };
const lastOptions = () => (db.searchArchives.mock.lastCall as unknown[] | undefined)?.[3];

function search(o: { embedding?: boolean } = {}) {
  const saveUsage = vi.fn(() => Promise.resolve());
  const ctx = {
    db: {},
    target: { author: { id: "1" } },
    timezone: "Europe/Paris",
    settings: { value: { channelDirectory: [{ id: "pub", isPublic: true }] } },
    saveUsage,
    embedding: o.embedding === false ? undefined : { model: "baai/bge-m3" },
  } as unknown as ToolContext;
  return { searchArchives: createMemoryTools(ctx).searchArchives, saveUsage };
}

describe("searchArchives", () => {
  it("searches words and meaning together by default, with the score of what meaning found", async () => {
    const { searchArchives, saveUsage } = search();
    const out = (await searchArchives.execute({ query: "@léa pizza tiroir:cuisine" }, opts)) as { byMeaning: boolean; fragments: { id: string; meaning?: number }[] };
    expect(ai.embedTexts).toHaveBeenLastCalledWith({ model: "baai/bge-m3" }, ["pizza"]);
    expect(saveUsage).toHaveBeenCalledOnce();
    expect(lastOptions()).toMatchObject({ mode: "both", vector: [0.1, 0.2], minSimilarity: 0.55 });
    expect(out.byMeaning).toBe(true);
    expect(out.fragments.map((f) => [f.id, f.meaning])).toEqual([
      ["#K7QX3M", undefined],
      ["#B30X09", 0.81],
    ]);
  });

  it("embeds nothing by words only, or when meaning can't help", async () => {
    ai.embedTexts.mockClear();
    await search().searchArchives.execute({ query: "pizza", mode: "text" }, opts);
    await search().searchArchives.execute({ query: "pizza type:messages" }, opts);
    await search().searchArchives.execute({ query: "@tom F002" }, opts);
    expect(ai.embedTexts).not.toHaveBeenCalled();
    expect(lastOptions()).toMatchObject({ mode: "both", vector: null });
  });

  it("refuses meaning only when it can't run", async () => {
    expect(await search().searchArchives.execute({ query: "#K7QX3M", mode: "vector" }, opts)).toMatchObject({ ok: false });
    expect(await search().searchArchives.execute({ query: "pizza type:skills", mode: "vector" }, opts)).toMatchObject({ ok: false });
    expect(await search({ embedding: false }).searchArchives.execute({ query: "pizza", mode: "vector" }, opts)).toMatchObject({ ok: false });
    const out = await search().searchArchives.execute({ query: "pizza", mode: "vector" }, opts);
    expect(out).toMatchObject({ ok: true, byMeaning: true });
    expect(lastOptions()).toMatchObject({ mode: "vector", minSimilarity: 0.4 });
  });
});

describe("its own documentation", () => {
  const doc = "# Architecture\n\n## Learning\n\nThe analysis reads conversations.\n\n### Reflection\n\nTwice a day.\n\n```mermaid\nflowchart\n```\n\n## Site\n\nPages.";

  it("cuts the doc by heading and drops diagrams", () => {
    const sections = docSections(doc);
    expect(sections.map((s) => s.title)).toEqual(["Learning", "Reflection", "Site"]);
    expect(sections[1]?.body).toBe("Twice a day.");
  });

  it("finds the sections about a topic", () => {
    expect(findSections(docSections(doc), "reflection").map((s) => s.title)).toEqual(["Reflection"]);
    expect(findSections(docSections(doc), "?")).toEqual([]);
  });
});
