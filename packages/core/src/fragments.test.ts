import { describe, expect, it } from "vitest";
import { deletedByLabel, newFragmentRef, parseFragmentRef, sourceFateNote, type FateOfSource } from "./fragments.ts";
import { isEmptySearch, meaningQuery, parseSearchQuery } from "./search.ts";

describe("fragment references", () => {
  it("draws six unambiguous characters", () => {
    const ref = newFragmentRef();
    expect(ref).toMatch(/^[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(newFragmentRef(() => new Uint8Array([0, 31, 32, 10, 18, 255]))).toBe("0Z0AJZ");
  });

  it("reads what people type", () => {
    expect(parseFragmentRef("#k7qx3m")).toBe("K7QX3M");
    expect(parseFragmentRef("k7-qx 3m")).toBe("K7QX3M");
    expect(parseFragmentRef("#0OIL11")).toBe("001111");
    expect(parseFragmentRef("#K7QX")).toBeNull();
    expect(parseFragmentRef("#K7QXUM")).toBeNull();
  });

  it("says who removed a fragment", () => {
    expect(deletedByLabel("archive-9", "1", "Léa")).toBe("mon rangement");
    expect(deletedByLabel("analysis", "1", "Léa")).toBe("mon analyse");
    expect(deletedByLabel("1", "1", "Léa")).toBe("Léa");
  });

  it("tells a removal, a merge and a correction apart, next to the message", () => {
    const base: FateOfSource = { ref: "K7QX3M", memberId: "1", memberName: "Léo", how: "removed", content: "A cassé le .env.", deletedBy: "1", byName: null, reason: "c'est faux", newContent: null, mergedInto: null, mergedContent: null };
    expect(sourceFateNote(base)).toBe("#K7QX3M (« A cassé le .env. ») retiré par Léo, raison : « c'est faux ». Ne le redis pas comme vrai.");
    expect(sourceFateNote({ ...base, byName: "Max" })).toBe("#K7QX3M (« A cassé le .env. ») retiré par Max (admin), raison : « c'est faux ». Ne le présente pas comme sûr.");
    expect(sourceFateNote({ ...base, deletedBy: "analysis", reason: "une blague" })).toContain("retiré par mon analyse, raison : « une blague ». Ne le présente pas comme sûr.");
    expect(sourceFateNote({ ...base, deletedBy: "mp-prives" })).toBe("#K7QX3M retiré avec /mp-prives : c'est privé, pas faux. N'en parle pas ailleurs.");
    expect(sourceFateNote({ ...base, how: "merged", deletedBy: "archive-9", reason: null, mergedInto: "AAAAA1", mergedContent: "A cassé puis réparé le .env." })).toBe("#K7QX3M (« A cassé le .env. ») fusionné dans #AAAAA1 (« A cassé puis réparé le .env. ») : rien de faux, l'info vit là.");
    expect(sourceFateNote({ ...base, how: "corrected", deletedBy: null, newContent: "A cassé le .env de test.", reason: "pas la prod" })).toBe("#K7QX3M (« A cassé le .env. ») corrigé par Léo : « A cassé le .env de test. », raison : « pas la prod ». C'est sa version qui compte.");
  });
});

describe("the search bar", () => {
  const now = new Date("2026-11-26T12:00:00Z");

  it("splits words, people, references, filters and phrases", () => {
    const q = parseSearchQuery('@léa pizza "pâtes maison" #k7qx3m F012 tiroir:jeux nature:blague type:messages après:20/11 avant:2026-11-25', now);
    expect(q).toMatchObject({ text: "pizza F012", phrases: ["pâtes maison"], people: ["léa"], refs: ["K7QX3M"], drawer: "jeux", nature: "probable_joke", kind: "messages" });
    expect(q.after?.toISOString()).toBe("2026-11-20T00:00:00.000Z");
    expect(q.before?.toISOString()).toBe("2026-11-25T00:00:00.000Z");
  });

  it("knows when there is nothing to look for", () => {
    expect(isEmptySearch(parseSearchQuery("   "))).toBe(true);
    expect(isEmptySearch(parseSearchQuery("type:skills"))).toBe(true);
    expect(isEmptySearch(parseSearchQuery("@tom"))).toBe(false);
  });

  it("only searches by meaning with words, among fragments", () => {
    expect(meaningQuery(parseSearchQuery('@léa pizza "pâtes maison" tiroir:cuisine'))).toBe("pizza pâtes maison");
    expect(meaningQuery(parseSearchQuery("pizza type:fragments"))).toBe("pizza");
    expect(meaningQuery(parseSearchQuery("pizza type:messages"))).toBeNull();
    expect(meaningQuery(parseSearchQuery("@tom #K7QX3M pizza"))).toBeNull();
    expect(meaningQuery(parseSearchQuery("#K7QX3M"))).toBeNull();
    expect(meaningQuery(parseSearchQuery("@tom nature:blague"))).toBeNull();
  });
});
