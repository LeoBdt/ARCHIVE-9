import { beforeAll, describe, expect, it, vi } from "vitest";
import { WORLD } from "@archive-9/game-protocol/rules";
import { devWorld } from "../../dev/worlds.ts";
import { landAt as landing } from "../actors/physics.js";
import * as data from "../data/server-data.js";
import * as boot from "../engine/boot.js";
import { solid } from "../engine/three-setup.js";
import { CELLAR, PLAN, archiveLay, inCellar } from "./archive-plan.js";
import { CRYPT, groundAt as groundOf, inMoat, underCrypt } from "./land.js";
import { sewerSolids } from "./sewers-build.js";
import { SEW } from "./sewers-hook.js";
import { BAL, BALCONY, ROOMS, STAIR, stairAt, stairY } from "./sewers-plan.js";

type Box = [number, number, number, number];
const JUMP = 1.56;
const landAt = landing as (x: number, z: number, was: number, y: number, ground: boolean) => number;
const groundAt = groundOf as (x: number, z: number, y?: number) => number;
const below = (x: number, y: number, z: number) => (SEW.has as unknown as (p: object) => boolean)({ x, y, z });
/** The middle of every quarter of a square metre of a rectangle. */
function* spots([x0, z0, x1, z1]: Box) {
  for (let x = x0 + 0.25; x < x1; x += 0.5) for (let z = z0 + 0.25; z < z1; z += 0.5) yield [x, z] as const;
}
/** What was made to be walked down: the only way from one to the other. */
const openStair = (x: number, z: number) => stairAt(x, z) && x >= STAIR.sky;
const surface = (x: number, z: number) => ((inMoat as (x: number, z: number) => boolean)(x, z) ? -1.1 : 0);
const at = (x: number, y: number, z: number) => [x, y, z].map((n) => n.toFixed(2)).join(" ");

/** Falls from that high, one picture every `dt` seconds. */
function fall(x: number, z: number, from: number, dt: number): number {
  let y = from;
  for (let speed = 0, i = 0; i < 400; i++) {
    const was = y;
    speed += 26 * dt;
    y -= speed * dt;
    const floor = landAt(x, z, was, y, false);
    if (y <= floor) return floor;
  }
  return y;
}

describe("the ground and what is dug under it", () => {
  beforeAll(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    boot.init();
    const snapshot = devWorld("gros", Date.parse("2026-12-29T20:00:00.000Z"));
    if (!snapshot) throw new Error("no fixture");
    (data as { init: (snapshot: unknown) => void }).init(snapshot);
    archiveLay();
    sewerSolids(40);
    SEW.live = true;
  });

  it("keeps on the surface whoever walks, wades or jumps over the sewers", () => {
    const fell: string[] = [];
    let moat = 0;
    for (const [x, z] of spots([54, -48, 116, 38])) {
      if (openStair(x, z)) continue;
      const y = surface(x, z);
      if (y < 0) moat++;
      for (const feet of [y, y + 0.3, y + JUMP]) if (groundAt(x, z, feet) !== y) fell.push(at(x, feet, z));
      if (below(x, y, z)) fell.push(`${at(x, y, z)} counts as down there`);
    }
    expect(fell).toEqual([]);
    // The hideout is under the moat: that is where one fell.
    expect(moat).toBeGreaterThan(100);
  });

  it("keeps on the surface whoever walks over the archives' cellar, but in its stair", () => {
    const c = PLAN.cellar as { x0: number; z0: number; x1: number; z1: number; well: Box } | null;
    if (!c) throw new Error("this server has no cellar");
    const [a, b, d, e] = c.well;
    const over = [...spots([c.x0, c.z0, c.x1, c.z1])].filter(([x, z]) => !(x >= a && x < d && z >= b && z < e) && !underCrypt(x, z));
    expect(over.length).toBeGreaterThan(4000);
    expect(over.filter(([x, z]) => groundAt(x, z, 0) !== 0 || groundAt(x, z, JUMP) !== 0)).toEqual([]);
    expect(over.filter(([x, z]) => groundAt(x, z, CELLAR.FLOOR) !== CELLAR.FLOOR || groundAt(x, z, CELLAR.FLOOR + JUMP) !== CELLAR.FLOOR)).toEqual([]);
  });

  it("keeps below whoever jumps down there", () => {
    const popped: string[] = [];
    // The balcony hangs in the hall: a floor over a floor.
    const rooms = [...(Object.values(ROOMS) as [number, number, number, number, number][]), [...BALCONY, BAL] as [number, number, number, number, number]];
    for (const [x0, z0, x1, z1, level] of rooms)
      for (const [x, z] of spots([x0, z0, x1, z1])) {
        const floor = groundAt(x, z, level);
        for (const feet of [floor, floor + JUMP]) {
          const under = groundAt(x, z, feet);
          if (!(under <= -8) || !below(x, feet, z)) popped.push(at(x, feet, z));
        }
        // The game's server lets them stand there.
        if (floor < WORLD.bottom) popped.push(`${at(x, floor, z)} is refused by the server`);
      }
    for (const [x, z] of spots([STAIR.x0, STAIR.z0, STAIR.x1, STAIR.z1])) for (const up of [0, JUMP]) if (groundAt(x, z, stairY(x) + up) !== stairY(x)) popped.push(at(x, stairY(x) + up, z));
    expect(popped).toEqual([]);
  });

  it("stops a fall on the first floor met, however slow the pictures", () => {
    // A thin floor over the crypt, like the keep's.
    solid(-10, -0.3, -38, 20, 0.4, 24);
    const through: string[] = [];
    for (const dt of [1 / 60, 1 / 30, 1 / 20, 1 / 12, 0.1])
      for (const from of [1.6, 2, 5, 8, 12.6, 20, 40])
        for (const [x, z] of [[57, 0], [59, 3], [90, 10], [72, 10], [72, 34], [-30, -20], [-20, -36], [0, -20], [-6, -30]] as const) {
          if (inCellar(x, z)) expect(groundAt(x, z, 0)).toBe(0);
          const end = fall(x, z, from, dt);
          if (end < surface(x, z) - 0.3) through.push(`${at(x, from, z)} at ${String(Math.round(1 / dt))} a second: ${end.toFixed(1)}`);
        }
    expect(CRYPT.y).toBe(-5);
    expect(through).toEqual([]);
  });
});
