import { toWire, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { RUN_SPEED, WALK_SPEED } from "@archive-9/game-protocol/rules";
import { beforeAll, describe, expect, it } from "vitest";
import { World } from "../../../world.ts";
import { buildWorld } from "../../dev/no-browser.ts";
import { devWorld } from "../../dev/worlds.ts";
import { player as body } from "../actors/people.js";
import { moveP, PH, upDown } from "../actors/physics.js";
import { rng } from "../engine/boot.js";
import { CELLAR, PLAN } from "./archive-plan.js";
import { KU } from "./keep-rooms.js";

type Point = [x: number, y: number, z: number];
interface Cellar { sz0: number; sz1: number; foot: number; well: [number, number, number, number]; cut: [number, number, number, number]; x0: number; x1: number; z0: number; z1: number }

const player = () => body as unknown as { position: { x: number; y: number; z: number; set: (...at: Point) => void } };
const cellar = () => PLAN.cellar as unknown as Cellar;
/** A step is climbed up to this. */
const STEP = 0.36;
const TALL = 1.9;

function stand(at: Point) {
  player().position.set(...at);
  Object.assign(PH, { vy: 0, ground: true });
}

/** One frame, as the game plays it. Returns how much higher you got than a jump with a step at its end explains. */
function frame(dt: number, dx: number, dz: number, jump: boolean): number {
  (moveP as (dx: number, dz: number) => void)(dx * dt, dz * dt);
  const { y } = player().position;
  const vy = Math.max(PH.vy, 9);
  (upDown as (dt: number, jump: boolean) => number)(dt, jump);
  return player().position.y - y - STEP - vy * dt - 0.01;
}

/** Your head in the stone over the cellar, where the stair's well isn't. */
function inCeiling(): boolean {
  const { x, y, z } = player().position;
  const c = cellar();
  if (y >= -0.01 || x < c.x0 || x > c.x1 || z < c.z0 || z > c.z1) return false;
  if (x > c.cut[0] && x < c.cut[2] && z > c.cut[1] && z < c.cut[3]) return false;
  return y + TALL > CELLAR.TOP + 0.01;
}

describe("the stairs", () => {
  // The whole world, as a player gets it: its walls are what is tested.
  beforeAll(() => buildWorld(devWorld("ordinaire", Date.parse("2026-12-29T20:00:00.000Z"))), 180_000);

  it.each(["north", "south"])("of the archives can't be left through the ceiling, by jumping up along the %s railing", (side) => {
    const c = cellar();
    const wrong: string[] = [];
    for (let step = 2; step < CELLAR.STEPS - 1; step++)
      for (const dt of [1 / 60, 1 / 30, 1 / 10]) {
        const out = side === "north" ? -1 : 1;
        stand([CELLAR.XS + (step + 0.5) * CELLAR.RUN, CELLAR.FLOOR * ((step + 1) / CELLAR.STEPS) + 0.1, side === "north" ? c.sz0 + 0.5 : c.sz1 - 0.5]);
        // Onto the railing, then up along it, jumping all the way.
        for (let t = 0; t < 3; t += dt) {
          const rose = frame(dt, t < 0.5 ? 0 : -WALK_SPEED, out * (t < 0.5 ? 4 : 0.5), true);
          const { x, y, z } = player().position;
          if (rose > 0 || inCeiling()) {
            wrong.push(`step ${step}: ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`);
            break;
          }
        }
      }
    expect(wrong).toEqual([]);
  });

  const mid = () => (cellar().sz0 + cellar().sz1) / 2;
  it.each<[name: string, ends: () => [Point, Point]]>([
    ["the archives' cellar", () => [[cellar().foot + 0.5, CELLAR.FLOOR, mid()], [CELLAR.XS - 0.8, 0, mid()]]],
    ["the keep", () => [[7, 0, -37], [9.2, KU.y, -26]]],
    ["the crypt", () => [[14, -5, -32], [14, 0, -20]]],
    ["the lookout", () => [[49.2, 0, 29], [49.2, 12.6, 45]]],
    ["the balcony", () => [[11, 0, 42.2], [3, 5.5, 42.2]]],
  ])("of %s hold whoever runs and jumps all over them, and the server agrees with where they are", (_, ends) => {
    const r = rng(7);
    const [bottom, top] = ends();
    const wrong: string[] = [];
    let highest = -Infinity;
    for (let run = 0; run < 160; run++) {
      const [from, to] = run % 2 ? [bottom, top] : [top, bottom];
      const dt = [1 / 60, 1 / 30, 1 / 20, 1 / 10][run % 4] ?? 0.05;
      stand(from);
      const got: ServerMessage[] = [];
      const server = new World();
      const link = { send: (text: string) => got.push(JSON.parse(text) as ServerMessage), close: () => undefined };
      const ticket = server.enter({ id: "ticket", memberId: "1", name: "Someone", manyWindows: false, expiresAt: 0 }, link, 0);
      const said = (t: "move" | "warp", now: number) => {
        const { x, y, z } = player().position;
        server.receive(ticket, { t, n: 0, at: now, pose: toWire({ x, y, z, heading: 0, motion: "still" }) }, now);
      };
      said("warp", 0);
      let [dx, dz] = [0, 0];
      for (let t = 0; t < 10; t += dt) {
        const at = player().position;
        if (r() < dt * 2) {
          const [x, , z] = r() < 0.7 ? to : from;
          const way = Math.atan2(x - at.x, z - at.z) + (r() - 0.5) * 3;
          const speed = r() < 0.5 ? WALK_SPEED : RUN_SPEED;
          [dx, dz] = [Math.sin(way) * speed, Math.cos(way) * speed];
        }
        const rose = frame(dt, dx, dz, r() < dt * 3);
        said("move", (t + dt) * 1000);
        highest = Math.max(highest, at.y);
        const why = rose > 0 ? "thrown up" : inCeiling() ? "in the ceiling" : got.some((message) => message.t === "back") ? "sent back" : null;
        if (why) {
          wrong.push(`run ${run}, ${why}: ${at.x.toFixed(1)} ${at.y.toFixed(1)} ${at.z.toFixed(1)}`);
          break;
        }
      }
    }
    expect(wrong).toEqual([]);
    // They did go up.
    expect(highest).toBeGreaterThanOrEqual(top[1] - 0.01);
    // 160 runs of ten seconds: up to 4.5 s in CI, where the coverage is measured, and the default limit is 5.
  }, 20_000);
});
