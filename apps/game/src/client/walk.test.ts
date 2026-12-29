import { fromWire, toWire, type Pose } from "@archive-9/game-protocol/protocol";
import { RUN_SPEED, WALK_SPEED, WORLD } from "@archive-9/game-protocol/rules";
import { describe, expect, it } from "vitest";
import { Walker } from "./walk.ts";

const start: Pose = { x: 0, y: 0, z: 0, heading: 0, motion: "still" };
const wish = { ahead: 0, side: 0, run: false, jump: false };

describe("your own walk", () => {
  it("goes where the camera looks, at the walk's and the run's speed", () => {
    const me = new Walker(start);
    me.step({ ...wish, ahead: 1 }, 0, 1);
    expect(me.pose).toMatchObject({ z: -WALK_SPEED, motion: "walk" });
    me.put(start);
    me.step({ ...wish, ahead: 1, side: 1, run: true }, 0, 1);
    expect(Math.hypot(me.pose.x, me.pose.z)).toBeCloseTo(RUN_SPEED);
    expect(me.pose.motion).toBe("run");
  });

  it("jumps and lands, under the world's ceiling", () => {
    const me = new Walker(start);
    let top = 0;
    let frames = 0;
    do {
      me.step({ ...wish, jump: frames === 0 }, 0, 1 / 60);
      top = Math.max(top, me.pose.y);
      frames++;
    } while (me.pose.y > 0);
    expect(top).toBeGreaterThan(1);
    expect(top).toBeLessThan(WORLD.height);
    expect(frames / 60).toBeCloseTo(0.7, 1);
  });

  it("stays inside, once rounded too", () => {
    const me = new Walker(start);
    for (let i = 0; i < 300; i++) {
      me.step({ ...wish, ahead: 1, run: true }, 1 + i / 100, 0.1);
      const { x, z } = fromWire(toWire(me.pose));
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(WORLD.radius);
    }
  });
});
