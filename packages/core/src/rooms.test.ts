import { describe, expect, it } from "vitest";
import type { Pen } from "./pixels.ts";
import { HALL_W, paintRoom, ROOM_H, ROOM_W, type RoomState } from "./rooms.ts";
import { BANNER_H, BANNER_W, paintUnitBanner } from "./unit-banners.ts";
import { UNIT_IDS } from "./units.ts";

/** Fails on half a pixel, which a canvas would blur, and says how many pixels were left bare. */
function bare(width: number, height: number, draw: (pen: Pen) => void): number {
  const painted = new Set<number>();
  draw((x, y, w, h, color) => {
    if (![x, y, w, h].every(Number.isInteger) || w < 0 || h < 0 || !/^(#[\da-f]{6}|rgba\(.+\))$/i.test(color)) throw new Error(`bad fill: ${[x, y, w, h, color].join(" ")}`);
    for (let j = Math.max(0, y); j < Math.min(height, y + h); j++) for (let i = Math.max(0, x); i < Math.min(width, x + w); i++) painted.add(j * width + i);
  });
  return width * height - painted.size;
}

describe("the rooms", () => {
  it("are drawn in whole pixels, all over, in every state", () => {
    for (const id of UNIT_IDS)
      for (const state of ["work", "free", "cap", "off"] as RoomState[])
        for (const time of [0, 1_234.5]) expect(bare(id === 9 ? HALL_W : ROOM_W, ROOM_H, (pen) => { paintRoom(pen, id, state, time === 0, time); }), `${String(id)} ${state}`).toBe(0);
  });

  it("fill the Discord banners too", () => {
    for (const id of UNIT_IDS) if (id !== 9) expect(bare(BANNER_W, BANNER_H, (pen) => { paintUnitBanner(pen, id); }), String(id)).toBe(0);
  });
});
