import { describe, expect, it } from "vitest";
import { buildDossierTidyPrompt, checkDossierTidy, DOSSIER_TIDY_SYSTEM, fragmentTokens, TIDY_MAX, tidyChunks, type DossierTidyInput, type TidyFact } from "./tidy.ts";

// 50 characters: 40 estimated tokens a fragment, so 4,800 tokens hold 120 of them.
const facts = (counts: Record<string, number>) =>
  Object.entries(counts).flatMap(([category, n]) => Array.from({ length: n }, (_, i) => ({ id: `${category}-${String(i)}`, category, content: "x".repeat(50) })));
const MAX = 4_800;

describe("tidyChunks", () => {
  it("weighs a fragment by its text", () => {
    expect(fragmentTokens({ content: "x".repeat(50) })).toBe(40);
  });

  it("keeps a small dossier whole", () => {
    expect(tidyChunks(facts({ games: 30, tastes: 20 }), [], MAX)).toHaveLength(1);
  });

  it("splits a big one by drawer, every fragment once", () => {
    const all = facts({ games: 90, tastes: 60, other: 40 });
    const parts = tidyChunks(all, [], MAX);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 120)).toBe(true);
    expect(parts.flat().map((f) => f.id).sort()).toEqual(all.map((f) => f.id).sort());
    // A drawer that fits stays in one part.
    expect(parts.filter((p) => p.some((f) => f.category === "tastes"))).toHaveLength(1);
  });

  it("cuts a drawer too big for one part", () => {
    const parts = tidyChunks(facts({ games: 250 }), [], MAX);
    expect(parts.map((p) => p.length)).toEqual([120, 120, 10]);
  });

  it("keeps lookalikes together, even across drawers", () => {
    const all = facts({ games: 150, tastes: 100 });
    const pairs: [string, string][] = [["games-0", "games-149"], ["games-149", "tastes-99"], ["tastes-0", "tastes-50"]];
    const parts = tidyChunks(all, pairs, MAX);
    const partOf = (id: string) => parts.findIndex((p) => p.some((f) => f.id === id));
    expect(partOf("games-0")).toBe(partOf("games-149"));
    expect(partOf("games-0")).toBe(partOf("tastes-99"));
    expect(partOf("tastes-0")).toBe(partOf("tastes-50"));
    expect(parts.flat()).toHaveLength(250);
  });
});

describe("tidy prompt", () => {
  it("says the caps the code applies", () => {
    expect(DOSSIER_TIDY_SYSTEM).toContain(`Au plus ${String(TIDY_MAX.moves)} déplacements`);
  });
});

describe("a dossier in parts", () => {
  const fact = (rank: number, category = "games"): TidyFact => ({ id: `id${String(rank)}`, ref: `R0000${String(rank)}`, number: rank, category, nature: "fact", confidence: 0.8, content: `Info ${String(rank)}`, sources: 1, reportedByName: null, createdAt: new Date("2026-12-01") });
  const input = (others: TidyFact[]): DossierTidyInput => ({
    name: "Tom",
    isServer: false,
    summary: null,
    facts: [fact(1), fact(2)],
    others,
    drawers: [{ key: "games", label: "Jeux", personal: false, count: 3 }, { key: "tastes", label: "Goûts", personal: false, count: 0 }],
    room: 0,
    lookalikes: [],
    timezone: "Europe/Paris",
  });

  it("starts with the whole dossier, the same for every part", () => {
    const one = buildDossierTidyPrompt(input([fact(3)]));
    const other = buildDossierTidyPrompt({ ...input([fact(1), fact(2)]), facts: [fact(3)] });
    const head = (p: string) => p.slice(0, p.indexOf("## Ce passage"));
    expect(head(one)).toBe(head(other));
    expect(head(one)).toContain("#R00003 · games · Info 3");
  });

  it("lets a merge absorb a fragment from another part, and nothing else reach it", () => {
    const plan = checkDossierTidy(
      {
        merges: [{ keep: "#R00001", remove: ["#R00003"], content: null, why: "même info" }],
        deletes: [{ ref: "#R00003", kind: "vide", by: null, why: "bruit" }],
        rewrites: [{ ref: "#R00004", content: "Autre", why: "mieux" }],
        moves: [{ ref: "#R00002", to: "tastes", why: "goût" }],
        drawers: [],
        lines: [],
        dropLines: [],
      },
      input([fact(3), fact(4)]),
    );
    expect(plan.merges).toEqual([{ keepId: "id1", removeIds: ["id3"], content: null, why: "même info" }]);
    expect(plan.deletes).toEqual([]);
    expect(plan.rewrites).toEqual([]);
    expect(plan.moves).toEqual([{ factId: "id2", to: "tastes", why: "goût" }]);
  });

  it("keeps the short prompt for a dossier in one part", () => {
    expect(buildDossierTidyPrompt(input([]))).not.toContain("Tout le dossier");
  });

  it("deletes a replaced fragment only for a newer one that stays", () => {
    const old = { ...fact(1), createdAt: new Date("2026-11-01") };
    const plan = (by: string | null, extra: { ref: string; kind: "vide"; by: null; why: string }[] = []) =>
      checkDossierTidy({ merges: [], rewrites: [], moves: [], drawers: [], lines: [], dropLines: [], deletes: [{ ref: "#R00001", kind: "dépassé", by, why: "dit plus tard" }, ...extra] }, { ...input([fact(3)]), facts: [old, fact(2)] }).deletes.map((d) => d.factId);
    expect(plan("#R00003")).toEqual(["id1"]);
    expect(plan(null)).toEqual([]);
    expect(plan("#R00001")).toEqual([]);
    expect(plan("#R00002", [{ ref: "#R00002", kind: "vide", by: null, why: "vide" }])).toEqual(["id2"]);
    const older = checkDossierTidy({ merges: [], rewrites: [], moves: [], drawers: [], lines: [], dropLines: [], deletes: [{ ref: "#R00002", kind: "dépassé", by: "#R00001", why: "x" }] }, { ...input([]), facts: [old, fact(2)] });
    expect(older.deletes).toEqual([]);
  });
});

describe("lines of the card", () => {
  const fact = (rank: number, at = "2026-12-01"): TidyFact => ({ id: `id${String(rank)}`, ref: `R0000${String(rank)}`, number: rank, category: "habits", nature: "fact", confidence: 0.8, content: `Info ${String(rank)}`, sources: 1, reportedByName: null, createdAt: new Date(at) });
  const input: DossierTidyInput = {
    name: "Nico",
    isServer: false,
    summary: null,
    facts: [fact(1), fact(2, "2026-12-05")],
    others: [fact(3)],
    drawers: [],
    room: 0,
    lookalikes: [],
    timezone: "Europe/Paris",
    lines: [{ key: "steam", label: "Pseudo Steam", value: "BaronNico" }],
    fields: [{ label: "Prénom", value: "Nicolas" }],
    serverLines: [{ label: "Sport", people: 3 }],
  };
  const plan = (lines: { label: string; value: string; refs: string[]; why: string }[], dropLines: { label: string; why: string }[] = []) => checkDossierTidy({ moves: [], rewrites: [], merges: [], deletes: [], drawers: [], lines, dropLines }, input);

  it("shows the card and the server's names", () => {
    const prompt = buildDossierTidyPrompt(input);
    expect(prompt).toContain("- Prénom : Nicolas");
    expect(prompt).toContain("- Pseudo Steam : BaronNico");
    expect(prompt).toContain("Sport (3)");
    expect(DOSSIER_TIDY_SYSTEM).toContain("le nom du doudou");
  });

  it("takes a line from one fragment, anywhere in the dossier, with the server's spelling", () => {
    const checked = plan([{ label: "  sport ", value: "Escalade", refs: ["#R00003", "#R00002", "#nope"], why: "régulier" }]);
    expect(checked.lines).toEqual([{ label: "Sport", value: "Escalade", refs: ["R00003", "R00002"], saidAt: new Date("2026-12-05"), why: "régulier" }]);
  });

  it("refuses a base field, a line it has, one without a fragment, a name too long", () => {
    const checked = plan([
      { label: "Âge", value: "24", refs: ["#R00001"], why: "x" },
      { label: "pseudo steam", value: "Baron", refs: ["#R00001"], why: "x" },
      { label: "Système", value: "Arch Linux", refs: [], why: "x" },
      { label: "x".repeat(40), value: "y", refs: ["#R00001"], why: "x" },
      { label: "Système", value: "Arch Linux", refs: ["#R00001"], why: "un choix qui le représente" },
      { label: "systeme", value: "Arch", refs: ["#R00001"], why: "deux fois" },
    ]);
    expect(checked.lines.map((l) => l.label)).toEqual(["Système"]);
  });

  it("drops only a line the card has", () => {
    expect(plan([], [{ label: "Pseudo steam", why: "plus vrai" }, { label: "Sport", why: "x" }]).dropLines).toEqual([{ key: "steam", why: "plus vrai" }]);
  });

  it("adds nothing to the server's own dossier", () => {
    expect(checkDossierTidy({ moves: [], rewrites: [], merges: [], deletes: [], drawers: [], lines: [{ label: "Sport", value: "x", refs: ["#R00001"], why: "x" }], dropLines: [] }, { ...input, isServer: true }).lines).toEqual([]);
  });
});
