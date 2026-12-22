import { describe, expect, it } from "vitest";
import { newWebUses, webSourcesLine } from "./web-sources.ts";

describe("webSourcesLine", () => {
  it("is empty without the web", () => {
    expect(webSourcesLine(newWebUses(), "salut")).toBeNull();
  });

  it("names a page it read", () => {
    const uses = { ...newWebUses(), count: 1, pages: [{ url: "https://www.exemple.fr/patch-3-2", title: "Patch 3.2" }] };
    expect(webSourcesLine(uses, "Le 16 décembre.")).toBe("-# source : [exemple.fr](<https://www.exemple.fr/patch-3-2>)");
  });

  it("keeps search results the reply names, and only those", () => {
    const uses = {
      ...newWebUses(),
      count: 1,
      queries: ["patch 3.2"],
      results: [
        { url: "https://patchnotes.exemple.gg/3-2", title: "Notes" },
        { url: "https://reddit.com/r/x", title: "Rumeur" },
      ],
    };
    expect(webSourcesLine(uses, "D'après patchnotes.exemple.gg, le 16.")).toBe("-# source : [patchnotes.exemple.gg](<https://patchnotes.exemple.gg/3-2>)");
  });

  it("doesn't say again a site the reply already links to", () => {
    const results = [{ url: "https://lescarnetsdigor.fr/narbonne", title: "" }, { url: "https://www.nomads-travel-guide.com/narbonne", title: "" }];
    const uses = { ...newWebUses(), count: 1, queries: ["narbonne"], results };
    expect(webSourcesLine(uses, "En -118.\nsource : https://lescarnetsdigor.fr/ / https://nomads-travel-guide.com/")).toBeNull();
    expect(webSourcesLine(uses, "En -118, d'après https://lescarnetsdigor.fr/ et nomads-travel-guide.com.")).toBe("-# source : [nomads-travel-guide.com](<https://www.nomads-travel-guide.com/narbonne>)");
  });

  it("gives the query when no result is cited", () => {
    const uses = { ...newWebUses(), count: 1, queries: ["patch 3.2"], results: [{ url: "https://a.fr/x", title: "" }] };
    expect(webSourcesLine(uses, "Rien trouvé de sûr.")).toBe("-# recherche web : « patch 3.2 »");
  });

  it("stops at three links", () => {
    const pages = ["https://a.fr/1", "https://b.fr/1", "https://c.fr/1", "https://d.fr/1"].map((url) => ({ url, title: "" }));
    expect(webSourcesLine({ ...newWebUses(), count: 4, pages }, "")).toBe("-# sources : [a.fr](<https://a.fr/1>) · [b.fr](<https://b.fr/1>) · [c.fr](<https://c.fr/1>) et 1 autre");
  });
});
