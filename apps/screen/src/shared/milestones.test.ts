import { describe, expect, it } from "vitest";
import { ageTitle, crossed, grouped } from "./milestones.ts";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 15);
const ALL = { month: true, hundredDays: true, year: true };

describe("milestones", () => {
  it("sees a threshold passed, the last one when several are", () => {
    expect(crossed(1349, 1350, 50)).toBe(1350);
    expect(crossed(1348, 1349, 50)).toBeNull();
    expect(crossed(1290, 1410, 50)).toBe(1400);
    // Nothing known yet, or the count went down: no milestone.
    expect(crossed(null, 1350, 50)).toBeNull();
    expect(crossed(1351, 1350, 50)).toBeNull();
  });

  it("names the birthday the cake fetes", () => {
    const born = new Date(2026, 10, 22, 1, 23);
    expect(ageTitle(born, day(2026, 12, 22), ALL)).toBe("1 MOIS");
    expect(ageTitle(born, day(2027, 11, 22), ALL)).toBe("1 AN");
    expect(ageTitle(born, day(2027, 11, 22), { ...ALL, year: false })).toBe("12 MOIS");
    expect(ageTitle(born, day(2027, 3, 2), ALL)).toBe("100 JOURS");
    expect(ageTitle(born, day(2027, 3, 2), { ...ALL, hundredDays: false })).toBeNull();
    expect(ageTitle(born, day(2026, 12, 23), ALL)).toBeNull();
    expect(grouped(1350)).toBe("1 350");
  });
});
