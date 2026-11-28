import { describe, expect, it } from "vitest";
import { parseCpu, parseMemory, parseServices } from "./machine.ts";

describe("machine readings", () => {
  it("reads busy and total CPU time, idle and iowait set apart", () => {
    expect(parseCpu("cpu  100 0 50 800 50 0 0 0 0 0\ncpu0 1 2 3\n")).toEqual({ busy: 150, total: 1000 });
    expect(parseCpu("nothing")).toBeNull();
  });

  it("counts memory in use as total minus available", () => {
    expect(parseMemory("MemTotal:  8000 kB\nMemFree:  1000 kB\nMemAvailable:  6000 kB\n")).toEqual({ used: 2000 * 1024, total: 8000 * 1024 });
    expect(parseMemory("")).toBeNull();
  });

  it("reads the services to check, skipping bad entries", () => {
    expect(parseServices("bot=http://bot:3001/health, web=http://web:3000/health,broken")).toEqual([
      { name: "bot", url: "http://bot:3001/health" },
      { name: "web", url: "http://web:3000/health" },
    ]);
  });
});
