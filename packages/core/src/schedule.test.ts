import { describe, expect, it } from "vitest";
import { doneSinceHour, nextReflectionAt } from "./schedule.ts";

const hours = { midday: 12, evening: 22 };

describe("nextReflectionAt", () => {
  it("gives tonight's hour, in the bot's time zone", () => {
    // 15:20 in Paris (winter, UTC+1): 22:00 Paris is 21:00 UTC.
    expect(nextReflectionAt(new Date("2026-12-12T14:20:00Z"), hours, "Europe/Paris").toISOString()).toBe("2026-12-12T21:00:00.000Z");
  });

  it("moves to tomorrow once the hour has started", () => {
    expect(nextReflectionAt(new Date("2026-12-12T21:10:00Z"), hours, "Europe/Paris").toISOString()).toBe("2026-12-13T21:00:00.000Z");
  });

  it("follows summer time", () => {
    expect(nextReflectionAt(new Date("2026-07-01T10:00:00Z"), hours, "Europe/Paris").toISOString()).toBe("2026-07-01T20:00:00.000Z");
  });
});

describe("doneSinceHour", () => {
  const paris = (h: number, m = 0, day = 18) => new Date(Date.UTC(2026, 11, day, h - 1, m));
  it("counts the evening tidy once, from its hour on", () => {
    expect(doneSinceHour(paris(23, 5), paris(22, 10), "Europe/Paris", 22)).toBe(true);
    // A big tidy in the afternoon doesn't count as the evening one.
    expect(doneSinceHour(paris(22, 5), paris(15), "Europe/Paris", 22)).toBe(false);
    expect(doneSinceHour(paris(22, 5), paris(22, 10, 17), "Europe/Paris", 22)).toBe(false);
    expect(doneSinceHour(paris(22, 5), null, "Europe/Paris", 22)).toBe(false);
  });
});
