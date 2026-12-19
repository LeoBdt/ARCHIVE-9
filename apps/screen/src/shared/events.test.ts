import { describe, expect, it } from "vitest";
import { tidyLine } from "./events.ts";

describe("tidyLine", () => {
  it("says a tidy like the journal counts it", () => {
    expect(tidyLine({ removed: 10, moved: 11, rewritten: 4, drawers: 0 })).toBe("10 EN MOINS · 11 DÉPLACÉS · 4 RÉÉCRITS");
    expect(tidyLine({ removed: 0, moved: 1, rewritten: 0, drawers: 1 })).toBe("1 DÉPLACÉ · 1 TIROIR");
    expect(tidyLine({ removed: 0, moved: 0, rewritten: 0, drawers: 0 })).toBe("RIEN À CHANGER");
  });
});
