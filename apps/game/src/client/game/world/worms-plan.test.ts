import { WALK_SPEED } from "@archive-9/game-protocol/rules";
import { describe, expect, it } from "vitest";
import { CELLS, MOUTH, NESTS, SLEEP, STONES, cellAt, holds } from "./worms-plan.js";

const inside = (x: number, z: number) => cellAt(x, z) !== null;

/** How far one walks from a point to each cell of half a metre, never closer than 0.5 m to the rock. */
function walk([fx, fz]: number[]): Map<string, number> {
  const key = (x: number, z: number) => `${x},${z}`;
  const free = (x: number, z: number) => [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([a = 0, b = 0]) => inside(x + a, z + b));
  const from: [number, number] = [Math.round((fx ?? 0) * 2) / 2, Math.round((fz ?? 0) * 2) / 2];
  const far = new Map([[key(...from), 0]]);
  for (let row = [from]; row.length; ) {
    const next: [number, number][] = [];
    for (const [x, z] of row) {
      for (const [a, b] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) {
        if (far.has(key(x + a, z + b)) || !free(x + a, z + b)) continue;
        far.set(key(x + a, z + b), (far.get(key(x, z)) ?? 0) + 0.5);
        next.push([x + a, z + b]);
      }
    }
    row = next;
  }
  return far;
}
/** Where one stands to touch a nest. */
const before = ({ at, out }: (typeof NESTS)[number]) => [Number(at[0]) + Number(out[0]), Number(at[1]) + Number(out[1])];
const reach = (far: Map<string, number>, to: number[]) => far.get(to.map((n) => Math.round(n * 2) / 2).join(",")) ?? Infinity;

describe("the cave of the glow-worms", () => {
  it("is one piece: every cell is reached from its mouth", () => {
    const far = walk([Number(MOUTH[0]) - 1, Number(MOUTH[1])]);
    for (const [x, z] of CELLS) expect(reach(far, [Number(x) + 2, Number(z) + 2]), `${x} ${z}`).toBeLessThan(Infinity);
  });

  it("gives at least four times the walk from a nest to the next before it sleeps again", () => {
    for (const nest of NESTS) {
      const far = walk(before(nest));
      for (const n of nest.next) {
        const to = NESTS[n];
        if (!to) throw new Error(`no nest ${n}`);
        expect((reach(far, before(to)) / WALK_SPEED) * 4, `${nest.at.join()} to ${n}`).toBeLessThanOrEqual(SLEEP);
      }
    }
  });

  it("has every nest on a wall, looking at open air", () => {
    for (const { at: [x = 0, z = 0], out: [a = 0, b = 0] } of NESTS) {
      expect(inside(x + a, z + b)).toBe(true);
      expect(inside(x - a, z - b)).toBe(false);
    }
  });

  it("keeps all of them awake once all are, whatever the order", () => {
    const all = NESTS.map(() => true);
    for (let i = 0; i < NESTS.length; i++) expect(holds(all, i)).toBe(true);
    expect(holds(NESTS.map((_, i) => i === 1), 1)).toBe(false);
  });

  it("crosses the water by stones less than a stride apart", () => {
    for (let i = 1; i < STONES.length; i++) {
      const [a, b] = [STONES[i - 1], STONES[i]];
      expect(Math.hypot(Number(a?.[0]) - Number(b?.[0]), Number(a?.[1]) - Number(b?.[1]))).toBeLessThan(1.8);
    }
  });
});
