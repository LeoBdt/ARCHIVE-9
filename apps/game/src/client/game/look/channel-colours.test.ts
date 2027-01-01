import { Color, SRGBColorSpace } from "three";
import { describe, expect, it } from "vitest";
import { channelColours, channelPattern } from "./channel-colours.js";

const hsl = (hex: string) => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
const cells = (...colours: [string, number][]) => colours.flatMap(([hex, count]) => Array.from({ length: count }, (_, i) => [i, 0, hex, false]));
const apart = (a: string, b: string) => {
  const d = Math.abs(hsl(a).h - hsl(b).h);
  return Math.min(d, 1 - d);
};

describe("a channel's two colours", () => {
  it("takes the emblem's strongest colour, whatever white and black surround it", () => {
    const [wall] = channelColours(cells(["#f3f0e7", 40], ["#16161c", 30], ["#1f6a45", 12]), "#8a2a33");
    expect(apart(wall, "#1f6a45")).toBeLessThan(0.02);
  });

  it("falls back on the roof when the emblem has no colour", () => {
    const [wall] = channelColours(cells(["#f3f0e7", 20], ["#8d8d98", 9]), "#26404f");
    expect(apart(wall, "#26404f")).toBeLessThan(0.02);
  });

  it("draws the patterns with a colour that is really another one", () => {
    for (const emblem of [cells(["#b3202f", 20], ["#e0782a", 5]), cells(["#d9b84a", 20]), cells(["#4aa3ff", 9], ["#1d4f7a", 9]), []]) {
      const [wall, pattern] = channelColours(emblem, "#7a3a22");
      expect(apart(wall, pattern)).toBeGreaterThan(0.05);
      expect(hsl(pattern).l).toBeGreaterThan(hsl(wall).l);
    }
  });

  it("stays a paint that lamplight can show", () => {
    for (const hex of ["#75232b", "#f5d76e", "#ff9aa2", "#1d4f7a"]) {
      const { s, l } = hsl(channelColours(cells([hex, 10]), "#8a2a33")[0]);
      expect(l).toBeGreaterThan(0.29);
      expect(l).toBeLessThan(0.45);
      expect(s).toBeLessThan(0.7);
    }
  });

  it("gives one of eight patterns to any id", () => {
    for (const n of [0, 7, 8, 4294967295, -3]) expect(channelPattern(n)).toSatisfy((k: number) => Number.isInteger(k) && k >= 0 && k < 8);
  });
});
