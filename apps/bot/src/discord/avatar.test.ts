import { type UnitId } from "@archive-9/core";
import { describe, expect, it } from "vitest";
import { drawnPng, png, unitBannerPng } from "./avatar.ts";

describe("the units' banners", () => {
  it("draws with the shared pen, each pixel a square, and cuts what goes over the edge", () => {
    const drawn = drawnPng(4, 3, 2, (pen) => {
      pen(0, 0, 4, 3, "#111111");
      pen(-5, 1, 7, 9, "#ff4757");
      pen(3, -2, 5, 3, "#e9e9ee");
      pen(9, 0, 2, 2, "#ffffff");
      pen(0, -4, 4, 2, "#ffffff");
    });
    const expected = ["...w", "rr..", "rr.."];
    const colors: Record<string, [number, number, number]> = { ".": [17, 17, 17], r: [255, 71, 87], w: [233, 233, 238] };
    expect(drawn.equals(png(8, 6, (x, y) => colors[expected[y >> 1]?.[x >> 1] ?? "."] ?? [0, 0, 0]))).toBe(true);
  });

  it("gives each of the eight its own, twice Discord's 680×240", () => {
    const banners = ([1, 2, 3, 4, 5, 6, 7, 8] as UnitId[]).map(unitBannerPng);
    for (const banner of banners) expect([banner.readUInt32BE(16), banner.readUInt32BE(20)]).toEqual([1360, 480]);
    expect(new Set(banners.map((b) => b.toString("latin1"))).size).toBe(8);
  });
});
