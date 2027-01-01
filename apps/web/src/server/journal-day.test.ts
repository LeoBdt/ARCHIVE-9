import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { printDay } from "./journal-day.fixture.ts";
import { buildJournal, journalList } from "./journal.ts";

describe("the journal of a busy day", () => {
  it("is the same, to the character, as before it was made faster", () => {
    const print = printDay(buildJournal, journalList);
    // The journal since a decision someone may not read lost its reason (31/12) gives exactly this. A deliberate change of the journal updates it.
    expect({ length: print.length, sha256: createHash("sha256").update(print).digest("hex") }).toEqual({ length: 11_361_190, sha256: "d5844807f97daa4168882cead857df7e602dd3ad39f10308ee85f37a983b517d" });
  });
});
