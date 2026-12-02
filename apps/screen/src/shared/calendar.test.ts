import { describe, expect, it } from "vitest";
import { monthlyBirthday, nextReflection, reflectionDue } from "./calendar.ts";

const day = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const HOURS = { midday: 12, evening: 22 };

describe("the screen's calendar", () => {
  it("finds its next monthly birthday, today included", () => {
    const born = day(2026, 11, 22, 1, 23);
    expect(monthlyBirthday(born, day(2026, 12, 2, 15))).toMatchObject({ next: day(2026, 12, 22), prev: day(2026, 11, 22), months: 1, days: 20 });
    expect(monthlyBirthday(born, day(2026, 12, 22, 20))).toMatchObject({ next: day(2026, 12, 22), months: 1, days: 0 });
    expect(monthlyBirthday(born, day(2026, 12, 23))).toMatchObject({ next: day(2027, 1, 22), months: 2, days: 30 });
  });

  it("puts a 31st on the last day of a shorter month", () => {
    expect(monthlyBirthday(day(2026, 1, 31), day(2026, 2, 10)).next).toEqual(day(2026, 2, 28));
  });

  it("counts down to the next reflection, tomorrow's after the evening", () => {
    expect(nextReflection(day(2026, 12, 2, 9, 30), HOURS)).toEqual(day(2026, 12, 2, 12));
    expect(nextReflection(day(2026, 12, 2, 12, 0), HOURS)).toEqual(day(2026, 12, 2, 22));
    expect(nextReflection(day(2026, 12, 2, 23), HOURS)).toEqual(day(2026, 12, 3, 12));
  });

  it("waits for the reflection at its hour, a few minutes at most", () => {
    const window = 5 * 60_000;
    expect(reflectionDue(day(2026, 12, 2, 12, 1), HOURS, 0, window)).toBe(true);
    // Already written for this hour.
    expect(reflectionDue(day(2026, 12, 2, 12, 1), HOURS, day(2026, 12, 2, 12, 0).getTime() + 30_000, window)).toBe(false);
    expect(reflectionDue(day(2026, 12, 2, 12, 6), HOURS, 0, window)).toBe(false);
    expect(reflectionDue(day(2026, 12, 2, 11, 59), HOURS, 0, window)).toBe(false);
  });
});
