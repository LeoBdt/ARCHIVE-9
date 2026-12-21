import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { printDay } from "./journal-day.fixture.ts";
import { buildJournal, journalList } from "./journal.ts";

describe("the journal of a busy day", () => {
  it("is the same, to the character, as before it was made faster", () => {
    const print = printDay(buildJournal, journalList);
    // The journal as it was after lot 29 (21/12, fragments in detail) gave exactly this. A deliberate change of the journal updates it.
    expect({ length: print.length, sha256: createHash("sha256").update(print).digest("hex") }).toEqual({ length: 11_362_150, sha256: "34770b84c740c5429565e17b9b86926aee1fa6c26fa8f9e20f14ace6e6a083b2" });
  });
});
