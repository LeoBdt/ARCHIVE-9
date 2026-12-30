import { Color, SRGBColorSpace } from "three";

/* ---------- the palette's rule: what a colour of the old world becomes ----------
   A rule, not a list: it depends on the colour's hue, its strength and its lightness, and on what the box is (rock, leaves, grass…). No page needed. */
const HSL = { h: 0, s: 0, l: 0 }, mixc = new Color();
const FAMN = ["", "rock", "snow", "bark", "leaf", "needle", "grass", "earth", "farland", "crystal", "bark", "leaf", "needle", "bark"];
// greys: by lightness, from the dark foot to the pale trim. Each keeps the lightness it had, a little more
const STONE = [[0.0, new Color("#2a2338")], [0.3, new Color("#54465c")], [0.42, new Color("#8a7470")], [0.5, new Color("#b89c86")], [0.58, new Color("#d8c0a0")], [0.72, new Color("#f0dec0")], [1, new Color("#fff8ea")]];
const ROCK = [[0.0, new Color("#28223e")], [0.22, new Color("#4a4258")], [0.32, new Color("#756878")], [0.41, new Color("#9a8886")], [0.52, new Color("#c0aa9c")], [1, new Color("#ffeedc")]];
const ramp = (L, l, out) => { let i = 0; while (i < L.length - 2 && l > L[i + 1][0]) i++; return out.lerpColors(L[i][1], L[i + 1][1], Math.min(1, Math.max(0, (l - L[i][0]) / (L[i + 1][0] - L[i][0])))); };
const COOL = new Color("#5a6a9c"), PALE = new Color("#fff4ea");
// fam: the number of what it is (surfaces-nature.js, NS_FAM), 0 for what is built. under: it stands underground. Returns one shared colour: copy it
/** @returns {Color} */
export function repaint(c, fam, under) {
  c.getHSL(HSL, SRGBColorSpace); const { h, s, l } = HSL, deg = h * 360, f = FAMN[fam] ?? "";
  if (f === "rock") return ramp(ROCK, l, mixc);
  if (f === "snow") return mixc.copy(c).lerp(PALE, 0.35);
  if (f === "leaf" || f === "grass" || f === "farland" || f === "needle") {
    if (deg > 62 && deg < 175) { const dark = f === "needle"; return mixc.setHSL((dark ? deg + 6 : deg - 13 + (l < 0.3 ? 12 : 0)) / 360, Math.min(f === "leaf" || dark ? 0.72 : 0.6, s * 1.1 + 0.04), l * (dark ? 1.12 : f === "leaf" ? 1.1 : 0.96) + 0.01, SRGBColorSpace); }
    return mixc.setHSL(h, Math.min(0.92, s * 1.2 + 0.05), l * 1.05, SRGBColorSpace); // blossom, maples
  }
  if (f === "earth") return mixc.setHSL(h, Math.min(0.7, s * 1.2 + 0.04), l * 1.06, SRGBColorSpace);
  if (s < 0.17 && l > 0.17) { if (under) return mixc.copy(c).lerp(COOL, 0.25); if (l > 0.86) return mixc.setHSL(0.11, 0.55, Math.min(0.95, l), SRGBColorSpace); return ramp(STONE, l, mixc); } // (underground it stays cold)
  if (s < 0.2 && l <= 0.17) return mixc.setHSL(0.72, Math.max(s, 0.16), l * 1.05, SRGBColorSpace); // iron: ink, not grey
  if (deg >= 24 && deg <= 52 && s < 0.36 && l > 0.45) return mixc.setHSL(0.085, Math.min(0.5, s * 1.3 + 0.04), Math.min(0.93, l * 1.04), SRGBColorSpace); // cobbles, flagstones, plaster: from putty to cream and honey
  if (deg >= 12 && deg <= 48 && l < 0.45) return mixc.setHSL((deg * 0.8 + 3.5) / 360, Math.min(0.72, s * 1.18 + 0.05), l * 1.12, SRGBColorSpace); // wood
  if (deg > 330 || deg < 12) return mixc.setHSL(((deg > 180 ? deg - 360 : deg) * 0.6 + 358) % 360 / 360, Math.min(0.88, s * 1.3), l * 1.12, SRGBColorSpace); // the reds, the brand's
  if (deg >= 170 && deg <= 235 && s > 0.2 && l < 0.45) return mixc.setHSL((deg - 8) / 360, Math.min(0.78, s * 1.35), l * 1.28, SRGBColorSpace); // slate and blue roofs: teal
  if (deg > 235 && deg <= 330 && l < 0.45) return mixc.setHSL(h, Math.min(0.66, s * 1.4), l * 1.35, SRGBColorSpace); // violet roofs
  if (deg > 62 && deg < 175) return mixc.setHSL(h, Math.min(0.75, s * 1.2 + 0.04), l * 1.06, SRGBColorSpace);
  return mixc.setHSL(h, Math.min(0.95, s * 1.12), l, SRGBColorSpace);
}
