import * as T from "three";
import { rng } from "../engine/boot.js";
import { MTILE, MTILE_DEF, MTILE_W as W } from "../engine/tiles.js";

/* ---------- the look's own tiles ----------
   The game's tiles are one grey number a texel: they shade a wall, they never colour it, and half of them are cut at 32 points a metre, which is
   one screen pixel at the usual distance: they fade to a flat tone exactly where you look from. These are in colour, all at SIXTEEN points a
   metre (two pixels at 27 m, so they hold), 256 × 256, repeating every 16 m. Same layers, same numbers, so nothing changes in the world's boxes.
   In a: how far the texel stands out (1 the face of a stone, 0 the joint): water and moss go into the low ones. On the grass: a flower's petal.
   A layer with no drawing here (the water's: it has a shader of its own) keeps the game's, turned to this format. */
const wr = (n) => ((n % W) + W) % W;
function kit(seed) {
  const c = new Float32Array(W * W * 3).fill(1), a = new Float32Array(W * W).fill(1), id = new Uint8Array(W * W * 2), r = rng(seed), R = (n) => Math.floor(r() * n); let nid = 0;
  const K = { c, a, id, r, R, pick: (l) => l[R(l.length)] };
  const at = (x, y) => wr(y) * W + wr(x);
  K.set = (x, y, v, al) => { const o = at(x, y); for (let i = 0; i < 3; i++) c[o * 3 + i] = v[i] ?? v; if (al !== undefined) a[o] = al; };
  K.mul = (x, y, v, al) => { const o = at(x, y); for (let i = 0; i < 3; i++) c[o * 3 + i] *= v[i] ?? v; if (al !== undefined) a[o] = al; };
  K.rect = (x, y, w, h, v, al) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) K.set(x + i, y + j, v, al); };
  K.tint = (x, y, w, h, v, al) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) K.mul(x + i, y + j, v, al); };
  K.block = (x, y, w, h) => { nid = (nid % 255) + 1; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = at(i, j) * 2; id[o] = nid; id[o + 1] = (i >= W ? 1 : 0) | (j >= W ? 2 : 0); } };
  K.noid = (x, y) => { id[at(x, y) * 2] = 0; };
  K.courses = (rows, wmin, wmax, joint, jw = 1) => { const out = []; let prev = [], y = 0;
    while (y < W) { let h = K.pick(rows); if (W - y - h < Math.min(...rows)) h = W - y; const cuts = [], x0 = R(wmax), end = x0 + W; let x = x0;
      while (x < end) { let w = wmin + R(wmax - wmin + 1); while (prev.some((q) => Math.abs(q - ((x + w) % W)) < 2) && x + w < end) w++; if (end - x - w < wmin) w = end - x;
        K.rect(x, y, w, jw, joint, 0); K.rect(x, y, jw, h, joint, 0); K.block(x + jw, y + jw, w - jw, h - jw); out.push([x + jw, y + jw, w - jw, h - jw]); x += w; cuts.push(x % W); }
      prev = cuts; y += h; } return out; };
  K.slabs = (u, max, joint) => { const n = W / u, used = new Uint8Array(n * n), out = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (used[j * n + i]) continue; let w = 1 + R(max), h = 1 + R(max);
      for (let q = 1; q < w; q++) if (used[j * n + ((i + q) % n)]) { w = q; break; } for (let q = 1; q < h; q++) if (used[((j + q) % n) * n + i]) { h = q; break; }
      for (let b = 0; b < h; b++) for (let q = 0; q < w; q++) used[((j + b) % n) * n + ((i + q) % n)] = 1;
      K.rect(i * u, j * u, w * u, 1, joint, 0); K.rect(i * u, j * u, 1, h * u, joint, 0); K.block(i * u + 1, j * u + 1, w * u - 1, h * u - 1); out.push([i * u + 1, j * u + 1, w * u - 1, h * u - 1]); } return out; };
  // slow blobs that close on themselves, 0..1
  K.field = (cell) => { const lat = (q) => { const n = W / q, v = Array.from({ length: n * n }, r); return (x, y) => { const X = x / q, Y = y / q, i = Math.floor(X), j = Math.floor(Y), s = (t) => t * t * (3 - 2 * t), fx = s(X - i), fy = s(Y - j), g = (p, o) => v[(o % n) * n + (p % n)]; return g(i, j) * (1 - fx) * (1 - fy) + g(i + 1, j) * fx * (1 - fy) + g(i, j + 1) * (1 - fx) * fy + g(i + 1, j + 1) * fx * fy; }; };
    const A = lat(cell), B = lat(cell / 2), C = lat(Math.max(2, cell / 4)); return (x, y) => A(wr(x), wr(y)) * 0.55 + B(wr(x), wr(y)) * 0.3 + C(wr(x), wr(y)) * 0.15; };
  K.each = function* (fn) { for (let y = 0; y < W; y++, yield) for (let x = 0; x < W; x++) fn(x, y); };
  K.drop = function* (n, gap, fn) { const got = []; for (let t = 0; t < n; t++) { if (!(t & 63)) yield; const x = R(W), y = R(W); if (gap && got.some(([p, q]) => { let dx = Math.abs(p - x), dy = Math.abs(q - y); dx = Math.min(dx, W - dx); dy = Math.min(dy, W - dy); return dx * dx + dy * dy < gap * gap; })) continue; got.push([x, y]); fn(x, y); } };
  K.crack = (x, y, len, v, drift = 0.45) => { for (let k = 0; k < len; k++) { K.mul(x, y - k, v, 0.1); K.mul(x + 1, y - k, 1.06); if (r() < drift) x += r() < 0.5 ? -1 : 1; } };
  return K;
}
/* a dressed stone: its own grain, a lit top and left edge, a dark foot and right one, then one of six fates: whole, pitted, chipped at a corner,
   cracked, streaked by the chisel, or eaten by lichen */
const MOSS = [0.6, 0.86, 0.36], LICHEN = [1.12, 1.1, 0.72];
function stone(K, [x, y, w, h], o = {}) {
  const { hi = 1.14, lo = 0.8, grain = 0.05 } = o; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) K.mul(x + i, y + j, 1 + (K.R(3) - 1) * grain);
  if (h > 2) { K.tint(x, y + h - 1, w, 1, hi); K.tint(x, y, w, 1, lo); } if (w > 3) { K.tint(x, y, 1, h, 1.05); K.tint(x + w - 1, y, 1, h, 0.88); }
  if (w < 5 || h < 4) return; const f = K.r(), cx = K.r() < 0.5 ? 0 : w - 1, cy = K.r() < 0.6 ? h - 1 : 0, sx = cx ? -1 : 1, sy = cy ? -1 : 1;
  if (f < 0.24) for (let k = 2 + K.R((w * h) / 14); k > 0; k--) { const a = x + 1 + K.R(w - 2), b = y + 1 + K.R(h - 2); K.mul(a, b, 0.78, 0.4); K.mul(a, b - 1, 1.1); }
  else if (f < 0.44) { const n = 2 + K.R(2); for (let j = 0; j < n; j++) for (let i = 0; i < n - j; i++) { K.set(x + cx + sx * i, y + cy + sy * j, 0.66 + 0.06 * j, 0.1); K.noid(x + cx + sx * i, y + cy + sy * j); } K.mul(x + cx + sx * n, y + cy, 1.12); }
  else if (f < 0.54) K.crack(x + 2 + K.R(w - 3), y + h - 1, h - 1, 0.68);
  else if (f < 0.66) for (let i = K.R(3); i < w - 1; i += 3) for (let j = 1; j < h - 1; j++) K.mul(x + i + (j >> 1) % 2, y + j, 0.93);
  else if (f < 0.74 && o.moss !== 0) for (let k = 3 + K.R((w * h) / 9); k > 0; k--) { const a = x + K.R(w), b = y + K.R(h); K.mul(a, b, LICHEN); if (K.r() < 0.5) K.mul(a + 1, b, LICHEN); }
}
const green = (K, n, at) => { for (let k = 0; k < n; k++) { const [x, y] = at(); K.mul(x, y, MOSS); if (K.r() < 0.6) K.mul(x, y + 1, [0.74, 0.96, 0.5]); if (K.r() < 0.4) K.mul(x + 1, y, MOSS); } };
const knot = (K, x, y) => { K.tint(x - 1, y - 1, 5, 3, [0.86, 0.82, 0.78]); K.set(x, y, 0.52); K.set(x + 1, y, 0.46); K.set(x + 2, y, 0.56); K.mul(x - 2, y, 1.12); K.mul(x + 4, y, 1.12); };
/* name: [metres a texel, how far a block's tone goes, how far its hue goes, how far the odd one in ten stands out, a block's size in metres, texels that must stay readable, the drawing] */
const M16 = 0.0625, M32 = 0.03125, PAINT = {
  wall3: [M16, 0.13, 0.11, 0.16, 0.5, 1.4, function* (K) { for (const b of K.courses([6, 8, 8, 10], 10, 26, [0.56, 0.52, 0.52])) { yield; stone(K, b); } }],
  keep3: [M16, 0.1, 0.1, 0.13, 0.6, 1.4, function* (K) { for (const b of K.courses([8, 8, 12], 13, 24, [0.56, 0.52, 0.54])) { yield; stone(K, b, { hi: 1.1, lo: 0.84 }); const [x, y, w, h] = b; if (w > 8 && h > 6) { K.tint(x + 2, y + 2, w - 4, h - 4, 1.05); K.tint(x + 2, y + 2, w - 4, 1, 0.9); K.tint(x + 2, y + h - 3, w - 4, 1, 1.05); } } }],
  flag2: [M16, 0.1, 0.09, 0.12, 0.7, 1.4, function* (K) { const F = K.field(16); for (const b of K.slabs(8, 4, [0.62, 0.58, 0.56])) { yield; stone(K, b, { hi: 1.09, lo: 0.88, grain: 0.035 }); const [x, y, w, h] = b; for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) K.mul(x + i, y + j, F(x + i, y + j) > 0.56 ? 1.05 : 0.985); } }],
  cob3: [M16, 0.13, 0.12, 0.17, 0.35, 1.4, function* (K) {
    for (const [x, y, w, h] of K.courses([4, 4, 5, 5], 5, 10, [0.66, 0.62, 0.62])) { yield; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) K.mul(x + i, y + j, 1 + (K.R(3) - 1) * 0.04); K.tint(x, y + h - 1, w, 1, 1.12); K.tint(x, y, w, 1, 0.84); K.tint(x + w - 1, y, 1, h, 0.88); K.mul(x + w - 1, y + h - 1, 0.86, 0.3); if (K.r() < 0.5) K.mul(x, y, 0.84, 0.3); if (K.r() < 0.16) { K.set(x + 1 + K.R(w - 2), y + 1, 0.74, 0.2); K.mul(x + 1 + K.R(w - 2), y + h - 2, 0.86); } }
    for (let y = 12; y < W; y += 32) for (const o of [0, 9]) K.tint(0, y + o, W, 3, [0.93, 0.91, 0.9]); }],
  plas3: [M16, 0, 0, 0, 1, 1.4, function* (K) {
    const F = K.field(64), G = K.field(16); yield* K.each((x, y) => { const f = F(x, y), g = G(x, y); K.set(x, y, f > 0.58 ? [1.03, 1.0, 0.95] : f < 0.42 ? [0.95, 0.93, 0.93] : 1); K.mul(x, y, g > 0.6 ? 1.035 : g < 0.4 ? 0.965 : 1); });
    yield* K.drop(260, 0, (x, y) => { const l = 4 + K.R(9); for (let k = 0; k < l; k++) { K.mul(x + k, y, 1.05); K.mul(x + k + 1, y - 1, 0.95); } });
    yield* K.drop(26, 18, (x, y) => K.crack(x, y, 7 + K.R(20), 0.74, 0.55));
    yield* K.drop(24, 0, (x, y) => { const l = 12 + K.R(26); for (let k = 0; k < l; k++) K.mul(x, y - k, [0.94, 0.92, 0.88]); });
    // where it fell: the bricks under it, their own red, a lit rim on the plaster's edge
    yield* K.drop(60, 84, (cx, cy) => { const rw = 5 + K.R(8), rh = 4 + K.R(7), on = new Set(); for (let j = -rh; j <= rh; j++) { const e = Math.sqrt(1 - (j * j) / (rh * rh + 1)), a = -Math.round(rw * e * (0.6 + K.r() * 0.4)), b = Math.round(rw * e * (0.6 + K.r() * 0.4)); for (let i = a; i <= b; i++) on.add(i + "," + j); }
      for (const k of on) { const [i, j] = k.split(",").map(Number), row = Math.floor(j / 3), sh = (row & 1) * 3, jo = (j % 3 + 3) % 3 === 0 || ((i + sh) % 7 + 7) % 7 === 0, col = Math.floor((i + sh) / 7); K.set(cx + i, cy + j, jo ? [0.6, 0.52, 0.5] : [[0.86, 0.5, 0.4], [0.76, 0.42, 0.36], [0.92, 0.6, 0.46]][((col * 7 + row * 13) % 3 + 3) % 3], jo ? 0 : 0.6);
        if (!on.has(i + "," + (j + 1))) K.set(cx + i, cy + j, [0.5, 0.42, 0.4], 0); if (!on.has(i + "," + (j - 1))) K.mul(cx + i, cy + j - 1, 1.12); } }); }],
  tim3: [M16, 0, 0, 0, 1, 1, function* (K) { yield* K.each((x, y) => K.set(x, y, 1)); for (let y = 0; y < W; y++, yield) for (let x = -K.R(30); x < W;) { const l = 8 + K.R(30), v = K.pick([[0.8, 0.78, 0.76], 0.92, 1, 1.04, [1.16, 1.12, 1.04]]); for (let k = 0; k < l; k++, x++) if (x >= 0 && x < W) K.mul(x, y, v); } yield* K.drop(190, 0, (x, y) => { const l = 5 + K.R(16); for (let k = 0; k < l; k++) K.mul(x + k, y, 0.66); }); yield* K.drop(400, 17, (x, y) => knot(K, x, y)); }],
  wood3: [M16, 0.13, 0.12, 0.15, 0.3, 1.2, function* (K) { let y = 0; while (y < W) { yield; const h = Math.min(W - y, 4 + K.R(2)), x0 = K.R(70); for (let x = x0; x < x0 + W;) { let l = 26 + K.R(46); if (x0 + W - x - l < 26) l = x0 + W - x; K.rect(x, y, l, 1, [0.6, 0.54, 0.51], 0); K.rect(x, y, 1, h, [0.6, 0.54, 0.51], 0); K.block(x + 1, y + 1, l - 1, h - 1); K.tint(x + 1, y + h - 1, l - 1, 1, 1.15);
      for (let j = 1; j < h; j++) for (let k = 1; k < l;) { const n = 5 + K.R(16), v = K.pick([0.89, 0.95, 1, 1, 1.05]); for (let q = 0; q < n && k < l; q++, k++) K.mul(x + k, y + j, v); } if (K.r() < 0.4 && l > 16) knot(K, x + 5 + K.R(l - 12), y + 2); K.set(x + 2, y + 2, 0.42); K.set(x + l - 2, y + 2, 0.42); x += l; } y += h; } }],
  rtile2: [M16, 0.15, 0.13, 0.22, 0.35, 1.4, function* (K) { for (const [x, y, w, h] of K.courses([6], 4, 6, [0.5, 0.42, 0.46])) { yield; K.tint(x, y, w, 1, 0.76); K.tint(x, y + h - 1, w, 1, 1.18); K.tint(x, y + 1, 1, h - 1, 1.07); K.tint(x + w - 1, y + 1, 1, h - 2, 0.86); if (K.r() < 0.07) { K.set(x, y, 0.42, 0); K.set(x + 1, y, 0.42, 0); } } }],
  slate3: [M16, 0.15, 0.14, 0.2, 0.4, 1.4, function* (K) { for (let row = 0, y = 0; y < W; y += 6, row++, yield) for (let x = (row % 2) * 4; x < W + (row % 2) * 4; x += 8) { K.block(x, y, 8, 6); K.rect(x, y, 8, 6, 1); K.rect(x, y, 8, 1, [0.5, 0.5, 0.58], 0); K.rect(x, y, 1, 6, [0.62, 0.62, 0.68], 0); K.set(x + 1, y + 1, 0.56, 0); K.set(x + 7, y + 1, 0.56, 0); K.noid(x + 1, y + 1); K.noid(x + 7, y + 1); K.tint(x + 2, y + 1, 5, 1, 0.88); K.tint(x + 1, y + 5, 7, 1, 1.17); K.tint(x + 1, y + 2, 1, 3, 1.07); if (K.r() < 0.2) K.mul(x + 2 + K.R(4), y + 3, 0.8); } }],
  thatch3: [M16, 0, 0, 0, 1, 1.2, function* (K) { const F = K.field(32); yield* K.each((x, y) => K.set(x, y, F(x, y) > 0.56 ? [1.06, 1.04, 0.94] : F(x, y) < 0.42 ? [0.9, 0.88, 0.86] : 1)); for (let y = 0; y < W; y++, yield) for (let x = -K.R(12); x < W;) { const l = 3 + K.R(9), v = K.pick([0.82, 0.93, 1, 1.04, [1.18, 1.14, 1]]); for (let k = 0; k < l; k++, x++) if (x >= 0 && x < W) K.mul(x, y, v); }
    for (let x0 = 0; x0 < W; x0 += 16) { let o = 0; for (let y = 0; y < W; y++) { if (K.r() < 0.4) o = Math.max(-2, Math.min(2, o + (K.r() < 0.5 ? -1 : 1))); K.mul(x0 + o, y, [0.55, 0.5, 0.48], 0.1); K.mul(x0 + o + 1, y, 1.16); K.mul(x0 + o - 1, y, 0.82); } } }],
  rock3: [M16, 0.13, 0.13, 0.15, 0.7, 1.4, function* (K) { let y = 0; while (y < W) { yield; let h = 6 + K.R(11); if (W - y - h < 6) h = W - y; const x0 = K.R(44); for (let x = x0; x < x0 + W;) { let w = 12 + K.R(33); if (x0 + W - x - w < 12) w = x0 + W - x; const dy = y ? K.R(3) - 1 : 0; K.block(x, y, w, h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) K.mul(x + i, y + j, (0.9 + (0.17 * j) / h) * (1 + (K.R(3) - 1) * 0.045)); K.rect(x, y + dy, w, 1, [0.72, 0.68, 0.7], 0); K.tint(x, y + dy - 1, w, 1, 1.14); if (K.r() < 0.3) { K.rect(x, y, 1, h, [0.74, 0.7, 0.72], 0); K.tint(x + 1, y + 1, 1, h - 2, 1.07); }
      if (K.r() < 0.35) K.crack(x + 2 + K.R(w - 4), y + h - 1, 3 + K.R(h - 4), 0.68, 0.5); for (let k = K.R(4); k > 0; k--) { const a = x + 2 + K.R(w - 4), b = y + 2 + K.R(h - 3); K.mul(a, b, 1.18); K.mul(a + 1, b, 1.12); K.mul(a, b - 1, 0.76); } x += w; } y += h; } }],
  rtop3: [M16, 0.1, 0.1, 0.12, 0.7, 1.4, function* (K) { for (const b of K.slabs(8, 4, [0.6, 0.55, 0.58])) { yield; stone(K, b, { hi: 1.1, lo: 0.88 }); } yield* K.drop(500, 7, (x, y) => { K.mul(x, y, 1.14); K.mul(x, y - 1, 0.8); }); }],
  grass3: [M16, 0, 0, 0, 1, 1.2, function* (K) { const F = K.field(32), G = K.field(8), D = [0.82, 0.88, 0.86], Li = [1.13, 1.1, 0.96]; yield* K.each((x, y) => { const f = F(x, y), g = G(x, y); K.set(x, y, f > 0.58 ? [1.08, 1.04, 0.92] : f < 0.43 ? [0.88, 0.95, 1.0] : 1, 0); K.mul(x, y, g > 0.62 ? 1.06 : g < 0.38 ? 0.93 : 1); });
    yield* K.drop(5200, 0, (x, y) => { K.mul(x, y, D); K.mul(x, y + 1, 0.93); K.mul(x + K.R(3) - 1, y + 2, Li); if (K.r() < 0.35) { K.mul(x + 1, y, D); K.mul(x + 2, y + 1, Li); } });
    yield* K.drop(120, 15, (x, y) => { for (let k = 0; k < 11; k++) { const a = x + K.R(9) - 4, b = y + K.R(7) - 3; K.mul(a, b, [0.8, 0.9, 0.88]); K.mul(a + 1, b, [0.86, 0.94, 0.9]); K.mul(a, b + 1, [1.12, 1.12, 0.95]); } });
    yield* K.drop(150, 12, (x, y) => { const n = 1 + K.R(3); for (let k = 0; k < n; k++) { const a = x + K.R(7) - 3, b = y + K.R(7) - 3; K.set(a, b, 1, 1); K.block(a, b, 1, 1); K.mul(a, b - 1, [0.62, 0.72, 0.68]); } }); }],
  earth3: [M16, 0, 0, 0, 1, 1.2, function* (K) { const F = K.field(32), G = K.field(8); yield* K.each((x, y) => { const f = F(x, y); K.set(x, y, f > 0.57 ? [1.07, 1.05, 1] : f < 0.43 ? [0.9, 0.87, 0.85] : 1); K.mul(x, y, G(x, y) > 0.6 ? 1.05 : 0.98); K.mul(x, y, 1 + (K.R(3) - 1) * 0.03); });
    yield* K.drop(900, 5, (x, y) => { const w = 1 + K.R(3), t = K.pick([[1.2, 1.18, 1.16], [1.14, 1.08, 1], [0.94, 0.96, 1.04]]); for (let k = 0; k < w; k++) { K.mul(x + k, y, t); if (w > 1) K.mul(x + k, y + 1, 1.12); K.mul(x + k, y - 1, 0.7, 0.1); } }); yield* K.drop(700, 0, (x, y) => K.mul(x, y, 0.84)); green(K, 90, () => [K.R(W), K.R(W)]); }],
  needle3: [M16, 0.12, 0.1, 0, 0.45, 1.6, function* (K) { yield* K.each((x, y) => K.set(x, y, [0.7, 0.78, 0.84], 0)); yield* K.drop(4200, 0, (x, y) => { const w = 3 + K.R(4) * 2, half = w >> 1; K.block(Math.max(0, x - half), Math.max(0, y - 2), w, 3); for (let i = -half; i <= half; i++) { const d = Math.round(Math.abs(i) * 0.8); K.set(x + i, y - d, [1.24, 1.2, 0.98], 1); K.set(x + i, y - d - 1, 1.0, 0.6); K.set(x + i, y - d - 2, [0.74, 0.8, 0.86], 0.2); } }); }],
  leaf3: [M16, 0, 0, 0, 1, 1.6, function* (K) { const F = K.field(16), G = K.field(8), L = [[0.64, 0.74, 0.86], [0.84, 0.9, 0.94], 1, [1.14, 1.1, 0.94]], lv = (x, y) => { const f = F(x, y) * 0.6 + G(x, y) * 0.4; return f < 0.42 ? 0 : f < 0.5 ? 1 : f < 0.58 ? 2 : 3; };
    yield* K.each((x, y) => K.set(x, y, L[lv(x, y)], lv(x, y) / 3)); yield* K.each((x, y) => { const a = lv(x, y); if (a > lv(x, y + 1)) K.mul(x, y, [1.2, 1.18, 1]); if (a > lv(x, y - 1)) K.mul(x, y - 1, 0.8); }); yield* K.drop(5200, 0, (x, y) => { const v = K.r() < 0.45 ? [0.8, 0.85, 0.9] : [1.17, 1.13, 0.92]; K.mul(x, y, v); if (K.r() < 0.6) K.mul(x + 1, y, v); else K.mul(x, y - 1, v); }); }],
  bark2: [M16, 0, 0, 0, 1, 1.2, function* (K) { for (let y = 0; y < W; y++, yield) for (let x = -K.R(14); x < W;) { const l = 4 + K.R(11), v = K.pick([[0.66, 0.62, 0.62], 0.84, 1, 1.06, [1.22, 1.16, 1.08]]); for (let k = 0; k < l; k++, x++) if (x >= 0 && x < W) K.mul(x, y, v); } yield* K.drop(700, 0, (x, y) => K.mul(x, y, 0.62)); yield* K.drop(300, 22, (x, y) => knot(K, x, y)); green(K, 420, () => [K.R(W), K.R(W)]); }],
  // what follows is worn by things under a metre (awnings, clothes, tools, animals): seen from close by, they keep the game's thirty-two points a metre
  cloth2: [M16, 0, 0, 0, 1, 1.4, function* (K) { const F = K.field(32); yield* K.each((x, y) => { const s = (x + (y >> 1)) % 4; K.set(x, y, [1.04, 1, 0.93, 0.98][s]); K.mul(x, y, y % 16 === 0 ? [0.84, 0.82, 0.84] : y % 16 === 1 ? 1.08 : 1); K.mul(x, y, F(x, y) > 0.6 ? [1.05, 1.03, 0.98] : F(x, y) < 0.4 ? [0.93, 0.93, 0.97] : 1); }); }],
  cloth3: [M32, 0, 0, 0, 1, 2, function* (K) { const F = K.field(32); yield* K.each((x, y) => { const over = ((x >> 1) + (y >> 1)) % 2; K.set(x, y, over ? (x % 2 ? 1.06 : 1) : y % 2 ? 0.9 : 0.97); const f = F(x, y); K.mul(x, y, f > 0.58 ? [1.07, 1.04, 0.99] : f < 0.42 ? [0.88, 0.88, 0.94] : 1); }); yield* K.drop(140, 9, (x, y) => { for (let k = 0; k < 4; k++) K.mul(x + k, y, k % 2 ? 1.16 : 0.8); }); }],
  iron3: [M32, 0, 0, 0, 1, 1.4, function* (K) { const F = K.field(16); yield* K.each((x, y) => { const f = F(x, y); K.set(x, y, f > 0.6 ? [1.12, 1.12, 1.18] : f < 0.4 ? [0.86, 0.86, 0.9] : 1); }); yield* K.drop(6000, 5, (x, y) => { K.mul(x, y + 1, 1.26); K.mul(x + 1, y + 1, 1.2); K.mul(x - 1, y, 1.12); K.mul(x, y, 0.86); K.mul(x + 1, y - 1, 0.76); }); yield* K.drop(260, 0, (x, y) => { const n = 2 + K.R(5); for (let k = 0; k < n; k++) K.mul(x + K.R(4), y + K.R(3), [1.34, 0.92, 0.66]); }); }],
  soft3: [M32, 0, 0, 0, 1, 1.4, function* (K) { const F = K.field(32); yield* K.each((x, y) => { const f = F(x, y); K.set(x, y, f > 0.58 ? [1.06, 1.02, 0.95] : f < 0.42 ? [0.9, 0.9, 0.96] : 1); }); yield* K.drop(5000, 6, (x, y) => { K.mul(x, y, 0.84); K.mul(x + 1, y, 0.9); K.mul(x, y - 1, 1.1); }); yield* K.drop(90, 0, (x, y) => { const l = 4 + K.R(8); for (let k = 0; k < l; k++) K.mul(x + k, y + (k >> 1), 0.88); }); }],
  brick3: [M32, 0.12, 0.14, 0.2, 0.125, 1.2, function* (K) { for (let row = 0, y = 0; y < W; y += 4, row++, yield) for (let x = (row % 2) * 4; x < W + (row % 2) * 4; x += 8) { K.rect(x, y, 8, 4, 1); K.rect(x, y, 8, 1, [0.72, 0.68, 0.68], 0); K.rect(x, y, 1, 4, [0.72, 0.68, 0.68], 0); K.block(x + 1, y + 1, 7, 3); K.tint(x + 1, y + 3, 7, 1, 1.12); K.tint(x + 7, y + 1, 1, 3, 0.88); if (K.r() < 0.3) K.mul(x + 1 + K.R(6), y + 1 + K.R(2), 0.78); } }],
  wool3: [M32, 0, 0, 0, 1, 1.4, function* (K) { yield* K.each((x, y) => K.set(x, y, [0.86, 0.85, 0.9])); yield* K.drop(9000, 3.6, (x, y) => { K.rect(x - 1, y - 1, 3, 3, 1); K.set(x - 1, y + 1, [1.12, 1.1, 1.04]); K.set(x, y + 1, [1.14, 1.12, 1.05]); K.set(x + 1, y - 1, 0.88); K.set(x, y, 0.94); }); }],
  feath3: [M32, 0.09, 0.08, 0, 0.12, 1.4, function* (K) { for (let row = 0, y = 0; y < W; y += 4, row++, yield) for (let x = (row % 2) * 2; x < W + (row % 2) * 2; x += 4) { K.block(x, y, 4, 4); K.rect(x, y, 4, 4, 1); K.rect(x, y, 4, 1, [0.82, 0.82, 0.88], 0); K.set(x, y + 1, 0.9); K.set(x + 2, y + 1, 1.12); K.set(x + 2, y + 2, 1.1); K.set(x + 1, y + 3, 1.05); } }],
};
export function* drawTiles() {
  const N = MTILE_DEF.length, data = new Uint8Array(W * W * 4 * N), ids = new Uint8Array(W * W * 2 * N), A = new Float32Array(N * 4), B = new Float32Array(N * 4), old = MTILE.u.uTlId.value.image.data, oA = MTILE.u.uTlA.value, oB = MTILE.u.uTlB.value;
  for (const [l, d] of MTILE_DEF.entries()) {
    yield;
    const o = l * W * W, P = PAINT[d.name], px = (i, r, g, b, a) => { data[(o + i) * 4] = Math.min(255, Math.round(r * 127.5)); data[(o + i) * 4 + 1] = Math.min(255, Math.round(g * 127.5)); data[(o + i) * 4 + 2] = Math.min(255, Math.round(b * 127.5)); data[(o + i) * 4 + 3] = a; };
    if (!P) { for (let i = 0; i < W * W; i++) { const v = MTILE.mult[o + i] / 127.5; px(i, v, v, v, 255); } ids.set(old.subarray(o * 2, (o + W * W) * 2), o * 2); A.set([oA[l * 4], oA[l * 4 + 1], oA[l * 4 + 2], 0], l * 4); B.set([0, oB[l * 4 + 1], oB[l * 4 + 2], oB[l * 4 + 3]], l * 4); continue; }
    const [t, amp, hue, odd, blk, fade, draw] = P, K = kit(41000 + l * 977); yield* draw(K); yield; let sum = 0; const c = K.c;
    for (let i = 0; i < c.length; i++) c[i] = Math.pow(Math.max(0, c[i]), 1.9); // written as the eye reads it, multiplied in light
    for (let i = 0; i < W * W; i++) sum += c[i * 3] * 0.2126 + c[i * 3 + 1] * 0.7152 + c[i * 3 + 2] * 0.0722; const k = (W * W) / sum; // the mean stays 1: a wall keeps its brightness
    for (let i = 0; i < W * W; i++) px(i, c[i * 3] * k, c[i * 3 + 1] * k, c[i * 3 + 2] * k, Math.round(K.a[i] * 255)); yield; ids.set(K.id, o * 2); A.set([1 / (W * t), amp, odd, hue], l * 4); B.set([0, blk, t, t * fade], l * 4);
  }
  const mk = (img, f) => { const x = new T.DataArrayTexture(img, W, W, N); x.format = f; x.type = T.UnsignedByteType; x.wrapS = x.wrapT = T.RepeatWrapping; x.magFilter = T.NearestFilter; return x; };
  const tm = mk(data, T.RGBAFormat); tm.minFilter = T.LinearMipmapLinearFilter; tm.generateMipmaps = true; tm.anisotropy = 8; tm.needsUpdate = true; const ti = mk(ids, T.RGFormat); ti.minFilter = T.NearestFilter; ti.generateMipmaps = false; ti.needsUpdate = true;
  return { lkTl: { value: tm }, lkTlId: { value: ti }, lkTA: { value: A }, lkTB: { value: B } };
}
export { MTILE_IDX as L } from "../engine/tiles.js";
