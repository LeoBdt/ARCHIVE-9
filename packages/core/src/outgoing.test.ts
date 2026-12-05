import { describe, expect, it } from "vitest";
import { cleanOutgoing } from "./outgoing.ts";

describe("cleanOutgoing", () => {
  it.each([
    ["va sur archives.exemple.fr pour voir", "va sur https://archives.exemple.fr pour voir"],
    ["mon site : archives.exemple.fr/archives/123.", "mon site : https://archives.exemple.fr/archives/123."],
    ["déjà https://archives.exemple.fr ok", "déjà https://archives.exemple.fr ok"],
    ["github.com/LeoBdt, et voilà", "https://github.com/LeoBdt, et voilà"],
    ["écris à moi@exemple.fr", "écris à moi@exemple.fr"],
    ["ouvre index.ts et node.js", "ouvre index.ts et node.js"],
    ["<https://exemple.com>", "<https://exemple.com>"],
  ])("links: %s", (input, output) => {
    expect(cleanOutgoing(input)).toBe(output);
  });

  it("turns HTML into Discord markdown", () => {
    expect(cleanOutgoing("c'est <em>vraiment</em> <strong>grave</strong><br>non ?")).toBe("c'est *vraiment* **grave**\nnon ?");
    expect(cleanOutgoing('<a href="https://x.fr">ici</a> &amp; là')).toBe("ici (https://x.fr) & là");
  });

  it("leaves Discord tags and code alone", () => {
    expect(cleanOutgoing("<@123> regarde <#456> <t:1700000000:R> <:pizza:789>")).toBe("<@123> regarde <#456> <t:1700000000:R> <:pizza:789>");
    expect(cleanOutgoing("`archives.exemple.fr` et ```\n<em>x</em>\n```")).toBe("`archives.exemple.fr` et ```\n<em>x</em>\n```");
  });
  it("turns non-breaking hyphens into plain ones", () => {
    expect(cleanOutgoing("la bande\u2011son et le contre\u2011plan")).toBe("la bande-son et le contre-plan");
  });

  it.each([
    ["Bonne id\u00e9e \u2014 au deuxi\u00e8me visionnage tu verras tout.", "Bonne id\u00e9e, au deuxi\u00e8me visionnage tu verras tout."],
    ["Le rewatch \u2014 surtout l'\u00e9pisode 3 \u2014 c'est autre chose", "Le rewatch, surtout l'\u00e9pisode 3, c'est autre chose"],
    ["coll\u00e9\u2014comme \u00e7a et \u2013 l\u00e0", "coll\u00e9, comme \u00e7a et, l\u00e0"],
    ["quand tu veux\u00a0\u2014 mais pas avant", "quand tu veux, mais pas avant"],
    ["oui, \u2014 non", "oui, non"],
    ["Bon courage ! \u2014 tu me diras", "Bon courage ! tu me diras"],
    ["et puis \u2014", "et puis"],
    ["attends \u2014. Bon.", "attends. Bon."],
    ["(\u2014 enfin bref)", "(enfin bref)"],
    ["les \u00e9pisodes 3\u20135, de 2019 \u2013 2021", "les \u00e9pisodes 3-5, de 2019-2021"],
    ["il fait \u20135 dehors", "il fait -5 dehors"],
    ["\u2014 un\n\u2014 deux", "- un\n- deux"],
    ["ligne \u2014\nsuite", "ligne\nsuite"],
    ["un &mdash; deux", "un, deux"],
  ])("dashes: %s", (input, output) => {
    expect(cleanOutgoing(input)).toBe(output);
  });

  it("leaves dashes in code alone", () => {
    expect(cleanOutgoing("regarde `a \u2014 b` et\n```\nx \u2013 y\n```")).toBe("regarde `a \u2014 b` et\n```\nx \u2013 y\n```");
  });
});
