import { Color, SRGBColorSpace } from "three";
import { describe, expect, it } from "vitest";
import { repaint } from "./palette-rule.js";

const hsl = (color: Color) => color.getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
const painted = (hex: string, family = 0, underground = false) => hsl(repaint(new Color(hex), family, underground).clone());
const degrees = (hex: string, family = 0) => painted(hex, family).h * 360;
const ROCK = 1;
const NEEDLE = 12;

describe("what a colour of the old world becomes", () => {
  it("turns the greys of the walls to blond stone", () => {
    const wall = painted("#8d8d98");
    expect(wall.h * 360).toBeGreaterThan(15);
    expect(wall.h * 360).toBeLessThan(50);
    expect(wall.s).toBeGreaterThan(0.2);
  });

  it("keeps a darker grey darker, for walls and for rock", () => {
    for (const family of [0, ROCK]) {
      const steps = ["#33333a", "#55555e", "#77777f", "#9999a0", "#bbbbc0", "#ddddde"].map((hex) => painted(hex, family).l);
      expect(steps).toEqual([...steps].sort((a, b) => a - b));
    }
  });

  it("leaves the stone cold under the ground", () => {
    expect(painted("#8d8d98", 0, true).h * 360).toBeGreaterThan(200);
  });

  it("keeps reds red, greens green, and iron dark", () => {
    const red = degrees("#b3202f");
    expect(red > 340 || red < 12).toBe(true);
    for (const family of [0, NEEDLE]) expect(degrees("#2f6a3a", family)).toBeGreaterThan(70);
    expect(painted("#16161c").l).toBeLessThan(0.15);
  });

  it("answers with a colour a screen can show, for any colour and any kind of box", () => {
    for (let family = 0; family <= 13; family++)
      for (let i = 0; i < 512; i++) {
        const c = repaint(new Color((i & 7) / 7, ((i >> 3) & 7) / 7, (i >> 6) / 7), family, false);
        for (const channel of [c.r, c.g, c.b]) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(1.0001);
        }
      }
  });

  it("does not touch the colour it is given", () => {
    const given = new Color("#8d8d98");
    repaint(given, 0, false);
    expect(given.getHexString()).toBe("8d8d98");
  });
});
