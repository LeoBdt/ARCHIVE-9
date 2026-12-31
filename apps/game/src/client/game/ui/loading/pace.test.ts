import { expect, test } from "vitest";
import { BUILD_S, Pace } from "./pace.js";

const full = BUILD_S * 1000;
test("a step shows once the one before it stands", () => {
  const p = new Pace(false);
  p.mark("engine", 1, 0);
  expect(p.shows("engine", 0)).toBe(full);
  p.mark("land", 1, 100);
  expect(p.shows("land", 100)).toBeCloseTo(2 * full);
});
test("a step the picture has followed all along needs only what is left", () => {
  const p = new Pace(false);
  p.mark("engine", 0.5, 0);
  p.mark("engine", 1, 5000);
  expect(p.shows("engine", 5000)).toBeCloseTo(5000 + full / 2);
});
test("the sounds and a still picture show at once", () => {
  expect(new Pace(false).shows("sounds", 40)).toBe(40);
  const still = new Pace(true);
  still.mark("engine", 1, 40);
  expect(still.shows("engine", 40)).toBe(40);
});
