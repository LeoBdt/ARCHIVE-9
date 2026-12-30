import { Vox, dispose } from "./three-setup.js";
import { EMBLEM, EPAL, NO_EMBLEM, emojiAt, emojiOf } from "../world/castle.js";

/* ---------- a pixel emblem for any emoji: its own glyph, shrunk to a grid and cut to the game's palette ---------- */
// The hand-drawn ones (EMBLEM, 40-castle.js) come first. The glyph is the machine's own (Apple, Segoe, Noto): the same emoji may differ a little
// between two players, as it does on Discord. GRID 12: the board is 1.92 wide, a cell is then 0.16, two screen pixels at the usual 27 m.
const EMO = { GRID: 12, SRC: 96, cache: new Map() };
// white, greys, near-black, brick red, orange, golds, greens, blues, purples, pinks, browns, skin: every tone the hand-drawn emblems and the houses use
let EMO_PAL;
// [column, row, colour] of a glyph on the grid, or null when nothing was drawn
function glyphCells(emo) {
  if (EMO.cache.has(emo)) return EMO.cache.get(emo);
  const S0 = EMO.SRC, c = document.createElement("canvas"); c.width = c.height = S0; const g = c.getContext("2d", { willReadFrequently: true });
  g.font = `${S0 * 0.72}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#f3f0e7"; g.fillText(emo, S0 / 2, S0 / 2);
  const d = g.getImageData(0, 0, S0, S0).data; let x0 = S0, y0 = S0, x1 = -1, y1 = -1;
  for (let y = 0; y < S0; y++) for (let x = 0; x < S0; x++) if (d[(y * S0 + x) * 4 + 3] > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  let out = null;
  if (x1 - x0 > 8 && y1 - y0 > 8) {
    // the glyph's own box fills the grid, its proportions kept
    const side = Math.max(x1 - x0, y1 - y0) + 1, ox = (x0 + x1 + 1 - side) / 2, oy = (y0 + y1 + 1 - side) / 2, n = EMO.GRID; out = [];
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
      // the colour that covers most of the cell, not the mean: means turn to mud
      const votes = new Map(); let on = 0, all = 0;
      for (let y = Math.floor(oy + (r * side) / n); y < oy + ((r + 1) * side) / n; y++) for (let x = Math.floor(ox + (k * side) / n); x < ox + ((k + 1) * side) / n; x++) {
        all++; if (x < 0 || y < 0 || x >= S0 || y >= S0) continue; const i = (y * S0 + x) * 4; if (d[i + 3] < 128) continue; on++;
        let best = null, bd = 1e9; for (const p of EMO_PAL) { const e = 2 * (p[1] - d[i]) ** 2 + 4 * (p[2] - d[i + 1]) ** 2 + 3 * (p[3] - d[i + 2]) ** 2; if (e < bd) { bd = e; best = p[0]; } } votes.set(best, (votes.get(best) ?? 0) + 1);
      }
      if (on > all * 0.45) out.push([k, r, [...votes].sort((a, b) => b[1] - a[1])[0][0]]);
    }
  }
  EMO.cache.set(emo, out?.length ? out : null); return EMO.cache.get(emo);
}
// the emblem of a channel's name: { n: cells across, list: [column, row, colour, glows] }
export function emblemCells(name) {
  const drawn = EMBLEM[emojiOf(name)], glyph = !drawn && emojiAt(name) ? glyphCells(emojiAt(name)) : null;
  if (glyph) return { n: EMO.GRID, list: glyph.map(([k, r, c]) => [k, r, c, !["#16161c", "#4a4a58", "#5a3a1e", "#8a6a3a", "#f3f0e7", "#8d8d98"].includes(c)]) };
  return { n: 8, list: (drawn ?? NO_EMBLEM).flatMap((row, r) => [...row].flatMap((ch, k) => (ch === "." ? [] : [[k, r, EPAL[ch], !"kwdn".includes(ch)]]))) };
}
// paints it over the door; `next` and `t` (0..1): the new one from the left up to t, the old one after
export function drawEmblem(b, next = null, t = 0) {
  const { o, zW, y0, cells } = b.emblem, v = new Vox();
  const put = ({ n, list }, keep) => { const px = 1.92 / n; for (const [k, r, col, gl] of list) if (keep((k + 0.5) / n)) v.box(b.mid.x + (o > 0 ? -0.96 + k * px : 0.96 - (k + 1) * px), y0 + 2.16 - (r + 1) * px, o > 0 ? zW + 0.14 : zW - 0.19, px, px, 0.05, col, gl && !cells.dim); };
  put(cells, (u) => !next || u >= t); if (next) put(next, (u) => u < t);
  const g = v.build(); g.traverse((m) => (m.userData.b = b)); if (b.emblem.g) dispose(b.emblem.g); b.emblem.g = g; b.top.add(g);
}

export function init() {
// white, greys, near-black, brick red, orange, golds, greens, blues, purples, pinks, browns, skin: every tone the hand-drawn emblems and the houses use
EMO_PAL = ["#f3f0e7", "#d2d6de", "#8d8d98", "#4a4a58", "#16161c", "#b3202f", "#75232b", "#e0782a", "#ff9b3d", "#f5d76e", "#d9b84a", "#3ddc84", "#1f6a45", "#7aad42", "#4aa3ff", "#1d4f7a", "#9fd0f0", "#c4a0ff", "#7a5ab8", "#ff9aa2", "#c2527a", "#8a6a3a", "#5a3a1e", "#f1c9a5", "#c68863"].map((h) => [h, parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
}
