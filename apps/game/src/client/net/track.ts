import { TICK_MS, type Pose } from "@archive-9/game-protocol/protocol";
import { HELD_MAX_S } from "@archive-9/game-protocol/rules";
import { Playout } from "./playout.ts";

/** Further than this in one tick isn't a walk: they appear there. */
const JUMP_M = 6;
/**
 * Longer than this between two of their pictures, their page was stuck: they paused, and nobody waits for it. Under it their page
 * is only slow, and they walk on: on a machine drawing 10 pictures a second, 100 ms made them stop at each one.
 */
const STUCK_MS = 200;
const HELD_MAX_MS = HELD_MAX_S * 1000;

interface Step {
  at: number;
  pose: Pose;
  /** They stood where the step before says, until this one. */
  held: boolean;
}

/** Someone else's positions on their own page's clock, and where to draw them in between, on ours. */
export class Track {
  #steps: [Step, ...Step[]];
  readonly #playout = new Playout();
  #heardAt = -Infinity;
  #shown = 0;

  /** Since when they stand there isn't known: whatever comes next is newer. */
  constructor(pose: Pose) {
    this.#steps = [{ at: -Infinity, pose, held: false }];
  }

  /** Where they stood at `at`, heard at `local`. */
  add(pose: Pose, at: number, local: number): void {
    const last = this.#steps.at(-1) ?? this.#steps[0];
    if (at <= last.at) return;
    // Someone standing sends nothing: they were still there one tick ago. Someone moving never stops sending.
    const from = Math.max(last.at, at - (last.pose.motion === "still" ? TICK_MS : STUCK_MS));
    if (from > last.at) this.#steps.push({ at: from, pose: last.pose, held: true });
    this.#steps.push({ at, pose, held: false });
    this.#heardAt = local;
    this.#playout.heard(from, local);
    // A hidden page draws nothing for hours: it keeps no more than what could still be shown.
    while (this.#steps[1] && this.#steps[1].at < at - 2 * HELD_MAX_MS) this.#next();
  }

  /** What to draw at `local`, and how much of their life went by since the last time, in milliseconds. */
  at(local: number): { pose: Pose; lived: number } {
    const [from, to] = this.#steps;
    // Moving, and nothing for longer than a network explains: they stand there.
    const gone = !to && (from.pose.motion === "still" || local - this.#heardAt > HELD_MAX_MS);
    const newest = this.#steps.at(-1) ?? from;
    const time = this.#playout.at(local, newest.at, gone ? Infinity : to?.held ? to.at : null);
    const lived = Math.min(STUCK_MS, Math.max(0, time - this.#shown));
    this.#shown = time;
    while (this.#steps[1] && this.#steps[1].at <= time) this.#next();
    const pose = this.#between(time);
    return { pose: gone ? { ...pose, motion: "still" } : pose, lived };
  }

  /** They were moving and stand there for want of news: all that was heard is shown, and nothing came for longer than their page would take. */
  waits(local: number): boolean {
    return this.#steps.length === 1 && this.#steps[0].pose.motion !== "still" && local - this.#heardAt > STUCK_MS;
  }

  #next(): void {
    const [, next, ...rest] = this.#steps;
    if (next) this.#steps = [next, ...rest];
  }

  #between(time: number): Pose {
    const [from, to] = this.#steps;
    if (!to || to.held || time <= from.at) return from.pose;
    const [a, b] = [from.pose, to.pose];
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > JUMP_M) return a;
    const k = (time - from.at) / (to.at - from.at);
    const mix = (p: number, q: number) => p + (q - p) * k;
    const turn = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
    return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), heading: a.heading + turn * k, motion: b.motion };
  }
}
