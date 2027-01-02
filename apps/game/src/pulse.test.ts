import { describe, expect, it, vi } from "vitest";
import { Pulse, PULSE_MS } from "./pulse.ts";

describe("how the server is doing", () => {
  it("covers its last few seconds, worked out once however often it is read", () => {
    const memory = vi.spyOn(process.memoryUsage, "rss").mockReturnValue(41.4 * 2 ** 20);
    vi.spyOn(process, "uptime").mockReturnValue(3 * 60 + 59);
    const pulse = new Pulse(60, 0);
    for (let now = 20; now < PULSE_MS; now += 20) pulse.beat(0.2, now);
    expect(pulse.figures).toBeNull();
    pulse.beat(0.2, PULSE_MS);
    const figures = { work: 0.2, rate: 50, memory: 41, up: 3, places: 60 };
    for (let i = 0; i < 100; i++) expect(pulse.figures).toEqual(figures);
    expect(memory).toHaveBeenCalledTimes(1);
    // A bad moment shows, then goes.
    for (let now = PULSE_MS + 100; now <= 2 * PULSE_MS; now += 100) pulse.beat(20, now);
    expect(pulse.figures).toMatchObject({ work: 20, rate: 10 });
    for (let now = 2 * PULSE_MS + 20; now <= 3 * PULSE_MS; now += 20) pulse.beat(0.013, now);
    expect(pulse.figures).toMatchObject({ work: 0.01, rate: 50 });
  });
});
