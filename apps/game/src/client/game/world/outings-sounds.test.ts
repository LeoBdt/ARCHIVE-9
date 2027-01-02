import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

describe("the recordings", () => {
  const files = (dir: string) => readdirSync(fileURLToPath(new URL(`../sound/${dir}/`, import.meta.url))).map((file) => file.slice(0, file.lastIndexOf(".")));
  const code = readFileSync(fileURLToPath(new URL("outings-sounds.js", import.meta.url)), "utf8");
  const places = files("places");

  it("all say where they come from, and keep their names apart from the game's own", () => {
    const told = code.slice(0, code.indexOf("*/"));
    for (const name of places) expect(told, name).toMatch(new RegExp(`\\b${name.replace(/-\d+$/, "")}\\b`));
    expect(places.filter((name) => files("files").includes(name))).toEqual([]);
  });

  it("are there for every sound a place plays", () => {
    const world = fileURLToPath(new URL(".", import.meta.url));
    const aliases = ["wood", "rung", "leaves", "wheel", "dock"];
    for (const file of ["ruins", "maze", "racecourse", "wreck", "observatory", "great-tree", "worms", "cableway", "sunken"]) {
      const text = readFileSync(`${world}${file}.js`, "utf8");
      for (const [, name = "", more = ""] of text.matchAll(/\b(?:play|tuned)\("([\w-]+)"( \+)?/g)) expect([...places, ...aliases].some((it) => (more ? it.startsWith(name) : it === name)), `${file}: ${name}`).toBe(true);
    }
  });
});
