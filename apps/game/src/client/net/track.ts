import { TICK_MS, type Pose } from "@archive-9/game-protocol/protocol";

/** Others are shown this late, so there is always a next position to walk towards, even when one comes two ticks late. */
export const DELAY_MS = 3 * TICK_MS;
/** A longer silence than this is someone standing, not a position held up on the way. */
const STILL_MS = 4 * TICK_MS;
/** Further than this in one tick isn't a walk: they appear there. */
const JUMP_M = 6;

/** Where someone else was, tick by tick, and where to draw them in between. */
export class Track {
  #steps: { at: number; pose: Pose }[];

  constructor(pose: Pose, at: number) {
    this.#steps = [{ at, pose }];
  }

  add(pose: Pose, at: number): void {
    const last = this.#steps.at(-1);
    if (last && at <= last.at) return;
    // Someone standing sends nothing: they were still there one tick ago.
    if (last && at - last.at > STILL_MS) this.#steps.push({ at: at - TICK_MS, pose: last.pose });
    this.#steps.push({ at, pose });
  }

  /** At the server's time `now`, minus the delay. */
  at(now: number): Pose {
    const time = now - DELAY_MS;
    while (this.#steps[1] && this.#steps[1].at <= time) this.#steps.shift();
    const [from, to] = this.#steps;
    if (!from) throw new Error("a track always keeps one step");
    // Someone who left their tab mid-stride sends nothing more: they stand.
    if (!to) return time - from.at > STILL_MS ? { ...from.pose, motion: "still" } : from.pose;
    if (time <= from.at) return from.pose;
    const [a, b] = [from.pose, to.pose];
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > JUMP_M) return a;
    const k = (time - from.at) / (to.at - from.at);
    const mix = (p: number, q: number) => p + (q - p) * k;
    const turn = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
    return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), heading: a.heading + turn * k, motion: b.motion };
  }
}
