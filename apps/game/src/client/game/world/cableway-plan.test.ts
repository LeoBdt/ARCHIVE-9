import { describe, expect, it } from "vitest";
import { CAB, LAMPS, LEVERS, LOOP, ROUND, SPEED, STATIONS, STRETCH, at, long, loop, pace, pull } from "./cableway-plan.js";

describe("the cable car", () => {
  it("brings every cabin level with both platforms, a hand's width away", () => {
    for (const s of STRETCH) {
      const [a, b] = s.names.map((n) => STATIONS[n as keyof typeof STATIONS]);
      expect(at(s, 0)[1]).toBe(a?.[2]);
      expect(at(s, 1)[1]).toBe(b?.[2]);
      expect(Number(at(s, 0)[0]) - CAB.l / 2 - Number(a?.[1])).toBeCloseTo(0.05, 5);
      expect(Number(b?.[0]) - Number(at(s, 1)[0]) - CAB.l / 2).toBeCloseTo(0.05, 5);
    }
  });

  it("never keeps anyone in a cabin for more than a quarter of a minute", () => {
    for (const s of STRETCH) {
      let t = 0;
      for (let u = 0; u < 1; t += 1 / 60) u += (pace(s, u, 1) / long(s)) * (1 / 60);
      expect(t).toBeLessThan(15);
      expect(t).toBeGreaterThan(long(s) / SPEED);
    }
  });

  it("has one answer to its three lamps, and not in fewer than three pulls", () => {
    const good = [];
    for (let n = 0; n < 8; n++) {
      let lamps: boolean[] = [...LAMPS];
      for (let i = 0; i < LEVERS.length; i++) if (n & (1 << i)) lamps = pull(lamps, i) as boolean[];
      if (lamps.every(Boolean)) good.push(n);
    }
    expect(good).toEqual([7]);
  });

  it("runs its small cabins round without a jump, out of reach of every platform", () => {
    let was = loop(0);
    for (let d = 0.25; d <= ROUND; d += 0.25) {
      const now = loop(d);
      expect(Math.hypot(Number(now[0]) - Number(was[0]), Number(now[1]) - Number(was[1]), Number(now[2]) - Number(was[2]))).toBeLessThan(0.3);
      was = now;
    }
    for (const [x0 = 0, x1 = 0, y = 0] of Object.values(STATIONS)) for (const x of [x0, x1]) {
      const line = LOOP.y0 + ((LOOP.y1 - LOOP.y0) * (x - LOOP.x0)) / (LOOP.x1 - LOOP.x0);
      expect(line - 2.6 - y).toBeGreaterThan(1.9 + 1.56 + 1);
    }
  });
});
