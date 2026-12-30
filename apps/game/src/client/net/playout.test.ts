import { TICK_MS } from "@archive-9/game-protocol/protocol";
import { describe, expect, it } from "vitest";
import { Playout } from "./playout.ts";

/**
 * Someone who sends a position every tick for `seconds`, heard `late(i)` ms after, never one before another, by a page that draws
 * every tick. Their clock is a million ahead: only the differences count.
 */
function play(seconds: number, late: (tick: number) => number) {
  const playout = new Playout();
  const ticks = Math.round((seconds * 1000) / TICK_MS);
  let [heard, comes] = [0, 0];
  const arrivals = Array.from({ length: ticks }, (_, i) => (comes = Math.max(comes, i * TICK_MS + late(i))));
  const frames: { delay: number; speed: number }[] = [];
  let before: number | null = null;
  for (let i = 1; i < ticks; i++) {
    const local = i * TICK_MS;
    for (let next = arrivals[heard]; next !== undefined && next <= local; next = arrivals[++heard]) {
      if (heard) playout.heard(1e6 + (heard - 1) * TICK_MS, next);
    }
    if (heard < 2) continue;
    const time = playout.at(local, 1e6 + (heard - 1) * TICK_MS, null) - 1e6;
    if (before !== null) frames.push({ delay: local - time, speed: (time - before) / TICK_MS });
    before = time;
  }
  const after = (s: number) => frames.slice(Math.round((s * 1000) / TICK_MS));
  return { frames, after };
}
const jitter = (i: number) => 30 + 20 * Math.abs(Math.sin(i * 1.7));

describe("how late others are shown", () => {
  it("is no more than a steady network asks for", () => {
    const { after } = play(5, () => 40);
    for (const { delay, speed } of after(1)) {
      expect(delay).toBeLessThan(40 + 2 * TICK_MS);
      expect(speed).toBeCloseTo(1);
    }
  });

  it("covers an uneven one: nobody stops", () => {
    const { after } = play(10, jitter);
    for (const { speed } of after(1)) expect(Math.abs(speed - 1)).toBeLessThan(0.05);
  });

  it("stops once at a hold-up, never leaps, and makes up for it a little faster", () => {
    const [start, end] = [300, 312];
    const { frames, after } = play(20, (i) => (i >= start && i < end ? (end - i) * TICK_MS + 40 : 40));
    expect(frames.some(({ speed }) => speed < 0.1)).toBe(true);
    expect(Math.max(...frames.map(({ speed }) => speed))).toBeLessThan(1.08);
    expect(Math.min(...frames.map(({ speed }) => speed))).toBeGreaterThanOrEqual(0);
    expect(after(18).at(-1)?.delay).toBeLessThan(40 + 2 * TICK_MS);
  });

  it("follows a network that gets slower, then better", () => {
    const { frames } = play(40, (i) => (i > 600 && i < 1_200 ? 150 : 40));
    const delay = (s: number) => frames[Math.round((s * 1000) / TICK_MS)]?.delay ?? NaN;
    expect(delay(9)).toBeLessThan(80);
    expect(delay(19)).toBeGreaterThan(149);
    expect(delay(38)).toBeLessThan(80);
  });

  it("corrects itself at once while they stand", () => {
    const playout = new Playout();
    playout.at(0, 0, Infinity);
    playout.heard(0, 10);
    playout.at(TICK_MS, 0, null);
    // Held up: the wait stretches the delay.
    expect(playout.at(400, 0, null)).toBe(0);
    expect(playout.at(420, 0, Infinity)).toBe(420);
    // Standing until 415 only: it goes no further.
    expect(playout.at(440, 500, 415)).toBe(415);
  });

  it("learns nothing while the page is hidden", () => {
    const playout = new Playout();
    playout.at(0, 0, Infinity);
    playout.heard(-50, 10);
    for (let at = 1_000; at < 60_000; at += 100) playout.heard(at - 50, at);
    expect(playout.at(60_000, 60_000, null)).toBe(59_950);
  });
});
