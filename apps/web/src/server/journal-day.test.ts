import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { printDay } from "./journal-day.fixture.ts";
import { buildJournal, journalList } from "./journal.ts";

describe("the journal of a busy day", () => {
  it("is the same, to the character, as before it was made faster", () => {
    const print = printDay(buildJournal, journalList);
    // The journal as it was before lot 30 (20/12) gave exactly this. A deliberate change of the journal updates it.
    expect({ length: print.length, sha256: createHash("sha256").update(print).digest("hex") }).toEqual({ length: 11_302_618, sha256: "692033d175e8cdb23dd38c223bcf245c63df466932bcf737309d06fe93303036" });
  });
});
