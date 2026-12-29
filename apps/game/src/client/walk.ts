import type { Pose } from "@archive-9/game-protocol/protocol";
import { GRAVITY, JUMP_SPEED, RUN_SPEED, WALK_SPEED, WORLD } from "@archive-9/game-protocol/rules";

/** What the player asks for: ahead and sideways from the camera, from -1 to 1. */
export interface Wish {
  ahead: number;
  side: number;
  run: boolean;
  jump: boolean;
}

/** Your own character: moved here at once, checked by the server afterwards. */
export class Walker {
  pose: Pose;
  #up = 0;

  constructor(pose: Pose) {
    this.pose = pose;
  }

  /** Stands where the server says. */
  put(pose: Pose): void {
    this.pose = pose;
    this.#up = 0;
  }

  step(wish: Wish, cameraYaw: number, dt: number): void {
    let { x, y, z, heading } = this.pose;
    const moving = wish.ahead !== 0 || wish.side !== 0;
    if (moving) {
      heading = Math.atan2(-Math.sin(cameraYaw) * wish.ahead + Math.cos(cameraYaw) * wish.side, -Math.cos(cameraYaw) * wish.ahead - Math.sin(cameraYaw) * wish.side);
      const distance = (wish.run ? RUN_SPEED : WALK_SPEED) * dt;
      x += Math.sin(heading) * distance;
      z += Math.cos(heading) * distance;
    }
    // One centimetre inside, so rounding on the wire never puts anyone past the edge.
    const out = Math.hypot(x, z) / (WORLD.radius - 0.01);
    if (out > 1) [x, z] = [x / out, z / out];
    if (wish.jump && y === 0) this.#up = JUMP_SPEED;
    this.#up -= GRAVITY * dt;
    y += this.#up * dt;
    if (y <= 0) [y, this.#up] = [0, 0];
    this.pose = { x, y, z, heading, motion: y > 0 ? "air" : !moving ? "still" : wish.run ? "run" : "walk" };
  }
}
