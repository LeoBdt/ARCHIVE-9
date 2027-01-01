import { describe, expect, it } from "vitest";
import * as made from "./outings-sounds.js";

const { RATE, SOUNDS, samples } = made as { RATE: number; SOUNDS: string[]; samples: (name: string) => Float32Array };

/** Where the weight of a sound lies, in Hz: the mean of its spectrum (a plain transform over its first `n` samples). */
function weight(a: Float32Array, n = 2048): number {
  let sum = 0;
  let all = 0;
  for (let k = 1; k < n / 2; k += 2) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const s = (a[i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      re += s * Math.cos((2 * Math.PI * k * i) / n);
      im += s * Math.sin((2 * Math.PI * k * i) / n);
    }
    const power = Math.hypot(re, im);
    sum += power * ((k * RATE) / n);
    all += power;
  }
  return sum / all;
}

describe("the sounds made in the code", () => {
  for (const name of SOUNDS) {
    it(`${name} starts and ends at nothing, and leaves room`, () => {
      const a = samples(name);
      expect(a.some(Number.isNaN)).toBe(false);
      expect(Math.abs(a[0] ?? 1)).toBeLessThan(0.05);
      expect(Math.abs(a[a.length - 1] ?? 1)).toBeLessThan(0.01);
      expect(a.reduce((top, it) => Math.max(top, Math.abs(it)), 0)).toBeCloseTo(0.7, 2);
      // Low and round. The sample that rang on every ledge before, gem_shine, measures 7 700 Hz here; a rustle of leaves may go higher than a tone.
      expect(weight(a)).toBeLessThan(name === "leaves" ? 3000 : 1500);
    });
  }
});
