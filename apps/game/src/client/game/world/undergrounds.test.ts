import { beforeAll, describe, expect, it, vi } from "vitest";
import { devWorld } from "../../dev/worlds.ts";
import { landAt as landing } from "../actors/physics.js";
import * as data from "../data/server-data.js";
import * as boot from "../engine/boot.js";
import { solid } from "../engine/three-setup.js";
import { CELLAR, PLAN, archiveLay, inCellar } from "./archive-plan.js";
import { groundAt as groundOf, underCrypt } from "./land.js";

type Box = [number, number, number, number];
const JUMP = 1.56;
const landAt = landing as (x: number, z: number, was: number, y: number, ground: boolean) => number;
const groundAt = groundOf as (x: number, z: number, y?: number) => number;
/** The middle of every quarter of a square metre of a rectangle. */
function* spots([x0, z0, x1, z1]: Box) {
  for (let x = x0 + 0.25; x < x1; x += 0.5) for (let z = z0 + 0.25; z < z1; z += 0.5) yield [x, z] as const;
}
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
  });

  it("keeps on the surface whoever walks over the archives' cellar, but in its stair", () => {
    const c = PLAN.cellar as { x0: number; z0: number; x1: number; z1: number; well: Box } | null;
    if (!c) throw new Error("this server has no cellar");
    const [a, b, d, e] = c.well;
    const over = [...spots([c.x0, c.z0, c.x1, c.z1])].filter(([x, z]) => !(x >= a && x < d && z >= b && z < e) && !underCrypt(x, z));
    expect(over.length).toBeGreaterThan(4000);
    expect(over.filter(([x, z]) => groundAt(x, z, 0) !== 0 || groundAt(x, z, JUMP) !== 0)).toEqual([]);
    expect(over.filter(([x, z]) => groundAt(x, z, CELLAR.FLOOR) !== CELLAR.FLOOR)).toEqual([]);
  });

  it("stops a fall on the first floor met, however slow the pictures", () => {
    // A thin floor over the crypt, like the keep's.
    solid(-10, -0.3, -38, 20, 0.4, 24);
    expect(inCellar(-30, -20)).toBe(true);
    const through: string[] = [];
    for (const dt of [1 / 60, 1 / 30, 1 / 20, 1 / 12, 0.1])
      for (const from of [1.6, 2, 5, 8, 12.6, 20, 40])
        for (const [x, z] of [[-30, -20], [-20, -36], [0, -20], [-6, -30]] as const) {
          const end = fall(x, z, from, dt);
          if (end < -0.3) through.push(`${at(x, from, z)} at ${String(Math.round(1 / dt))} a second: ${end.toFixed(1)}`);
        }
    expect(through).toEqual([]);
  });
});
