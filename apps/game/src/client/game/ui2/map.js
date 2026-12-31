
/* The map's relief: each place known is a pole with a cut stone on top (gold for a place, paper for a channel), the one pointed at gets the red diamond of the
   game; names and boxes on whole pixels, at the font's own size. */
// a stone in five layers of boxes, h tall, its point on y
const stone = (x, y, z, h, [a, b, c]) => { const u = h / 5, w = h * 0.68; return [[x, y, z, w * 0.3, u, w * 0.3, c], [x, y + u, z, w * 0.68, u, w * 0.68, c], [x, y + 2 * u, z, w, u, w, b], [x, y + 3 * u, z, w * 0.62, u, w * 0.62, a], [x, y + 4 * u, z, w * 0.26, u, w * 0.26, a]]; };
const GOLD = ["#f9de85", "#f0bc38", "#a87a10"], PAPER = ["#ffffff", "#e9e4d6", "#a99f86"], RED = ["#ff8a94", "#ff4757", "#8a1f2b"];
export function mapPin(list, x, y, z, p, known) {
  if (!known) { list.push([x, y, z, 3.4, 1, 3.4, "#16161c"], [x, y + 1, z, 2.4, 2, 2.4, "#8d8d98"]); return [x, y + 3, z]; }
  const s = p.salon ? 7 : 10, st = p.salon ? 3 : 7; list.push([x, y, z, 3, 0.8, 3, "#16161c"], [x, y, z, 1.2, st, 1.2, "#16161c"], ...stone(x, y + st, z, s, p.salon ? PAPER : GOLD)); return [x, y + st + s, z];
}
export const mapHi = () => stone(0, 1, 0, 15, RED);
export const MAP_LABEL = { fg: "#fff", halo: "#0a0a0d", px: 16 }, MAP_UNKNOWN = { fg: "#c9c9d4", halo: "#0a0a0d", px: 16 };
// a name written over the relief, with a hard edge of two pixels
export function mapInk(oc, text, x, y, { fg = "#fff", halo = "#0a0a0d", px = 10 } = {}) {
  const big = px === 16, t = big ? text.toUpperCase() : text; oc.font = big ? '400 16px "Silkscreen",monospace' : '700 12px "JetBrains Mono",monospace'; oc.textAlign = "left"; oc.textBaseline = "middle";
  const u = Math.round(x - oc.measureText(t).width / 2), v = Math.round(y); oc.fillStyle = halo; for (let a = -2; a <= 2; a += 2) for (let b = -2; b <= 2; b += 2) if (a || b) oc.fillText(t, u + a, v + b);
  oc.fillStyle = fg; oc.fillText(t, u, v);
}
// a small plate: black line, lit edge, cut corners
export function mapTag(oc, MS, text, x, y, { fg = "#e9e9ee", bg = "#0d0d12", bd = "#e9e9ee", up = 22 } = {}) {
  const num = /^\d+$/.test(text), t = text.toUpperCase(); oc.font = '400 16px "Silkscreen",monospace'; const w = Math.max(24, 2 * Math.ceil((oc.measureText(t).width + 18) / 2)), h = 24, lift = num ? -12 : up;
  const u = Math.round(Math.min(Math.max(x - w / 2, 6), MS - 6 - w)), v = Math.round(y - lift - h < 4 ? y + lift - 6 : y - lift - h);
  const box = (a, c) => { oc.fillStyle = c; oc.fillRect(u + a, v + a + 2, w - 2 * a, h - 2 * a - 4); oc.fillRect(u + a + 2, v + a, w - 2 * a - 4, h - 2 * a); };
  box(-2, "#0a0a0d"); box(0, bd === "#0a0a0d" ? "#ffffff" : bd); oc.fillStyle = bg; oc.fillRect(u + 2, v + 2, w - 4, h - 4);
  oc.fillStyle = fg; oc.textAlign = "left"; oc.textBaseline = "middle"; oc.fillText(t, u + Math.round((w - oc.measureText(t).width) / 2), v + h / 2);
}
