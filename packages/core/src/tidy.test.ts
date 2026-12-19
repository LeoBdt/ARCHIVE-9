import { describe, expect, it } from "vitest";
import { tallyTidy, tidyWords } from "./tidy.ts";

describe("a tidy's summary", () => {
  it("counts fragments really gone, not rows", () => {
    const t = tallyTidy([
      { op: "merge", status: "done", merged: 2 },
      { op: "delete", status: "applied", merged: 0 },
      { op: "delete", status: "planned", merged: 0 },
      { op: "move", status: "done", merged: 0 },
      { op: "move", status: "done", merged: 0 },
      { op: "rewrite", status: "done", merged: 0 },
      { op: "merge", status: "dismissed", merged: 4 },
    ]);
    expect(t).toMatchObject({ removed: 3, merges: 1, deletes: 1, moved: 2, rewritten: 1, waiting: 1, dismissed: 1, operations: 7 });
    expect(tidyWords(t)).toBe("3 fragments en moins, 2 changés de tiroir, 1 réécrit, 1 en attente d'un admin");
    expect(tidyWords(tallyTidy([]))).toBe("rien à changer");
  });

  it("counts the lines added to cards and taken off", () => {
    const t = tallyTidy([
      { op: "field_add", status: "done", merged: 0 },
      { op: "field_add", status: "applied", merged: 0 },
      { op: "field_remove", status: "done", merged: 0 },
    ]);
    expect(tidyWords(t)).toBe("2 lignes ajoutées aux cartes, 1 ligne retirée des cartes");
  });
});
