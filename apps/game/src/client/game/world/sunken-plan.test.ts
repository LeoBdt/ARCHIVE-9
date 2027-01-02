import { describe, expect, it } from "vitest";
import { BASIN, DAM, FLIGHT, HOUSES, LEVELS, NAVE, ROPE, SECONDS, WHEELS, stand } from "./sunken-plan.js";

type Spot = [number, number];
/** Everywhere one can walk to from a spot, by steps of a quarter of a metre: up 0.36 at most, down as far as one likes. */
function walk([fx, fz]: Spot, level: number): Set<string> {
  const key = (x: number, z: number) => `${x},${z}`;
  const seen = new Set([key(fx, fz)]);
  for (let row: Spot[] = [[fx, fz]]; row.length; ) {
    const next: Spot[] = [];
    for (const [x, z] of row) {
      const here = Number(stand(x, z, level));
      for (const [a, b] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]] as const) {
        const to: Spot = [x + a, z + b];
        const y = stand(...to, level);
        if (seen.has(key(...to)) || y === null || y > here + 0.36 || to[0] < 170 || to[1] < 38 || to[1] > 90) continue;
        seen.add(key(...to));
        next.push(to);
      }
    }
    row = next;
  }
  return seen;
}
const round = (x: number, z: number): Spot => [Math.round(x * 4) / 4, Math.round(z * 4) / 4];
const near = (seen: Set<string>, x: number, z: number) => [-1, -0.5, 0, 0.5, 1].some((a) => [-1, -0.5, 0, 0.5, 1].some((b) => seen.has(round(x + a, z + b).join(","))));
const wheel = (i: number) => round(Number(WHEELS[i]?.[0]), Number(WHEELS[i]?.[2]));

describe("the sunken village", () => {
  it("is reached from the kingdom by the flight on the dam", () => {
    const seen = walk([175, FLIGHT.z0 + FLIGHT.n * FLIGHT.run + 1], Number(LEVELS[0]));
    expect(near(seen, ...wheel(0))).toBe(true);
  });

  it("uncovers the next sluice each time the water goes down, then the bell", () => {
    for (const [i, to] of [wheel(1), wheel(2), round(ROPE[0] ?? 0, ROPE[2] ?? 0)].entries()) expect(near(walk(wheel(i), Number(LEVELS[i + 1])), ...to), `after sluice ${i + 1}`).toBe(true);
  });

  it("lets whoever swims there climb out again, whatever the level", () => {
    for (const level of LEVELS) {
      for (const from of [[184, 60], [206, 66], [219, 86], [195, 41], [182, 87]] as Spot[]) expect(near(walk(from, level), ...wheel(0)), `${from.join()} at ${level}`).toBe(true);
    }
  });

  it("keeps its walls apart: nobody is caught between two of them", () => {
    const all = [...HOUSES.map((h) => h.slice(0, 4).map(Number)), NAVE].map(([x0 = 0, z0 = 0, x1 = 0, z1 = 0]) => ({ x0, z0, x1, z1 }));
    const [x0 = 0, z0 = 0, x1 = 0, z1 = 0] = BASIN;
    for (const [i, a] of all.entries()) {
      for (const b of all.slice(i + 1)) expect(Math.max(b.x0 - a.x1, a.x0 - b.x1, b.z0 - a.z1, a.z0 - b.z1)).toBeGreaterThan(0.9);
      expect(a.x0 >= x0 && a.z0 >= z0 && a.x1 <= x1 && a.z1 <= z1).toBe(true);
    }
  });

  it("holds its water: the dam stands higher, and the last step leaves the ground dry", () => {
    expect(DAM.top).toBeGreaterThan(Number(LEVELS[0]));
    expect(LEVELS[3]).toBeLessThan(0);
    expect(SECONDS).toBeLessThan(8);
  });
});
