import { describe, expect, it } from "vitest";
import { MAIN, between, length, nearest, pointAt, routeTo, type Spot } from "./route.ts";

const DOOR: Spot[] = [[0, 118], [13, 118], [13, 123]];

describe("the way on foot", () => {
  it("goes up the main road to the keep", () => {
    const way = routeTo([0, 175]);
    expect(way[0]).toEqual([0, 175]);
    expect(way.at(-1)).toEqual(MAIN.at(-1));
    expect(length(way)).toBeCloseTo(length(MAIN) - 29, 5);
  });

  it("leaves the main road at the right street, from either side of it", () => {
    expect(routeTo([1, 175], DOOR)).toEqual([[0, 175], [0, 118], [13, 118], [13, 123]]);
    expect(routeTo([0, 80], DOOR)).toEqual([[0, 80], [0, 118], [13, 118], [13, 123]]);
  });

  it("does not send back to the main road someone who is nearly there", () => {
    expect(routeTo([10, 118], DOOR)).toEqual([[10, 118], [13, 118], [13, 123]]);
  });

  it("finds a point and its direction along a way", () => {
    expect(pointAt(DOOR, 15)).toEqual({ spot: [13, 120], heading: 0 });
    expect(pointAt(DOOR, 5).heading).toBeCloseTo(Math.PI / 2);
    expect(pointAt(DOOR, 999).spot).toEqual([13, 123]);
    expect(nearest(DOOR, [20, 118])).toEqual({ spot: [13, 118], along: 13, off: 7 });
    expect(between(DOOR, 14, 5)).toEqual([[13, 119], [13, 118], [5, 118]]);
  });
});
