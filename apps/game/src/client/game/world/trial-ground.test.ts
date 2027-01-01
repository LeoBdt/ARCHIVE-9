import { beforeAll, describe, expect, it, vi } from "vitest";
import { WORLD } from "@archive-9/game-protocol/rules";
import { devWorld } from "../../dev/worlds.ts";
import * as data from "../data/server-data.js";
import * as boot from "../engine/boot.js";
import { inCellar, underCellar, archiveLay } from "./archive-plan.js";
import { EDGE } from "./edge.js";
import { groundAt as groundOf, underCrypt } from "./land.js";
import { BED, FL, WELL_ROOM } from "./well-room.js";

const groundAt = groundOf as (x: number, z: number, y?: number) => number;
const under = (x: number, z: number) => (underCellar as (x: number, z: number, y: number) => boolean)(x, z, -7) || (inCellar as (x: number, z: number) => boolean)(x, z) || (underCrypt as (x: number, z: number) => boolean)(x, z);

describe("what is dug under the kingdom, and where it closes", () => {
  beforeAll(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    boot.init();
    const snapshot = devWorld("gros", Date.parse("2026-12-29T20:00:00.000Z"));
    if (!snapshot) throw new Error("no fixture");
    (data as { init: (snapshot: unknown) => void }).init(snapshot);
    archiveLay();
  });

  it("puts the well's room under the court, clear of the crypt and of the largest cellar", () => {
    const { at, r } = WELL_ROOM as { at: { x: number; z: number }; r: number };
    let floor = 0;
    for (let x = at.x - r - 1; x < at.x + r + 1; x += 0.5) {
      for (let z = at.z - r - 4; z < at.z + r + 1; z += 0.5) {
        const down = groundAt(x, z, FL + 0.5);
        if (down > FL + 0.5) continue;
        floor++;
        expect(under(x, z)).toBe(false);
        expect(down).toBeGreaterThanOrEqual(BED);
        // Up in the court the ground has not moved, but in the well itself.
        if (Math.abs(x) > 1.2 || Math.abs(z - 12) > 1.2) expect(groundAt(x, z, 0)).toBeGreaterThanOrEqual(0);
      }
    }
    expect(floor).toBeGreaterThan(500);
    expect(BED).toBeGreaterThan(WORLD.bottom);
  });

  it("closes the kingdom inside what the server accepts", () => {
    expect((EDGE).face).toBeLessThan(WORLD.radius);
  });
});
