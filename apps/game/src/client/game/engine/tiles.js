import { T, rng } from "./boot.js";
import { R } from "./three-setup.js";

/* ---------- the materials' tiles: the ones chosen on the choice page (notes/maquette-jeu/choix/tex/21-tiles.js), drawn the same way ----------
   Per material ONE tile of 256 × 256 texels at its own grain (16 or 32 points a metre) that multiplies the box's colour (its mean is 1), and a
   second texture of the same size that says which block (stone, board, tile) each texel belongs to. The shader gives every block a tone from a
   hash of (which repeat of the tile, block): the joints repeat every 256 texels (8 or 16 m), the tones never do. Two texture reads and one hash.
   12-surfaces.js lays them on what is built, 13-nature-surfaces.js on the rock, the grass and the earth.
   `seed`: the tile's place in the choice page's list, so that each is drawn exactly as it was shown there. */
export const MTILE_W = 256, MTILE_DEF = [], MTILE_IDX = {};
const tileDef = (name, seed, o) => { MTILE_IDX[name] = MTILE_DEF.length; MTILE_DEF.push({ name, seed, run: "level", amp: 0, odd: 0, wear: 0, wearH: 0.75, blk: 0.25, ...o }); };
// what a tile is drawn with. g: the multiplier (as the screen shows it, 1 = the box's colour) · id: the block of each texel (0: none, a joint)
function tileKit(seed) {
  const PW = MTILE_W, g = new Float32Array(PW * PW).fill(1), id = new Uint8Array(PW * PW * 2), r = rng(seed), R = (n) => Math.floor(r() * n), w = (n) => ((n % PW) + PW) % PW;
  let nid = 0;
  const K = {
    g, id, r, R, W: PW,
    p: (x, y, v) => { g[w(y) * PW + w(x)] = v; },
    m: (x, y, v) => { g[w(y) * PW + w(x)] *= v; },
    rect: (x, y, ww, hh, v) => { for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) g[w(y + j) * PW + w(x + i)] = v; },
    mul: (x, y, ww, hh, v) => { for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) g[w(y + j) * PW + w(x + i)] *= v; },
    // a block: its texels share one tone of the hash. It may run over the tile's edge: the second byte says "I began in the tile before" (x: 1, y: 2),
    // so the whole block reads the same repeat of the tile and no seam shows every 256 texels
    block: (x, y, ww, hh) => { nid = (nid % 255) + 1; for (let j = y; j < y + hh; j++) for (let i = x; i < x + ww; i++) { const o = (w(j) * PW + w(i)) * 2; id[o] = nid; id[o + 1] = (i >= PW ? 1 : 0) | (j >= PW ? 2 : 0); } return nid; },
    sid: (x, y, v) => { if (x >= 0 && y >= 0 && x < PW && y < PW) id[(y * PW + x) * 2] = v; },
    pk: (a) => a[Math.floor(r() * a.length)],
  };
  // courses of blocks: rows of the heights given, blocks of wmin..wmax texels, a joint of jw texels under and left of each. Two joints never meet
  // within 2 texels from one row to the next. Returns the blocks [x, y, w, h] (inside the joints)
  K.masonry = ({ rows, wmin, wmax, joint = 0.9, jw = 1, bond = 0 }) => {
    const out = []; let prev = [], y = 0, n = 0;
    while (y < PW) {
      let h = K.pk(rows); if (PW - y - h < Math.min(...rows)) h = PW - y;
      const cuts = [], x0 = bond ? 0 : R(wmax), end = x0 + PW; let x = x0;
      while (x < end) {
        let bw = bond ? (x === 0 && n % 2 ? bond / 2 : bond) : wmin + R(wmax - wmin + 1);
        if (!bond) { while (prev.some((c) => Math.abs(c - ((x + bw) % PW)) < 3) && x + bw < end) bw++; if (end - x - bw < wmin) bw = end - x; }
        bw = Math.min(bw, end - x);
        K.rect(x, y, bw, jw, joint); K.rect(x, y, jw, h, joint);
        K.block(x + jw, y + jw, bw - jw, h - jw); out.push([x + jw, y + jw, bw - jw, h - jw]);
        x += bw; cuts.push(x % PW);
      }
      prev = cuts; y += h; n++;
    }
    return out;
  };
  // flagstones: rectangles of 1..max cells of u texels, packed without a grid showing
  K.flags = ({ u, max = 3, joint = 0.9, jw = 1, square = 0.25 }) => {
    const n = PW / u, used = new Uint8Array(n * n), out = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (used[j * n + i]) continue;
      let cw = 1 + R(max), ch = r() < square ? cw : 1 + R(max);
      for (let a = 1; a < cw; a++) if (used[j * n + ((i + a) % n)]) { cw = a; break; }
      for (let b = 1; b < ch; b++) if (used[((j + b) % n) * n + i]) { ch = b; break; }
      for (let b = 0; b < ch; b++) for (let a = 0; a < cw; a++) used[((j + b) % n) * n + ((i + a) % n)] = 1;
      K.rect(i * u, j * u, cw * u, jw, joint); K.rect(i * u, j * u, jw, ch * u, joint);
      K.block(i * u + jw, j * u + jw, cw * u - jw, ch * u - jw); out.push([i * u + jw, j * u + jw, cw * u - jw, ch * u - jw]);
    }
    return out;
  };
  // boards along U: rows bmin..bmax texels wide, cut in lengths lmin..lmax, a seam under each and at each end
  K.boards = ({ bmin, bmax, lmin, lmax, seam = 0.9, end = 0.93 }) => {
    const out = []; let y = 0;
    while (y < PW) {
      let b = bmin + R(bmax - bmin + 1); if (PW - y - b < bmin) b = PW - y;
      const x0 = R(lmax); for (let x = x0; x < x0 + PW;) { let l = lmin + R(lmax - lmin + 1); if (x0 + PW - x - l < lmin) l = x0 + PW - x; K.rect(x, y, l, 1, seam); K.rect(x, y + 1, 1, b - 1, end); K.block(x + 1, y + 1, l - 1, b - 1); out.push([x + 1, y + 1, l - 1, b - 1]); x += l; }
      y += b;
    }
    return out;
  };
  // runs of one tone along U, row by row (strands, grain)
  K.runs = (min, max, tones, y0 = 0, y1 = PW) => { for (let j = y0; j < y1; j++) for (let i = -R(max); i < PW;) { const n = min + R(max - min + 1), t = K.pk(tones); for (let k = 0; k < n; k++, i++) if (i >= 0 && i < PW) g[j * PW + i] *= t; } };
  // slow blobs that close on themselves (two octaves of value noise), cut in levels
  K.blotch = (cell, lv, mul = true) => {
    const lat = (c) => { const n = PW / c, a = Array.from({ length: n * n }, r); return (x, y) => { const X = x / c, Y = y / c, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, at = (p, q) => a[(q % n) * n + (p % n)]; return at(i, j) * (1 - fx) * (1 - fy) + at(i + 1, j) * fx * (1 - fy) + at(i, j + 1) * (1 - fx) * fy + at(i + 1, j + 1) * fx * fy; }; };
    const A = lat(cell), B = lat(cell / 2), th = lv.map((_, i) => 0.5 + ((i + 1) / lv.length - 0.5) * 0.42);
    const f = new Float32Array(PW * PW);
    for (let y = 0; y < PW; y++) for (let x = 0; x < PW; x++) { const n = A(x, y) * 0.7 + B(x, y) * 0.3; let k = 0; while (k < lv.length - 1 && n > th[k]) k++; f[y * PW + x] = k; if (mul) g[y * PW + x] *= lv[k]; }
    return f;
  };
  // things dropped at random but never on top of each other, and never in rows: a point is kept when no other stands within `gap` texels
  K.scatter = (gap, fn, tries = 30000) => {
    const cs = Math.max(2, Math.ceil(gap)), n = Math.ceil(PW / cs), grid = new Int16Array(n * n * 2).fill(-999); let k = 0;
    for (let t = 0; t < tries; t++) {
      const x = R(PW), y = R(PW), ci = Math.floor(x / cs), cj = Math.floor(y / cs); let ok = true;
      for (let b = -1; b <= 1 && ok; b++) for (let a = -1; a <= 1 && ok; a++) { const q = (((cj + b) % n + n) % n) * n + ((ci + a) % n + n) % n, gx = grid[q * 2], gy = grid[q * 2 + 1]; if (gx > -900) { let dx = Math.abs(gx - x), dy = Math.abs(gy - y); dx = Math.min(dx, PW - dx); dy = Math.min(dy, PW - dy); if (dx * dx + dy * dy < gap * gap) ok = false; } }
      if (!ok) continue; grid[(cj * n + ci) * 2] = x; grid[(cj * n + ci) * 2 + 1] = y; fn(x, y, k++);
    }
    return k;
  };
  // a crack: a broken line of dark texels going down from (x, y)
  K.crack = (x, y, len, v = 0.86, drift = 0.4) => { for (let k = 0; k < len; k++) { K.m(x, y - k, v); if (r() < drift) x += r() < 0.5 ? -1 : 1; } };
  return K;
}
export const MTILE = { stat: {}, u: { uTl: { value: null }, uTlId: { value: null }, uTlA: { value: null }, uTlB: { value: null } }, mult: null };
// one tile alone as a plain map (the grass has its own material, 25-land.js): the same texels, × 2 in the material's colour
export function tileMap(name) {
  const PW = MTILE_W, o = MTILE_IDX[name] * PW * PW, d = new Uint8Array(PW * PW * 4);
  for (let i = 0; i < PW * PW; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = MTILE.mult[o + i]; d[i * 4 + 3] = 255; }
  const t = new T.DataTexture(d, PW, PW, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t;
}
/* the shader's side, shared by every material that reads a tile: tile(layer, where in metres, its two screen derivatives) → the multiplier.
   - far away the drawing fades to its mean before it turns to noise: whole when what must stay readable is 1.5 screen pixels wide, gone at 0.75
     (the slant counts a quarter, what the anisotropy takes);
   - each block takes its tone, five steps, and one in ten stands out; the tones fade where a block is smaller than a screen pixel. */
export let MTILE_GLSL;

export function* init() {
/* t: metres per texel (0.0625 = 16 points a metre, 0.03125 = 32) · amp: how far a block's tone goes · odd: one block in ten stands out by that much
   blk: a block's size in metres (its tone fades when it is smaller than a screen pixel) · wear: a darker foot on walls, wearH metres high, ragged
   run: "level" courses, "grain" along the box's long side, "slope" down a roof · fade: the size in texels of what must stay readable (see tile() below)
   Contrast by role: what is background (walls, floors, rock, grass) stays within about 0.88..1.06 of its colour. */
{
  const PW = MTILE_W;
  const edge = (K, b, top, bot) => { const [x, y, w, h] = b; if (h < 3 || w < 3) return; if (top) K.mul(x, y + h - 1, w, 1, top); if (bot) K.mul(x, y, w, 1, bot); };
  const chip = (K, b, v = 0.9) => { const [x, y, w, h] = b, c = K.R(4); K.p(c & 1 ? x + w - 1 : x, c & 2 ? y + h - 1 : y, v); K.sid(c & 1 ? x + w - 1 : x, c & 2 ? y + h - 1 : y, 0); };
  // ramparts, towers, the gatehouse: fine dressed stone. Uneven courses (0.375 to 0.75 m), blocks of 0.6 to 1.75 m, a joint two texels wide with its
  // dark core, every block bevelled, chips, tool marks, a few cracks
  tileDef("wall3", 2, { t: 0.03125, amp: 0.085, odd: 0.1, wear: 0.16, wearH: 1, blk: 0.375, fade: 2, draw: (K) => {
    for (const b of K.masonry({ rows: [12, 16, 16, 20, 24], wmin: 20, wmax: 56, joint: 0.9, jw: 2 })) {
      const [x, y, w, h] = b; K.rect(x - 2, y - 2, w + 2, 1, 0.83); K.rect(x - 2, y - 2, 1, h + 2, 0.83);
      edge(K, b, 1.05, 0.95); K.mul(x, y, 1, h, 1.03); K.mul(x + w - 1, y, 1, h, 0.96);
      if (K.r() < 0.3) { chip(K, b, 0.86); chip(K, b, 0.86); }
      for (let k = K.R(4); k > 0; k--) { const cx = x + 2 + K.R(Math.max(1, w - 5)), cy = y + 2 + K.R(Math.max(1, h - 5)); K.m(cx, cy, 0.93); K.m(cx + 1, cy + 1, 0.93); }
      if (K.r() < 0.07 && h > 8) K.crack(x + 3 + K.R(Math.max(1, w - 6)), y + h - 2, h - 4, 0.85);
    }
  } });
  // the keep: drafted margins. Each block has a lit top and left, a shaded foot and right; courses of two heights (0.5 and 0.75 m)
  tileDef("keep3", 5, { t: 0.0625, amp: 0.05, odd: 0.05, wear: 0.1, wearH: 0.8, blk: 0.5, draw: (K) => { for (const b of K.masonry({ rows: [8, 8, 12], wmin: 14, wmax: 24, joint: 0.88 })) { const [x, y, w, h] = b; edge(K, b, 1.045, 0.95); K.mul(x, y, 1, h, 1.03); K.mul(x + w - 1, y, 1, h, 0.955); } } });
  // the yard: flagstones of 0.5 to 2 m laid without a grid showing, one in ten of another tone
  tileDef("flag2", 7, { t: 0.0625, amp: 0.05, odd: 0.05, blk: 0.5, draw: (K) => { K.flags({ u: 8, max: 4, joint: 0.9 }); } });
  // the streets: setts in rows of 0.2 to 0.3 m, two wheel ruts along the street every 2 m
  tileDef("cob3", 11, { t: 0.0625, amp: 0.08, odd: 0.1, blk: 0.2, draw: (K) => {
    for (const [x, y, w, h] of K.masonry({ rows: [3, 4, 4, 5], wmin: 4, wmax: 9, joint: 0.86 })) { if (w > 2 && h > 2) { K.m(x, y + h - 1, 1.05); K.m(x + w - 1, y, 0.94); } }
    for (let y = 12; y < PW; y += 32) for (const o of [0, 9]) K.mul(0, y + o, PW, 3, 0.955);
  } });
  // plaster that peels: trowel strokes (a lit run over a shaded one), hair cracks, streaks of rain, and where it fell the bricks under it
  // (drawn brick by brick, a lit rim on the plaster's edge)
  const strokes = (K, n) => { for (let i = 0; i < n; i++) { const x = K.R(PW), y = K.R(PW), l = 5 + K.R(10); for (let k = 0; k < l; k++) { K.m(x + k, y, 1.03); K.m(x + k + 1, y - 1, 0.972); } } };
  tileDef("plas3", 14, { t: 0.0625, wear: 0.12, wearH: 0.6, draw: (K) => {
    K.blotch(32, [0.965, 1, 1.02]); strokes(K, 170);
    for (let i = 0; i < 12; i++) K.crack(K.R(PW), K.R(PW), 8 + K.R(18), 0.89, 0.5);
    for (let i = 0; i < 16; i++) { const x = K.R(PW), y = K.R(PW), l = 10 + K.R(22); for (let k = 0; k < l; k++) K.m(x, y - k, 0.965); }
    K.scatter(54, (cx, cy) => {
      const rw = 6 + K.R(8), rh = 5 + K.R(7), cells = [];
      for (let j = -rh; j <= rh; j++) { const half = Math.round(rw * Math.sqrt(1 - (j * j) / (rh * rh + 1)) * (0.7 + K.r() * 0.3)); for (let i = -half; i <= half; i++) cells.push([cx + i, cy + j]); }
      const inside = new Set(cells.map(([a, b]) => a + "," + b));
      for (const [a, b] of cells) { const row = Math.floor(b / 3), col = Math.floor((a + (row % 2) * 3) / 6); K.p(a, b, (b % 3 + 3) % 3 === 0 || ((a + (row % 2) * 3) % 6 + 6) % 6 === 0 ? 0.74 : [0.82, 0.86, 0.9][((col * 7 + row * 13) % 3 + 3) % 3]); }
      for (const [a, b] of cells) if (!inside.has(a + "," + (b + 1))) K.p(a, b + 1, 0.93); else if (!inside.has(a + "," + (b - 1))) K.p(a, b - 1, 1.05);
    }, 400);
  } });
  // veined wood. Beams: long runs of grain, dark lines, knots
  const knot = (K, x, y) => { K.rect(x - 1, y - 1, 4, 3, 0.94); K.p(x, y, 0.78); K.p(x + 1, y, 0.78); K.p(x - 2, y, 1.05); K.p(x + 3, y, 1.05); };
  tileDef("tim3", 17, { t: 0.03125, run: "grain", draw: (K) => { K.runs(14, 60, [0.94, 0.98, 1, 1, 1.04]); for (let i = 0; i < 120; i++) { const x = K.R(PW), y = K.R(PW), l = 10 + K.R(30); for (let k = 0; k < l; k++) K.p(x + k, y, 0.82); } K.scatter(46, (x, y) => knot(K, x, y), 300); } });
  // planks (doors, furniture, floors): boards of 0.19 to 0.31 m, each its tone, a lit and a shaded edge, the grain, a knot on one in four, two nails at each end
  tileDef("wood3", 20, { t: 0.03125, run: "grain", amp: 0.07, odd: 0.05, blk: 0.19, draw: (K) => {
    for (const [x, y, w, h] of K.boards({ bmin: 6, bmax: 10, lmin: 56, lmax: 150, seam: 0.84, end: 0.88 })) {
      K.mul(x, y, w, 1, 1.05); K.mul(x, y + h - 1, w, 1, 0.95);
      for (let j = 1; j < h - 1; j++) for (let a = -K.R(20); a < w;) { const l = 8 + K.R(30), v = K.pk([0.94, 0.97, 1, 1, 1.03]); for (let k = Math.max(0, a); k < Math.min(w, a + l); k++) K.m(x + k, y + j, v); a += l; }
      if (K.r() < 0.25 && h > 5 && w > 12) knot(K, x + 4 + K.R(w - 9), y + 2 + K.R(h - 4));
      if (w > 8) { for (const yy of [y + 1, y + h - 2]) { K.p(x + 2, yy, 0.74); K.p(x + 3, yy, 0.74); K.p(x + 2, yy + 1, 1.06); } }
    }
  } });
  // roofs. Rows run along the ridge; the foot of a row is in the shade of the next
  // flat tiles: 0.25 to 0.375 m wide, a dark foot, a lit head; one tile in ten is of another firing
  tileDef("rtile2", 22, { t: 0.0625, amp: 0.08, odd: 0.1, blk: 0.25, draw: (K) => { for (const [x, y, w, h] of K.masonry({ rows: [6], wmin: 4, wmax: 6, joint: 0.93 })) { K.mul(x - 1, y - 1, w + 1, 1, 0.9); K.mul(x, y + h - 1, w, 1, 1.045); } } });
  // slates as fish scales: every slate's foot is cut round, rows shifted by half a slate
  tileDef("slate3", 26, { t: 0.0625, amp: 0.08, odd: 0.08, blk: 0.375, draw: (K) => {
    for (let row = 0, y = 0; y < PW; y += 6, row++) for (let x = (row % 2) * 4 - 8; x < PW; x += 8) { K.block(x, y, 8, 6); K.rect(x, y, 8, 1, 0.86); K.rect(x, y, 1, 6, 0.9); K.p(x + 1, y + 1, 0.86); K.p(x + 7, y + 1, 0.86); K.sid(x + 1, y + 1, 0); K.sid(x + 7, y + 1, 0); K.mul(x + 2, y + 5, 5, 1, 1.035); }
  } });
  // old thatch: strands down the slope, washed-out patches, each layer ends in a ragged shadow, dark strands
  const layers = (K, every, dark, lit) => { for (let x0 = 0; x0 < PW; x0 += every) { let o = 0; for (let y = 0; y < PW; y++) { if (K.r() < 0.35) o = Math.max(-2, Math.min(2, o + (K.r() < 0.5 ? -1 : 1))); K.m(x0 + o, y, dark); K.m(x0 + o + 1, y, lit); } } };
  tileDef("thatch3", 29, { t: 0.0625, run: "slope", draw: (K) => { K.runs(3, 12, [0.92, 0.97, 1, 1, 1.05]); K.blotch(32, [0.96, 1, 1.03]); layers(K, 16, 0.82, 1.06); for (let i = 0; i < 260; i++) { const x = K.R(PW), y = K.R(PW), l = 3 + K.R(5); for (let k = 0; k < l; k++) K.p(x + k, y, 0.84); } } });
  // cracked rock: beds that step along faults, cracks, chips with their lit edge
  const beds = (K, hmin, hmax, wmin, wmax, o) => {
    const out = []; let y = 0;
    while (y < PW) {
      let h = hmin + K.R(hmax - hmin + 1); if (PW - y - h < hmin) h = PW - y;
      const x0 = K.R(wmax); for (let x = x0; x < x0 + PW;) { let w = wmin + K.R(wmax - wmin + 1); if (x0 + PW - x - w < wmin) w = x0 + PW - x; const dy = K.R(3) - 1; K.block(x, y, w, h); K.rect(x, y + (y + dy >= 0 ? dy : 0), w, 1, o.bed); if (o.lit) K.mul(x, y + (y + dy >= 0 ? dy : 0) - 1, w, 1, o.lit); if (K.r() < o.joint) K.rect(x, y, 1, h, o.jv); out.push([x, y, w, h]); x += w; }
      y += h;
    }
    return out;
  };
  tileDef("rock3", 32, { t: 0.0625, amp: 0.08, odd: 0.08, blk: 0.5, draw: (K) => {
    for (const [x, y, w, h] of beds(K, 6, 16, 12, 44, { bed: 0.84, lit: 1.06, joint: 0.7, jv: 0.88 })) {
      if (K.r() < 0.3 && h > 6) K.crack(x + 2 + K.R(Math.max(1, w - 4)), y + h - 1, 3 + K.R(h - 4), 0.87, 0.5);
      for (let k = K.R(3); k > 0; k--) { const cx = x + 1 + K.R(Math.max(1, w - 3)), cy = y + 2 + K.R(Math.max(1, h - 3)); K.m(cx, cy, 1.07); K.m(cx + 1, cy, 1.07); K.m(cx, cy - 1, 0.92); }
    }
  } });
  // the top of a rock: cracked slabs, grit
  tileDef("rtop3", 34, { t: 0.0625, amp: 0.06, odd: 0.06, blk: 0.5, draw: (K) => { for (const b of K.flags({ u: 8, max: 4, joint: 0.88 })) { edge(K, b, 1.04, 0); if (K.r() < 0.4) chip(K, b, 0.88); } K.scatter(9, (x, y) => { K.p(x, y, 1.08); K.p(x, y - 1, 0.9); }, 1500); } });
  // grass in flower: blades, clover in patches, a flower here and there
  const blade = (K, x, y) => { const k = K.R(3); K.p(x, y, 0.9); K.p(x, y + 1, 0.95); K.p(x + (k === 0 ? -1 : k === 1 ? 1 : 0), y + 2, 1.09); if (K.r() < 0.4) { K.p(x + 1, y, 0.92); K.p(x + 2, y + 1, 1.07); } };
  tileDef("grass3", 45, { t: 0.0625, draw: (K) => {
    K.blotch(32, [0.97, 1, 1.025]); K.scatter(3.1, (x, y) => blade(K, x, y));
    K.scatter(30, (x, y) => { for (let k = 0; k < 9; k++) { const a = x + K.R(9) - 4, b = y + K.R(7) - 3; K.p(a, b, 0.88); K.p(a + 1, b, 0.88); K.p(a, b + 1, 1.06); } }, 600);
    K.scatter(17, (x, y) => { K.p(x, y, 1.22); K.p(x, y - 1, 0.86); }, 900);
  } });
  // packed earth: slow patches, stones with their shadow, specks. The choice page's tile has two cart ruts along x as well: the trails here turn
  // every way and a tile cannot follow them, so the ruts are left out
  const pebble = (K, x, y) => { const w = 1 + K.R(3); for (let k = 0; k < w; k++) { K.p(x + k, y, 1.1); K.p(x + k, y - 1, 0.88); } };
  tileDef("earth3", 48, { t: 0.0625, draw: (K) => { K.blotch(32, [0.965, 1, 1.03]); K.scatter(5, (x, y) => pebble(K, x, y)); for (let i = 0; i < 700; i++) K.m(K.R(PW), K.R(PW), 0.92); } });
  // a cloth's weave, for an awning or a banner (never on a letter)
  tileDef("cloth2", 49, { t: 0.0625, draw: (K) => { for (let y = 0; y < PW; y++) for (let x = 0; x < PW; x++) K.p(x, y, (y % 4 === 0 ? 0.96 : 1) * ((x + y) % 2 ? 0.98 : 1.015)); } });
  /* --- the trees (13-zz-trees.js): boughs dropped at random, never in rows, each its tone; leaves one by one under clumps of light and shade cut
     out of a noise; a bark of runs and knots --- */
  const bough = (K, x, y, w, lit, dark) => { const half = w >> 1, lean = K.R(3) - 1; for (let i = -half; i <= half; i++) { const dy = -Math.round((Math.abs(i) * (1 + K.r())) / 2) + (i * lean > 0 ? -1 : 0); K.p(x + i, y + dy, lit); K.p(x + i, y + dy - 1, 1); if (K.r() < 0.7) K.p(x + i, y + dy - 2, dark); } K.p(x, y + 1, lit); };
  const foliage = (K, cell, lv, rim, shade) => { const f = K.blotch(cell, lv), at = (x, y) => f[(((y % PW) + PW) % PW) * PW + (((x % PW) + PW) % PW)]; for (let y = 0; y < PW; y++) for (let x = 0; x < PW; x++) { const a = at(x, y); if (a > at(x, y + 1)) K.m(x, y, rim); else if (a > at(x, y - 1)) K.m(x, y - 1, shade); else if (a > at(x - 1, y) && (x + y) % 3) K.m(x, y, (rim + 1) / 2); } return f; };
  // fade: what must stay readable is a bough (3 texels high), a leaf (2)
  tileDef("needle3", 37, { t: 0.0625, amp: 0.07, blk: 0.3, fade: 3, draw: (K) => { K.rect(0, 0, PW, PW, 0.91); K.scatter(6.5, (x, y) => { K.block(Math.max(0, x - 4), Math.max(0, y - 3), 9, 5); bough(K, x, y, 3 + K.R(4) * 2, 1.13, 0.8); }); K.scatter(5, (x, y) => { K.m(x, y, 1.1); K.m(x, y - 1, 0.88); }, 4000); } });
  tileDef("leaf3", 40, { t: 0.0625, fade: 2, draw: (K) => { foliage(K, 8, [0.86, 0.95, 1.02, 1.08], 1.12, 0.84); K.scatter(4.4, (x, y) => { const v = K.r() < 0.5 ? 0.9 : 1.09; K.m(x, y, v); if (K.r() < 0.5) K.m(x + 1, y, v); else K.m(x, y + 1, v); }, 6000); } });
  tileDef("bark2", 42, { t: 0.0625, run: "grain", draw: (K) => { K.runs(5, 14, [0.86, 0.96, 1, 1.04, 1.1]); for (let i = 0; i < 500; i++) K.p(K.R(PW), K.R(PW), 0.78); K.scatter(40, (x, y) => knot(K, x, y), 300); } });
  // grain3 (12-zz-grain3.js). A finer cloth for pennants, flags and rugs: threads over and under two by two, a thicker thread here and there
  tileDef("cloth3", 50, { t: 0.03125, fade: 2, draw: (K) => {
    for (let y = 0; y < PW; y++) for (let x = 0; x < PW; x++) K.p(x, y, ((x >> 1) + (y >> 1)) % 2 ? (y % 2 ? 1.03 : 1) : x % 2 ? 0.955 : 0.98);
    for (let i = 0; i < 90; i++) { const x = K.R(PW), y = K.R(PW), l = 6 + K.R(20), up = K.r() < 0.5, v = K.pk([0.95, 1.04]); for (let k = 0; k < l; k++) { if (up) K.m(x, y + k, v); else K.m(x + k, y, v); } }
  } });
  // still water: the moat's drawing (strokes along x, darker, paler, a few glints: 25-land.js) at 32 points a metre instead of 4
  tileDef("water3", 51, { t: 0.03125, fade: 2, draw: (K) => {
    K.blotch(64, [0.93, 1, 1.05]);
    const stroke = (x, y, l, v) => { for (let k = 0; k < l; k++) { K.p(x + k, y, v); if (k > l * 0.25 && k < l * 0.7) K.p(x + k, y - 1, v); } };
    K.scatter(9, (x, y) => stroke(x, y, 6 + K.R(18), K.r() < 0.5 ? 1.13 : 0.84), 3000); K.scatter(26, (x, y) => stroke(x, y, 4 + K.R(5), 1.32), 400);
  } });
  // grain4: its tiles, one per kind (10-zz-grain4.js)
  // hammered iron: dents a few texels wide, lit on one side. On a near-black the steps are wide or they do not show
  tileDef("iron3", 52, { t: 0.03125, draw: (K) => { K.blotch(16, [0.94, 1, 1.05]); K.scatter(5, (x, y) => { K.m(x, y + 1, 1.16); K.m(x + 1, y + 1, 1.16); K.m(x - 1, y, 1.1); K.m(x, y, 0.9); K.m(x + 1, y, 0.86); K.m(x, y - 1, 0.84); }, 6000); } });
  // smooth dressed stone, for what is carved: grain and pits, no joint, so that the moulding's own edges stay the strongest lines
  tileDef("soft3", 53, { t: 0.03125, draw: (K) => { K.blotch(32, [0.965, 1, 1.02]); K.scatter(6, (x, y) => { K.m(x, y, 0.91); if (K.r() < 0.5) K.m(x + 1, y, 0.94); K.m(x, y - 1, 1.05); }, 5000); for (let i = 0; i < 120; i++) { const x = K.R(PW), y = K.R(PW), l = 3 + K.R(5); for (let k = 0; k < l; k++) K.m(x + k, y + (k >> 1), 0.955); } } });
  // bricks of 0.25 × 0.125 m, each its firing
  tileDef("brick3", 54, { t: 0.03125, amp: 0.1, odd: 0.12, blk: 0.125, draw: (K) => { for (const [x, y, w, h] of K.masonry({ rows: [4], bond: 8, wmin: 4, wmax: 8, joint: 0.74 })) { K.mul(x, y + h - 1, w, 1, 1.06); if (K.r() < 0.3) K.m(x + K.R(w), y + K.R(h), 0.88); } } });
  // a fleece: curls packed together, dark between them
    tileDef("wool3", 55, { t: 0.03125, draw: (K) => { K.rect(0, 0, PW, PW, 0.88); K.scatter(3.6, (x, y) => { K.rect(x - 1, y - 1, 3, 3, 0.98); K.p(x - 1, y + 1, 1.05); K.p(x, y + 1, 1.07); K.p(x + 1, y - 1, 0.92); K.p(x, y, 0.95); }, 12000); } });
    // feathers in rows, each over the next one's root
    tileDef("feath3", 56, { t: 0.03125, amp: 0.05, blk: 0.12, draw: (K) => { for (let row = 0, y = 0; y < PW; y += 4, row++) for (let x = (row % 2) * 2 - 4; x < PW; x += 4) { K.block(x, y, 4, 4); K.rect(x, y, 4, 1, 0.92); K.p(x, y + 1, 0.94); K.p(x + 2, y + 1, 1.04); K.p(x + 2, y + 2, 1.04); } } });
}
{
  const PW = MTILE_W, N = MTILE_DEF.length, mult = new Uint8Array(PW * PW * N), ids = new Uint8Array(PW * PW * N * 2), A = new Float32Array(N * 4), B = new Float32Array(N * 4);
  for (const [l, d] of MTILE_DEF.entries()) {
    yield;
    const K = tileKit(9000 + d.seed * 131); d.draw(K);
    // drawn as the screen shows it, multiplied in linear light, the mean put back to 1 (every box keeps its brightness); stored as half (a byte holds 0..2)
    let sum = 0, lo = 9, hi = 0; const a = K.g;
    for (let i = 0; i < a.length; i++) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); a[i] = Math.pow(a[i], 2.2); sum += a[i]; }
    const mean = sum / a.length, o = l * PW * PW, k = Math.pow(1 / mean, 1 / 2.2);
    for (let i = 0; i < a.length; i++) mult[o + i] = Math.max(0, Math.min(255, Math.round((a[i] / mean) * 127.5)));
    ids.set(K.id, o * 2);
    // range: the darkest and the lightest texel as the screen shows them, before the blocks' tones (± amp, ± odd)
    MTILE.stat[d.name] = { points: Math.round(1 / d.t), range: [+(lo * k).toFixed(3), +(hi * k).toFixed(3)], amp: d.amp, odd: d.odd, repeat: PW * d.t };
    A.set([1 / (PW * d.t), d.amp, d.odd, d.wear], l * 4); B.set([d.wearH, d.blk, d.t, d.t * (d.fade ?? 1)], l * 4);
  }
  const mk = (data, fmt) => { const t = new T.DataArrayTexture(data, PW, PW, N); t.format = fmt; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.NearestFilter; return t; };
  // a floor, a roof are seen at a slant (the camera's pitch is 0.4: 1 pixel down for 2.5 across): without anisotropy they would blur long before a wall does
  const tm = mk(mult, T.RedFormat); tm.minFilter = T.LinearMipmapLinearFilter; tm.generateMipmaps = true; tm.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy()); tm.needsUpdate = true;
  const ti = mk(ids, T.RGFormat); ti.minFilter = T.NearestFilter; ti.generateMipmaps = false; ti.needsUpdate = true;
  MTILE.mult = mult; MTILE.u.uTl.value = tm; MTILE.u.uTlId.value = ti; MTILE.u.uTlA.value = A; MTILE.u.uTlB.value = B;
}
/* the shader's side, shared by every material that reads a tile: tile(layer, where in metres, its two screen derivatives) → the multiplier.
   - far away the drawing fades to its mean before it turns to noise: whole when what must stay readable is 1.5 screen pixels wide, gone at 0.75
     (the slant counts a quarter, what the anisotropy takes);
   - each block takes its tone, five steps, and one in ten stands out; the tones fade where a block is smaller than a screen pixel. */
MTILE_GLSL = `precision highp sampler2DArray; uniform sampler2DArray uTl, uTlId; uniform vec4 uTlA[${MTILE_DEF.length}], uTlB[${MTILE_DEF.length}];
float tlHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float tile(int l, vec2 p, vec2 gx, vec2 gy) {
  vec4 A = uTlA[l], B = uTlB[l]; vec2 uv = p * A.x; float fl = float(l), la = length(gx), lb = length(gy), mpp = max(max(min(la, lb), max(la, lb) * 0.25), 1e-6);
  float m = mix(1.0, textureGrad(uTl, vec3(uv, fl), gx * A.x, gy * A.x).r * 2.0, smoothstep(0.75, 1.5, B.w / mpp)), tone = 0.0, far = 1.0 - smoothstep(0.35, 0.9, max(la, lb) / B.y);
  if (A.y + A.z > 0.0 && far > 0.0) { vec2 ib = floor(textureLod(uTlId, vec3(uv, fl), 0.0).rg * 255.0 + 0.5);
    if (ib.x > 0.5) { float h = tlHash(vec3(floor(uv) - vec2(mod(ib.y, 2.0), floor(ib.y * 0.5)) + 17.0, ib.x)); tone = (floor(h * 5.0) - 2.0) * 0.5 * A.y; float h2 = fract(h * 61.7); if (h2 > 0.9) tone += (h2 > 0.95 ? 1.0 : -1.0) * A.z; } }
  return m * (1.0 + tone * far);
}`;
}
