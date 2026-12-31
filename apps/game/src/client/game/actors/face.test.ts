import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildWorld } from "../../dev/no-browser.ts";
import { devWorld } from "../../dev/worlds.ts";
import { GRAIN } from "./figures-grain.js";
import { skinV2, wearFigure } from "./wear-figure.js";

interface Cell {
  tag: string;
  gone?: boolean;
  g: Record<string, unknown>;
}
interface Drawn {
  userData: { grain?: { parts: { cells: Cell[] }[] } };
}

const LOOK = { skin: "#c68863", hair: { color: "#1a1a20", shape: "short", part: 1 }, top: { color: "#2a3450", style: "braces" } };

// The flat eyes and mouth leave for the drawn ones: brows, eyes with their white, cheeks.
describe("a face", () => {
  let onPage: <R>(run: () => R) => R;
  beforeAll(async () => {
    ({ onPage } = await buildWorld(devWorld("vide")));
  }, 120_000);
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const drawn = (skin: unknown) =>
    onPage(() => {
      const figure = wearFigure(skin) as unknown as Drawn;
      (GRAIN as unknown as { print: (figure: Drawn) => void }).print(figure);
      return figure.userData.grain?.parts.flatMap((part) => part.cells) ?? [];
    });

  it("is as detailed for the character read from a picture as for any other", () => {
    const read = drawn({ ...LOOK, v: 1, kind: "human", glasses: false, beard: false });
    const flat = read.filter((cell) => cell.tag === "face");
    expect(flat.length).toBeGreaterThan(0);
    expect(flat.every((cell) => cell.gone)).toBe(true);
    expect(read.map((cell) => Object.keys(cell.g))).toEqual(drawn(LOOK).map((cell) => Object.keys(cell.g)));
  });

  it("keeps the kind of those who aren't people", () => {
    expect(skinV2({ kind: "bot" })).toMatchObject({ kind: "bot" });
    expect(skinV2({ kind: "human" })).not.toHaveProperty("kind");
  });
});
