import { describe, expect, it } from "vitest";
import { drawerFit } from "./drawer-fit.js";

const fit = drawerFit as (n: number) => { cols: number; step: [number, number]; side: number };

describe("the workshop's cabinet of drawers", () => {
  it("shows every drawer inside its front, however many", () => {
    for (let n = 1; n <= 500; n++) {
      const { cols, step, side } = fit(n);
      // the first tile's corner is 0.06 m in and 0.08 m up on a front of 1.8 by 1 m
      expect(0.06 + (Math.min(n, cols) - 1) * step[0] + side).toBeLessThanOrEqual(1.8);
      expect(0.08 + (Math.ceil(n / cols) - 1) * step[1] + side).toBeLessThanOrEqual(1);
      expect(side).toBeLessThan(Math.min(...step));
      expect(side).toBeGreaterThan(0.03);
    }
  });

  it("keeps the first eight as they were drawn", () => {
    expect(fit(7)).toEqual({ cols: 4, step: [0.43, 0.46], side: 0.38 });
  });
});
