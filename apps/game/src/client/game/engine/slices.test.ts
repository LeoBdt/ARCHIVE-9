import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildWorld } from "../../dev/no-browser.ts";
import { devWorld } from "../../dev/worlds.ts";
import { Vox } from "./three-setup.js";

// What a slow machine takes as well: not milliseconds, but the boxes laid between two places where the page may have its turn.
// A box costs 1 to 2 µs here, its faces and its tree's or its wall's own rules included up to 20: 2,500 of them are 50 ms at most, 200 on a machine four times slower.
const MOST = 2500;

describe("the world built in slices", () => {
  let most = 0, where = "", boxes = 0, last = 0;
  const shape = (Vox as { prototype: { box: (...a: unknown[]) => unknown } }).prototype, box = shape.box;
  beforeAll(async () => {
    shape.box = function (...a: unknown[]) { boxes++; return box.apply(this, a); };
    vi.spyOn(performance, "now").mockImplementation(() => {
      if (boxes - last > most) { most = boxes - last; where = new Error().stack ?? ""; }
      last = boxes;
      return boxes / 100;
    });
    await buildWorld(devWorld("gros", Date.parse("2026-12-29T20:00:00.000Z")));
  }, 120_000);
  afterAll(() => { shape.box = box; vi.restoreAllMocks(); });

  it("never holds the page for long", () => {
    expect(boxes).toBeGreaterThan(50_000);
    expect(most, where).toBeLessThan(MOST);
  });
});
