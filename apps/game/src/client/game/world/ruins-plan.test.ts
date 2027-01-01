import { describe, expect, it } from "vitest";
import { LEDGES, SIDE, SLIDES, ease, slid } from "./ruins-plan.js";

type Ledge = (typeof LEDGES)[number];

const ledge = (i: number): Ledge => {
  const it = LEDGES[i];
  if (!it) throw new Error(`no ledge ${i}`);
  return it;
};

const step = (i: number) => [ledge(i), ledge(i + 1)] as const;

describe("the course of the hanging ruins", () => {
  it("asks of every jump less than six tenths of what a walk can do, and never a rise of more than 1.25", () => {
    for (let i = 0; i < LEDGES.length - 1; i++) {
      const [a, b] = step(i);
      expect(ease(a, b), `${i} to ${i + 1}`).toBeLessThan(0.6);
      expect(Number(b[2]) - Number(a[2])).toBeLessThanOrEqual(1.25);
    }
    expect(ease(ledge(9), SIDE)).toBeLessThan(0.6);
  });

  it("stays within a walk wherever the two drifting stones are", () => {
    for (const s of SLIDES) {
      for (let t = 0; t < s.every; t += 0.1) {
        const at = slid(s, t);
        const [before, here] = step(s.i - 1);
        const after = ledge(s.i + 1);
        expect(ease(before, here, before, at as unknown as Ledge)).toBeLessThan(0.75);
        expect(ease(here, after, at as unknown as Ledge, after)).toBeLessThan(0.75);
      }
    }
  });
});
