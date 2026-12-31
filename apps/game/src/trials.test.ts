import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { askedVariant, coverRule, readChoices, variantOf, view, type Trial } from "./client/trial/declare.ts";
import { readCovers, readTrials } from "./trials.ts";

const load = () => Promise.resolve(undefined);
const look = view("beau", { name: "Rendu", variants: { complet: "complet", leger: "léger" }, load });
const plain = view("ui", { name: "Interface", load });
const shy = view("nuit", { name: "Nuit", default: "off", load });

describe("what a trial declares", () => {
  it("is on by default, with its first variant", () => {
    expect(look).toEqual({ id: "beau", name: "Rendu", variants: [{ id: "complet", name: "complet" }, { id: "leger", name: "léger" }], default: "complet" });
    expect([plain.default, shy.default]).toEqual(["on", "off"]);
  });

  it("stops the build when it makes no sense", () => {
    const wrong: [string, Partial<Trial>][] = [
      ["Beau", {}],
      ["beau", { variants: { "a b": "x" } }],
      ["beau", { variants: { off: "x" } }],
      ["beau", { variants: { a: " " } }],
      ["beau", { variants: { a: "x" }, default: "on" }],
      ["beau", { name: "" }],
      ["beau", { about: " " }],
    ];
    for (const [id, part] of wrong) expect(() => view(id, { name: "Rendu", load, ...part }), JSON.stringify([id, part])).toThrow(`trial ${id}`);
  });

  it("may say what it changes", () => {
    expect(view("beau", { name: "Rendu", about: "La lumière.", load }).about).toBe("La lumière.");
    expect(look).not.toHaveProperty("about");
  });

  it("follows the owner's choice, and falls back on the default when it doesn't know it", () => {
    expect([undefined, "leger", "off", "gone", "on"].map((choice) => variantOf(look, choice))).toEqual(["complet", "leger", "off", "complet", "complet"]);
    expect([undefined, "on", "off", "leger"].map((choice) => variantOf(plain, choice))).toEqual(["on", "on", "off", "on"]);
    expect([undefined, "on", "gone"].map((choice) => variantOf(shy, choice))).toEqual(["off", "on", "off"]);
  });

  it("starts from the choices made for another version, and keeps only those it has", () => {
    const stored = readChoices('{"beau":"gone","ui":"leger","old":"on"}');
    expect([look, plain, shy].map((it) => [it.id, variantOf(it, stored[it.id])])).toEqual([["beau", "complet"], ["ui", "on"], ["nuit", "off"]]);
  });

  it("follows the address on the development server", () => {
    expect([null, "1", "leger", "off"].map((asked) => askedVariant(look, asked))).toEqual(["off", "complet", "leger", "off"]);
    expect([null, "2", "off"].map((asked) => askedVariant(shy, asked))).toEqual(["off", "on", "off"]);
  });

  it("reads what the site wrote, or nothing", () => {
    expect(readChoices('{"beau":"leger","ui":2}')).toEqual({ beau: "leger" });
    for (const text of [undefined, null, "", "{", "null", "3"]) expect(readChoices(text)).toEqual({});
  });
});

describe("what the first picture leaves out", () => {
  it("is what a trial that is on replaces, by default or by choice", () => {
    expect(coverRule(look, "#a > *")).toBe(`html:not([data-tried]):not(:has(meta[name="trial-choices"][content*='"beau":"off"'])) #a > *{visibility:hidden}`);
    expect(coverRule(shy, "#a")).toBe(`html:not([data-tried]):has(meta[name="trial-choices"][content*='"nuit":"']):not(:has(meta[name="trial-choices"][content*='"nuit":"off"'])) #a{visibility:hidden}`);
  });

  it("comes from the declarations: a trial that is gone hides nothing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "a9-trials-"));
    await writeFile(join(dir, "ui.ts"), 'export default { name: "Interface", load: () => {} };');
    expect(await readCovers(dir)).toBe("");
    await writeFile(join(dir, "ecran.ts"), 'export default { name: "Écran", covers: "#load > *", load: () => {} };');
    expect(await readCovers(dir)).toContain("#load > *{visibility:hidden}");
  });
});

describe("the list for the site", () => {
  it("is the files of the folder, each under its name", async () => {
    const dir = await mkdtemp(join(tmpdir(), "a9-trials-"));
    expect(await readTrials(join(dir, "none"))).toEqual([]);
    await writeFile(join(dir, "ui.ts"), 'export default { name: "Interface", load: () => import("./not-there.js") };');
    await writeFile(join(dir, "beau.ts"), 'export default { name: "Rendu", variants: { a: "A" }, load: () => import("./not-there.js") };');
    expect((await readTrials(dir)).map((it) => [it.id, it.default])).toEqual([["beau", "a"], ["ui", "on"]]);
    await writeFile(join(dir, "wrong.ts"), "export default {};");
    await expect(readTrials(dir)).rejects.toThrow("wrong.ts");
  });
});
