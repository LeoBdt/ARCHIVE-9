import { Color, SRGBColorSpace } from "three";

/* ---------- a channel's two colours, from the emblem over its door ----------
   The emblem is what already tells the houses apart from the street (drawn from the channel's emoji). Its strongest colour paints the room, the next
   one that is really another colour draws the patterns. A white or grey emblem has none: the roof's colour stands in. */
const HSL = { h: 0, s: 0, l: 0 }, C = new Color(), GOLD = "#d9b84a";
const hsl = (hex) => { C.set(hex).getHSL(HSL, SRGBColorSpace); return { ...HSL }; };
const apart = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 1 - d); };
// a wall paint: enough colour to be seen by lamplight, neither so dark nor so pale that the pattern on it is lost
const paint = ({ h, s, l }, lo, hi) => "#" + C.setHSL(h, Math.min(0.68, Math.max(0.4, s)), Math.min(hi, Math.max(lo, l)), SRGBColorSpace).getHexString(SRGBColorSpace);
/** @returns {[string, string]} */
export function channelColours(cells, roof) {
  const sum = new Map(); for (const [, , hex] of cells) sum.set(hex, (sum.get(hex) ?? 0) + 1);
  const all = [...sum].map(([hex, n]) => ({ ...hsl(hex), n })).filter((c) => c.s > 0.22 && c.l > 0.14 && c.l < 0.9).map((c) => ({ ...c, w: c.n * c.s })).sort((a, b) => b.w - a.w);
  const first = all[0] ?? hsl(roof), second = all.find((c) => apart(c.h, first.h) > 0.07) ?? hsl(apart(hsl(GOLD).h, first.h) > 0.07 ? GOLD : "#7fd0e0");
  return [paint(first, 0.3, 0.44), paint(second, 0.55, 0.74)];
}
// which of the eight patterns: from the channel's id, so a rename keeps it
export const channelPattern = (n) => ((n % 8) + 8) % 8;
