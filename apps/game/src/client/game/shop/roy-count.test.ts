import { describe, expect, it } from "vitest";
import audioCode from "../sound/audio.js?raw";
import { COUNT_S, countAt, PURSE_SOUNDS } from "./roy-count.js";

const RATE = 48_000;
const sounds = Object.entries(PURSE_SOUNDS as Record<string, (rate: number) => Float32Array>).map(([name, make]) => ({ name, wave: make(RATE) }));
const db = (v: number) => 20 * Math.log10(v);
const rms = (wave: Float32Array) => Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);

describe("the purse's counter", () => {
  it("goes from one balance to the other without passing it, up or down", () => {
    const up = Array.from({ length: 31 }, (_, i) => countAt(1_000, 1_150, (i / 30) * COUNT_S));
    expect([up[0], up.at(-1)]).toEqual([1_000, 1_150]);
    expect(up).toEqual([...up].sort((a, b) => a - b));
    expect(new Set(up).size).toBeGreaterThan(15);
    expect([countAt(5_000, 3_500, 0), countAt(5_000, 3_500, 60)]).toEqual([5_000, 3_500]);
  });
});

describe("its two sounds", () => {
  it("are short, never clip, start and end in silence", () => {
    for (const { name, wave } of sounds) {
      const peak = Math.max(...wave.map(Math.abs));
      expect(wave.length / RATE, name).toBeLessThanOrEqual(1);
      expect(peak, name).toBeCloseTo(0.5, 2);
      expect(Math.abs(wave[0] ?? 1), name).toBe(0);
      expect(Math.abs(wave.at(-1) ?? 1), name).toBeLessThan(0.001);
    }
  });

  it("have the mean level the mixer counts on", () => {
    // AUDIO.mean (sound/audio.js): two samples asked at the same level sound as loud as each other.
    const means = Object.fromEntries(sounds.map(({ name, wave }) => [name, Math.round(db(rms(wave)) * 10) / 10]));
    expect(means).toEqual({ roy_paid: -20.7, roy_spent: -17.6 });
    for (const [name, mean] of Object.entries(means)) expect(audioCode).toContain(`${name}: ${mean}`);
  });
});
