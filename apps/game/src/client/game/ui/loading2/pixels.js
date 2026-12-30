// Small tools to draw pixel art by hand, in a worker or in the page.
export const mk = (w, h) => { if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(Math.max(1, w), Math.max(1, h)); const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex2 = (n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0");
const hex = (c) => "#" + c.map(hex2).join("");
export const mix = (a, b, k) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * k)); };
export const mul = (a, b) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => (v * q[i]) / 255)); };
// its own draws: never the game's
export const draws = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x, y) => (B4[(x & 3) + (y & 3) * 4] + 0.5) / 16;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// drawn by the processor: these canvases are tiny, and the graphics card is busy with the world
export const pen = (cv) => cv.getContext("2d", { willReadFrequently: true });
// a pen that draws through a light: every colour is multiplied by it
export class Pen {
  constructor(w, h, light = "#ffffff") { this.cv = mk(w, h); this.c = pen(this.cv); this.light = light; this.tones = new Map(); }
  tone(c) { let t = this.tones.get(c); if (!t) { t = this.light === "#ffffff" ? c : mul(c, this.light); this.tones.set(c, t); } return t; }
  r(x, y, w, h, c) { this.c.fillStyle = this.tone(c); this.c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); return this; }
  // a share k of the pixels, evenly spread
  dots(x, y, w, h, c, k) { this.c.fillStyle = this.tone(c); for (let j = Math.floor(y); j < y + h; j++) for (let i = Math.floor(x); i < x + w; i++) if (bayer(i, j) < k) this.c.fillRect(i, j, 1, 1); return this; }
}
