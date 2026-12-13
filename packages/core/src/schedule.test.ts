import { describe, expect, it } from "vitest";
import { nextReflectionAt } from "./schedule.ts";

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
