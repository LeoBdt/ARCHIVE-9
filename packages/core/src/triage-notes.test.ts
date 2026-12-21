import { describe, expect, it } from "vitest";
import { followUpDeclined, targetNotes } from "./triage-notes.ts";

describe("targetNotes", () => {
  it("says who the message is turned to", () => {
    expect(targetNotes(1, { followUpSeconds: null, repliesTo: null, mentions: [] })).toEqual([]);
    expect(targetNotes(2, { followUpSeconds: 20, repliesTo: null, mentions: ["Nico"] })).toEqual([
      expect.stringContaining("répondu 20 s plus tôt"),
      "La cible 2 mentionne Nico.",
    ]);
  });
});

describe("followUpDeclined", () => {
  it("names who was spoken to when the code knows it", () => {
    expect(followUpDeclined({ repliesTo: null, mentions: ["Nico"] }, "demande à Nico")).toBe("suite de notre échange, mais il parlait à Nico : demande à Nico");
    expect(followUpDeclined({ repliesTo: null, mentions: [] }, "simple rire")).toBe("suite de notre échange, mais pas pour moi : simple rire");
  });
});
