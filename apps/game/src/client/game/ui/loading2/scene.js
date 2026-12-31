import { Pen, bayer, clamp, draws, mix, mul } from "./pixels.js";

/* ---------- the kingdom as ARCHIVE-9 sees it: the view the arrival ends on (the town, the castle, the range), drawn by hand ----------
   Everything is painted once, twice over: in the half-light it is built in, then in the light of the hour. Each piece belongs to a step of the
   loading and shows by as much as that step has really run (p.land, p.castle, p.around). What moves is drawn at every picture, right after the
   piece it is on (q.live, in the piece's own pixels): so what stands in front of the piece hides it too. */
const STONE = { a: "#7d7d8c", b: "#6b6b75", c: "#5f5f69", hi: "#9a9aa8", lo: "#4a4a56" }, ROOF = [["#a63d36", "#c4544a", "#7c2b28"], ["#b5862c", "#d3a544", "#8a6420"], ["#2f6b70", "#43888c", "#204c52"], ["#74406e", "#91588a", "#532d50"], ["#8c4a2c", "#aa6240", "#66341f"]];
const HALF = "#a6afdc"; // the half-light, before the first image

export class Scene {
  constructor(L, sky, full = false) {
    this.L = L; this.sky = sky; this.full = full; const { W, H, v } = L;
    this.cx = v.x + v.w / 2; this.hz = v.y + Math.round(v.h * 0.66); this.W = W; this.H = H;
    this.pieces = []; this.born = new Map(); this.lamps = [];
    this.lit = sky.tint; this.dim = mul(sky.tint, HALF);
    this.k = clamp(v.h / 118, 0.62, 1.25); // how large the castle stands for the visor's height
    this.build();
  }
  // a piece painted in both lights. mode: rise (comes up out of the ground), stack (course by course), pop (a jump, when its turn comes)
  piece(step, a, b, mode, x, y, w, h, paint, depth = 1) {
    const cv = [this.dim, this.lit].map((l) => { const p = new Pen(w, h, l); paint(p); return p.cv; });
    const q = { step, a, b, mode, x: Math.round(x), y: Math.round(y), w, h, cv, depth, live: null }; this.pieces.push(q); return q;
  }
  build() {
    const { W, H, cx, hz, k, sky } = this, R = draws(9), S = (n) => Math.round(n * k);
    this.paintSky();
    // the far range: pale, in the mist, snow on its heads
    const ridge = (w, seed, base, amp, cell) => { const r = draws(seed), out = []; let h = base; for (let i = 0; i < w; i += cell) { h = clamp(h + (r() - 0.5) * amp, base - amp * 1.7, base + amp * 1.7); out.push(Math.round((h + (r() - 0.5) * amp * 0.5) / 2) * 2); } return out; };
    const heads = []; { const r = draws(17); for (let x = -10; x < W + 40; x += S(20) + r() * S(22)) heads.push([x, S(30) + r() * S(26), 0.62 + r() * 0.4]); }
    const cell = 4, far = Array.from({ length: Math.ceil(W / cell) }, (_, i) => Math.round(Math.max(S(20), ...heads.map(([x, h, s]) => h - Math.abs(i * cell - x) * s)) / 2) * 2), fh = Math.max(...far) + 2, air = mix(sky.sky[1], sky.fog, 0.35), rock = mix("#6a7696", air, 0.38), rock2 = mix("#56617f", air, 0.38), snow = mix("#f4f6fb", air, 0.12);
    this.piece("land", 0.1, 0.42, "rise", 0, hz - fh, W, fh + 4, (p) => far.forEach((h, i) => {
      const x = i * cell, y = fh - h, down = (far[i + 1] ?? h) < h; p.r(x, y, cell, h + 4, down ? rock2 : rock); if (i % 3 === 0) p.r(x, y + 6, 2, h, down ? rock : rock2);
      if (h > S(34)) { const s = Math.max(2, Math.round((h - S(33)) * 0.4 + (i % 2)) * 2); p.r(x, y, cell, s, down ? mix(snow, rock2, 0.4) : snow); }
      for (const [z, q] of [[18, 0.25], [11, 0.45], [5, 0.65]]) if (h > S(z)) p.r(x, fh - S(z) + ((i >> 1) % 3), cell, S(z) + 4, mix(rock, air, q));
    }), 0.4);
    // the near range on both sides, its strata, its firs; the valley opens on the castle
    for (const side of [-1, 1]) {
      const w = Math.ceil(W / 2 - S(38)), hs = ridge(w, side < 0 ? 21 : 34, S(40), S(11), 4), top = S(84), cols = ["#5d6470", "#535a66", "#666d78", "#6b5d52", "#5a616c", "#4d545f"];
      this.piece("land", 0.35, 0.8, "rise", side < 0 ? 0 : W - w, hz - top, w, top + 6, (p) => { for (let i = 0; i * 4 < w; i++) {
        const x = i * 4, d = side < 0 ? 1 - x / w : x / w, h = Math.round(clamp((hs[i] ?? 20) * (0.15 + 1.45 * d), 4, top - 2) / 2) * 2, y = top - h;
        for (let j = 0; j < h + 6; j += 4) p.r(x, y + j, 4, 4, cols[(((top - y - j) >> 2) + (i >> 3) + 12) % 6]);
        p.r(x, y, 4, 2, h > S(60) ? "#e9e9ee" : "#5b8a4e"); if (h > S(60)) p.r(x, y + 2, 4, 2, "#cfd4de"); else p.r(x + (i % 3), y + 2, 2, 1, "#4a7440"); if ((hs[i + 1] ?? 0) < (hs[i] ?? 0)) p.r(x + 3, y + 2, 1, h, "#434a55");
      } }, 0.7);
    }
    // the valley's floor, down to the bottom of the picture
    const gh = H - hz + 2;
    this.piece("land", 0, 0.22, "rise", 0, hz - 2, W, gh, (p) => {
      for (let j = 0; j < gh; j++) { const t = j / Math.max(40, gh); p.r(0, j, W, 1, mix("#5f9a4a", "#3f7a35", clamp(t * 1.6))); }
      const r = draws(3); for (let i = 0; i < W * gh * 0.012; i++) { const y = Math.floor(r() ** 0.7 * gh), x = Math.floor(r() * W); p.r(x, y, 1 + (y > 20 ? 1 : 0), 1, r() < 0.5 ? "#6fae55" : "#377030"); }
      p.r(0, 0, W, 2, "#74ad5e"); for (let i = 0; i < W; i += 5) p.r(i, 2, 1 + (i % 3), 1, "#74ad5e");
    }, 0.9);
    // the lake in the west, a brook in the east
    const lx = Math.round(cx - S(128)), lw = S(74), lh = S(13); this.lake = { x: lx, y: hz + S(4), w: lw, h: lh };
    this.piece("land", 0.72, 0.9, "stack", lx - 2, hz + S(4) - 1, lw + 4, lh + 3, (p) => { for (let j = 0; j < lh; j++) { const e = Math.round((1 - Math.sqrt(1 - ((j - lh / 2) / (lh / 2 + 0.6)) ** 2)) * lw * 0.3); p.r(1 + e, j, lw + 2 - 2 * e, 2, "#6b5a3a"); p.r(2 + e, j, lw - 2 * e, 1, j < 2 ? "#6db2d8" : mix("#3f86b8", "#235a86", j / lh)); } }, 0.95).live = this.ripples(9, 1, lw, lh, "#a9d6ee");
    this.fall = { x: Math.round(cx - S(100)), y: hz - S(38), h: S(45), w: Math.max(4, S(7)) };
    { const f = this.fall, w = S(42), h = S(43), r = draws(8), cols = ["#666d78", "#5d6470", "#535a66", "#5a616c"]; this.piece("land", 0.4, 0.82, "rise", f.x - S(20), hz - h, w, h + 4, (p) => { for (let i = 0; i < w; i += 4) { const y = i < 5 || i > w - 7 ? S(12) + Math.floor(r() * 5) * 2 : i > S(18) - 2 && i < S(28) ? 3 : Math.floor(r() * 3) * 2; for (let j = y; j < h + 4; j += 4) p.r(i, j, 4, 4, cols[((j >> 2) + (i >> 3)) & 3]); p.r(i, y, 4, 2, "#5b8a4e"); if (i === 0) p.r(0, y + 2, 1, h, "#7a828e"); } p.r(S(20) - 1, 6, 1, h, "#3a414c").r(S(20) + f.w, 6, 1, h, "#3a414c"); }, 0.72); }
    // firs at the foot of the range, cherry trees by the lake
    const tree = (step, a, x, y, kind, z = 1, depth = 1.1) => {
      const r = Math.round, w = r((kind === "fir" ? 9 : 12) * z), h = r((kind === "fir" ? 13 : 12.5) * z);
      if (kind === "fir") { this.piece(step, a, 1, "pop", x - w / 2, y - h, w, h, (p) => { p.r(w / 2 - 1, h - 3, 2, 3, "#4a2f18"); for (let j = 0; j < h - 2; j++) { const ww = 1 + r(((j % 4) + (j * w) / h) * 0.62); p.r(w / 2 - ww / 2, j, ww, 1, j % 4 === 3 ? "#1f4a2c" : "#2f6b3c"); } }, 1); return; }
      // a round tree: four balls of leaves, lit from the upper left, dark underneath, a few leaves out of place
      const c = kind === "pink" ? ["#e08aa8", "#f8c3d3", "#b8607e", "#96486a"] : ["#357f42", "#62b45c", "#235c33", "#194527"], ch = h - Math.max(2, r(h * 0.2)), tw = Math.max(2, r(w / 7)), rr = draws(w * 31 + h);
      const balls = [[0.5, 0.33, 0.33], [0.26, 0.56, 0.26], [0.74, 0.58, 0.26], [0.5, 0.68, 0.32]].map(([a, b, d]) => [a * w, b * ch, d * w, d * ch * 1.02]);
      this.piece(step, a, 1, "pop", x - w / 2, y - h, w, h, (p) => {
        p.r(w / 2 - tw / 2, ch - 2, tw, h - ch + 2, "#5a3a1e").r(w / 2 + tw / 2 - 1, ch - 2, 1, h - ch + 2, "#3d2612");
        for (let j = 0; j < ch; j++) for (let i = 0; i < w; i++) {
          let k = null; for (const [a, b, u, v] of balls) { const m = (i + 0.5 - a) / u, n = (j + 0.5 - b) / v; if (m * m + n * n > 1) continue; const l = m * 0.45 + n * 0.9 + (rr() - 0.5) * 0.3; if (k === null || l < k) k = l; }
          if (k !== null) p.r(i, j, 1, 1, k < -0.42 ? c[1] : k < 0.38 ? c[0] : k < 0.78 ? c[2] : c[3]);
        }
      }, depth);
    };
    for (let i = 0; i < W / 9; i++) { const x = R() * W, d = Math.abs(x - cx); if (d < S(74)) continue; const a = 0.62 + R() * 0.34, y = hz + 3 + R() * 4, z = 0.7 + R() * 0.5; if (Math.abs(x - this.fall.x - this.fall.w / 2) < S(7) + 5) continue; // (none before the falls, none in the lake)
      tree("land", a, x, x > lx - 3 && x < lx + lw ? Math.min(y, hz + S(4) - 1) : y, "fir", z); }
    this.castle(S); this.town(S, tree, R);
    this.pieces.sort((a, b) => a.depth - b.depth || (a.depth >= 1 ? a.y + a.h - (b.y + b.h) : 0));
    this.pieces.forEach((q, i) => (q.i = i));
  }
  paintSky() {
    const { W, H, hz, sky } = this, n = 9, to = Math.max(40, hz - 6), band = [];
    for (let i = 0; i < n; i++) { const f = (i / (n - 1)) * 2, j = Math.min(1, Math.floor(f)); band.push(mix(sky.sky[j], sky.sky[j + 1], f - j)); }
    const from = this.full ? 0 : Math.max(0, this.L.v.y - 26), p = new Pen(W, H); p.r(0, 0, W, H, band[0]);
    for (let y = from; y < H; y++) { const f = clamp((y - from) / (to - from)) * (n - 1), i = Math.floor(f), t = f - i; p.r(0, y, W, 1, band[i]); if (i < n - 1 && t > 0.55) p.dots(0, y, W, 1, band[i + 1], (t - 0.55) / 0.45); }
    this.skyCv = p.cv; this.band = band;
    const r = draws(12); this.stars = Array.from({ length: 90 }, () => [Math.floor(r() * W), Math.floor(r() * (hz - 30)), r(), r() < 0.12]);
    // clouds: flat bottoms, stepped heads
    this.clouds = Array.from({ length: 7 }, (_, i) => { const w = 26 + Math.floor(r() * 34), h = 7 + Math.floor(r() * 6), q = new Pen(w, h); const c = sky.cloud, lo = mix(sky.cloud, sky.sky[1], 0.35); let x = 0; while (x < w) { const b = 4 + Math.floor(r() * 7), e = Math.sin((Math.PI * (x + b / 2)) / w), t = Math.round(h * (1 - e * (0.55 + r() * 0.45))); q.r(x, Math.min(h - 2, t), b, h, c); x += b; } q.r(0, h - 2, w, 2, lo); q.r(3, h - 1, w - 7, 1, lo); return { cv: q.cv, w, x: r() * (W + 60), y: Math.max(2, Math.round(this.L.v.y + 4 + (i / 7) * this.L.v.h * 0.36 - (this.full && i % 2 ? 24 : 0))), s: 1.2 + r() * 2.2 }; });
  }
  castle(S) {
    const { cx, hz } = this, b = hz + S(9);
    const wall = (p, x, y, w, h, tone = STONE) => { p.r(x, y, w, h, tone.a); for (let j = 3; j < h; j += 4) for (let i = (j >> 2) % 2 ? 0 : 4; i < w; i += 8) p.r(x + i, y + j, Math.min(4, w - i), 1, tone.b); if (w > 7 && w < 60) { const s = Math.round(w * 0.7); p.r(x + s, y, w - s, h, "#70707e").dots(x + s - 1, y, 1, h, "#70707e", 0.5); for (let j = 5; j < h; j += 8) p.r(x + s, y + j, w - s, 1, tone.c); } p.r(x, y, 1, h, tone.hi).r(x + w - 1, y, 1, h, tone.lo); };
    const teeth = (p, x, y, w) => { for (let i = 0; i + 2 <= w; i += 4) p.r(x + i, y, 2, 2, STONE.a).r(x + i, y, 2, 1, STONE.hi); };
    const cone = (p, x, y, w, h, c) => { for (let j = 0; j < h; j += 2) { const ww = Math.max(2, Math.round((w * (j + 2)) / h / 2) * 2); p.r(x + (w - ww) / 2, y + j, ww, 2, c[0]).r(x + (w - ww) / 2, y + j, Math.max(1, ww >> 2), 2, c[1]).r(x + (w + ww) / 2 - 1, y + j, 1, 2, c[2]).r(x + (w - ww) / 2, y + j + 1, ww, 1, c[2]); } };
    // behind the wall: the blue dome, the red hall, the clock tower
    // what they show over the wall, their windows included, stops above its teeth
    const over = S(17);
    { const w = S(30) & ~1, dh = S(13), dr = S(11), h = dh + dr + S(11), n = Math.max(2, Math.min(4, dr - 6)); this.piece("castle", 0.3, 0.55, "stack", cx - S(50), b - over - dr - dh, w, h, (p) => {
      const m = w / 2; wall(p, 1, dh, w - 2, h - dh, STONE); p.r(0, dh, w, 1, STONE.hi).r(0, dh + 1, w, 1, STONE.a).r(1, dh + 2, w - 2, 1, STONE.lo); // the drum, and the ledge the dome sits on
      for (let j = 1; j < dh; j++) { const ww = Math.max(4, Math.round((Math.sqrt(1 - (1 - (j + 0.5) / dh) ** 2) * (w - 4)) / 2) * 2), x = m - ww / 2; p.r(x, j, ww, 1, "#3f6fa0").r(x + ww * 0.14, j, ww * 0.24, 1, "#6a9ac8").dots(Math.round(x + ww * 0.38), j, 2, 1, "#6a9ac8", 0.5).r(x + ww * 0.8, j, ww - Math.round(ww * 0.8), 1, "#2c5078").dots(Math.round(x + ww * 0.8) - 2, j, 2, 1, "#2c5078", 0.5); }
      p.r(3, dh - 1, w - 6, 1, "#2c5078").r(m - 1, 0, 2, 2, "#d9b84a"); for (const i of [0.18, 0.39, 0.61, 0.82]) p.r(Math.round(i * w) - 1, dh + 4, 2, n, "#2b2b35");
    }, 1); }
    { const w = S(34), rh = S(11), dr = S(9), h = rh + dr + S(11), n = Math.max(2, Math.min(4, dr - 4)); this.piece("castle", 0.38, 0.6, "stack", cx + S(16), b - over - dr - rh, w, h, (p) => { wall(p, 2, rh, w - 4, h - rh); for (let j = 0; j < rh; j++) { const e = Math.round((1 - j / rh) * 5); p.r(e, j, w - 2 * e, 1, ROOF[0][j === 0 ? 1 : j % 3 === 2 ? 2 : 0]); } p.r(2, rh, w - 4, 1, STONE.lo); for (let i = 6; i < w - 6; i += 7) p.r(i, rh + 2, 3, n, "#2b2b35"); }, 1); }
    { const w = S(12), h = S(42); this.piece("castle", 0.45, 0.72, "stack", cx + S(44), b - h - S(4), w, h, (p) => { cone(p, 0, 0, w, S(12), ROOF[2]); wall(p, 1, S(12), w - 2, h); p.r(w / 2 - 2, S(16), 4, 4, "#e9e4d6").r(w / 2, S(16) + 1, 1, 2, "#33333b"); }, 1); }
    // the keep: the four corner turrets, its windows, the panel where the eye comes to rest
    const kw = S(38) & ~1, kh = S(62), kx = Math.round(cx - kw / 2), ky = b - kh; this.keep = { x: kx, y: ky, w: kw, h: kh };
    const tw = S(9), th = S(9);
    const panes = []; for (let j = 0; j < 2; j++) for (const i of [0.22, 0.42, 0.62, 0.8]) panes.push([2 + Math.round(kw * i) - 1, th + S(26) + j * S(7), 2, 3, j * 0.2 + i * 0.3]); // (two rows: the gate's towers stand before a third)
    const keep = this.piece("castle", 0.42, 1, "stack", kx - 2, ky - th, kw + 4, kh + th, (p) => {
      wall(p, 2, th + 4, kw, kh); teeth(p, 2 + tw, th + 2, kw - 2 * tw); p.r(2, th + S(22), kw, 1, STONE.hi).r(2, th + S(40), kw, 1, STONE.hi);
      for (const x of [0, kw + 4 - tw]) { cone(p, x - 0, 0, tw, th, ROOF[0]); wall(p, x, th, tw, S(16)); p.r(x + tw / 2 - 1, th + 5, 2, 3, "#2b2b35"); p.r(x + 1, th + S(16), tw - 2, 1, STONE.lo); }
      for (const [x, y, w, h] of panes) p.r(x, y, w, h, "#2b2b35");
    }, 1);
    keep.live = (c, o) => { this.flag(c, o, kw / 2 + 2, th + 3, S(3) + 11, 11, 5); this.burn(c, o, panes); };
    const ew = S(20) & ~1, eh = Math.max(6, S(9)), ex = Math.round(cx - ew / 2), ey = ky + S(9); this.eye = { x: ex, y: ey, w: ew, h: eh };
    this.piece("castle", 0.86, 0.98, "stack", ex - 1, ey - 1, ew + 2, eh + 2, (p) => { p.r(0, 0, ew + 2, eh + 2, "#9a9aa8").r(1, 1, ew, eh, "#0a0a0d"); }, 1.01);
    // the curtain wall, its two towers, the gate, the moat before it
    const ww = S(136) & ~1, wh = S(17), wx = Math.round(cx - ww / 2);
    this.piece("castle", 0, 0.3, "stack", wx, b - wh, ww, wh + 2, (p) => { wall(p, 0, 3, ww, wh); teeth(p, 0, 1, ww); p.r(0, 3, ww, 1, STONE.hi).r(0, 6, ww, 1, STONE.lo); for (let i = 10; i < ww - 8; i += 14) if (Math.abs(i - ww / 2) > S(20) + 2 && Math.abs(i - ww / 2) < S(56)) p.r(i, 9, 1, 4, "#2b2b35"); }, 1.02);
    for (const s of [-1, 1]) { const w = S(17), h = S(40), x = Math.round(cx + s * S(66) - w / 2), pane = [[Math.round(w / 2 - 1), S(20), 2, 4, 0.5]]; this.piece("castle", 0.18, 0.5, "stack", x, b - h, w, h + 3, (p) => { cone(p, 0, 0, w, S(14), s < 0 ? ROOF[3] : ROOF[2]); wall(p, 2, S(14), w - 4, h); p.r(1, S(14), w - 2, 2, STONE.lo).r(w / 2 - 1, S(20), 2, 4, "#2b2b35").r(w / 2 - 1, S(29), 2, 4, "#2b2b35"); }, 1.03).live = (c, o) => { this.flag(c, o, Math.floor(w / 2), 1, 9, 8, 4); this.burn(c, o, pane); }; }
    for (const s of [-1, 1]) { const w = S(11), h = S(25), x = cx + s * S(14) - w / 2; this.piece("castle", 0.12, 0.42, "stack", x, b - h, w, h + 3, (p) => { teeth(p, 0, 0, w); wall(p, 0, 2, w, h); }, 1.04).live = (c, o) => this.banner(c, o, w / 2, h - S(20), S(5), S(13)); }
    { const w = S(18), h = S(18); this.piece("castle", 0.2, 0.45, "stack", cx - w / 2, b - h, w, h + 3, (p) => { wall(p, 0, 0, w, h + 3); p.r(3, S(5), w - 6, h, "#16161c").r(4, S(5) - 1, w - 8, 1, "#16161c"); for (let i = 5; i < w - 4; i += 3) p.r(i, S(5), 1, h - 5, "#3a3a46"); for (let j = S(8); j < h; j += 4) p.r(3, j, w - 6, 1, "#3a3a46"); }, 1.045); }
    this.base = b;
    // the moat leaves the lake at the foot of the west tower and ends, rounded, past the east one
    const mx = Math.round(cx - S(66) - S(17) / 2) + 2, mw = Math.round(cx + S(80)) - mx, mh = Math.max(3, S(5)); this.moat = { x: mx, y: b + 2, w: mw, h: mh };
    this.piece("land", 0.8, 0.95, "stack", mx, b + 2, mw, mh + 1, (p) => { for (let j = 0; j <= mh; j++) { const e = [2, 1, 0][Math.min(j, mh - j)] ?? 0; p.r(0, j, mw - e, 1, "#6b5a3a"); if (j < mh) p.r(0, j, mw - e - 1, 1, j ? "#2a6a9c" : "#1c4668"); } }, 1.05).live = this.ripples(0, 0, mw, mh, "#5fa2cc");
    // the road down from the drawbridge, wider as it comes to you
    const ry = b + 1, rh = this.H - ry;
    this.piece("around", 0, 0.12, "stack", 0, ry, this.W, rh, (p) => { const m = cx; for (let j = 0; j < rh; j++) { const w = Math.round(S(7) + j * 0.34) * 2; if (j < this.moat.h + 1) p.r(m - S(7), j, S(14), 1, j % 2 ? "#5a3a1e" : "#6b4527"); else { p.r(m - w / 2, j, w, 1, "#b3a88e").r(m - w / 2, j, 1, 1, "#7f7663").r(m + w / 2 - 1, j, 1, 1, "#7f7663"); const c = Math.max(2, Math.round(j / 10)); if (j % (c + 1) === 0) for (let i = ((j / (c + 1)) % 2) * 3; i < w - 3; i += 7) p.r(m - w / 2 + i, j, 4, 1, "#9b9079"); } } }, 1.06);
  }
  town(S, tree, R) {
    const { cx, W, H } = this, b = this.base, rows = [];
    const house = (x, y, w, roof, a, smoke) => {
      const wh = Math.round(w * 0.42), rh = Math.round(w * 0.42), h = wh + rh, X = Math.round(x - w / 2), Y = Math.round(y - h), c = ROOF[roof], e = Math.max(1, Math.round(w / 14));
      const y0 = 4 + rh, gw = Math.round(Math.max(2, w * 0.12)), gh = Math.round(Math.max(2, wh * 0.28)), post = Math.round(w * 0.36), px = Math.round((e * 3 + post - gw) / 2), panes = [px, w - px - gw].map((x) => [x, Math.round(y0 + wh * 0.2), gw, gh, R()]), puff = smoke ? R() * 5 : 0;
      this.piece("around", a, 1, "pop", X, Y - 4, w, h + 4, (p) => {
        p.r(w * 0.72, 0, Math.max(2, w / 9), rh, "#6b6b75").r(w * 0.72, 0, Math.max(2, w / 9), 1, "#4a4a56");
        for (let j = 0; j < rh; j++) { const s = Math.round((1 - j / rh) * w * 0.2); p.r(s, 4 + j, w - 2 * s, 1, j % (e * 3) === e * 3 - 1 ? c[2] : j % (e * 3) === 0 ? c[1] : c[0]); }
        p.r(e * 2, y0, w - e * 4, wh, "#e6e0d0").r(e * 2, y0, w - e * 4, e, "#b8b09c").r(e * 2, y0 + wh - e, w - e * 4, e, "#7d7d8c");
        for (const x of [e * 2, post, w - post - e, w - e * 3]) p.r(x, y0, e, wh, "#4a3020"); // (the same on both sides, the corner ones at the wall's own ends)
        p.r(e * 2, y0 + wh * 0.45, w - e * 4, e, "#4a3020");
        p.r(post + e, y0 + wh * 0.4, w - 2 * (post + e), wh * 0.6, "#5a3a1e"); for (const [x, y, ww, hh] of panes) p.r(x, y, ww, hh, "#2b2b35");
      }, 1.1).live = (c, o) => { if (o.p.around > a + 0.05) this.burn(c, o, panes, true); if (smoke && o.p.around > Math.max(0.3, a + 0.06)) this.smoke(c, o, Math.round(w * 0.72) + 1, puff); };
    };
    const lamp = (x, y, a, z = 1) => { const h = Math.round(9 * z); this.piece("around", a, 1, "pop", x - 1, y - h, 3, h, (p) => p.r(1, 2, 1, h, "#2b2b35").r(0, 0, 3, 3, "#2b2b35").r(1, 1, 1, 1, "#ffc46b"), 1.1); this.lamps.push([Math.round(x), y - h + 1, a]); };
    // rows of houses, larger as they come to you; the road stays open
    let y = b + S(13), w = S(17), row = 0;
    while (y - w * 0.8 < H) { const half = S(7) + (y - b) * 0.34 + 4, gap = w * 1.22; for (const s of [-1, 1]) for (let i = 0; ; i++) { const x = cx + s * (half + w * 0.62 + i * gap + (R() - 0.5) * w * 0.25); if (x < -w || x > W + w) break; if (row === 0 && s < 0 && x < this.lake.x + this.lake.w + w * 0.4 && x > this.lake.x - w) { tree("around", 0.3 + R() * 0.4, x, y + 1, "pink", 0.9); continue; } if (R() < 0.16 && i > 0) { tree("around", 0.3 + R() * 0.5, x, y, R() < 0.4 ? "pink" : "leaf", 0.7 + w / 34); continue; } rows.push([x, y + Math.round((R() - 0.5) * 3), Math.round(w * (0.92 + R() * 0.2)), Math.floor(R() * 5), R()]); }
      for (const s of [-1, 1]) lamp(cx + s * (half - 2), y + 1, 0.2 + row * 0.14, 0.8 + w / 60); y += w * 0.95; w *= 1.38; row++; }
    rows.forEach(([x, yy, ww, roof, r]) => house(x, yy, ww, roof, clamp(0.14 + (Math.abs(x - cx) / W) * 0.9 + r * 0.16, 0, 0.93), r > 0.78));
    // who lives there: [x offset at the wall's foot, way, speed, colour, start]
    this.folk = Array.from({ length: 9 }, (_, i) => ({ s: i % 2 ? 1 : -1, o: 0.25 + R() * 0.6, v: 2 + R() * 2.4, c: ["#b3202f", "#3f6fa0", "#d9b84a", "#e9e4d6", "#74406e"][i % 5], t: R() * 60 }));
    this.birds = Array.from({ length: 6 }, (_, i) => [i * 9 + R() * 5, R() * 9, R()]);
  }
  // p: how much of each step shows · light: 0 half-light … 1 the hour's · now: seconds · px: the look to the side, -1 … 1
  draw(c, now, p, light, px, still) {
    const g = light >= 1 ? 1 : 0; this.pass(c, now, p, g, px, still);
    if (light <= 0 || light >= 1) return;
    // the light comes across from where the sun stands, on a stepped front
    const { W, H } = this, B = 6, left = this.sky.way < 0.5, f = light * 1.35;
    c.save(); c.beginPath();
    for (let y = 0; y < H; y += B) for (let x = 0; x < W; x += B) { const d = (left ? 1 - x / W : x / W) + bayer(x / B, y / B) * 0.35; if (d < f) c.rect(x, y, B, B); }
    c.clip(); this.pass(c, now, p, 1, px, still); c.restore();
  }
  pass(c, now, p, g, px, still) {
    const { W, hz, sky, L } = this, off = (d) => Math.round(-px * d * 3), lit = g === 1;
    c.drawImage(this.skyCv, 0, 0);
    if (sky.stars > 0) for (const [x, y, r, big] of this.stars) { if (r > sky.stars) continue; const on = still || Math.sin(now * (1 + r * 2) + r * 40) > -0.6; if (!on) continue; c.fillStyle = "#dfe6ff"; c.fillRect(x, y, 1, 1); if (big) { c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3); } }
    { const w = Math.max(0, sky.way), x0 = 0.88 - 0.76 * w, x = Math.round(L.v.x + L.v.w * (Math.abs(x0 - 0.5) < 0.16 ? (x0 >= 0.5 ? 0.66 : 0.34) : x0)), y = Math.round(hz - 16 - Math.sin(Math.PI * w) * L.v.h * 0.36), r = 7; c.fillStyle = mix(this.band[4], sky.orb, 0.3); c.fillRect(x - r - 3, y - r, 2 * r + 6, 2 * r); c.fillRect(x - r, y - r - 3, 2 * r, 2 * r + 6); c.fillStyle = sky.orb; c.fillRect(x - r, y - r + 2, 2 * r, 2 * r - 4); c.fillRect(x - r + 2, y - r, 2 * r - 4, 2 * r); if (!sky.day) { c.fillStyle = mix(sky.orb, "#8a96c0", 0.5); c.fillRect(x - 3, y - 3, 3, 3); c.fillRect(x + 2, y + 1, 2, 2); } }
    for (const q of this.clouds) c.drawImage(q.cv, Math.round(((q.x + (still ? 0 : now * q.s)) % (W + 70)) - 65) + off(0.2), q.y);
    let after = false;
    for (const q of this.pieces) {
      if (!after && q.depth >= 1) { after = true; this.water(c, now, p, g, off(0.72), still); }
      const k = clamp((p[q.step] - q.a) / (q.b - q.a)); if (k <= 0) { this.born.delete(q.i); continue; }
      const x = q.x + off(q.depth), cv = q.cv[g];
      if (q.mode === "rise") { const n = Math.min(q.h, Math.round((q.h * k) / 2) * 2); const y = q.y + q.h - n, o = x - q.x; if (n > 0) c.drawImage(cv, 0, 0, q.w, n, x, y, q.w, n);
        // looked at from the side it slides: its last column goes on to the picture's edge
        if (n > 0 && o > 0 && q.x === 0) c.drawImage(cv, 0, 0, 1, n, 0, y, o, n); if (n > 0 && o < 0 && q.x + q.w === W) c.drawImage(cv, q.w - 1, 0, 1, n, W + o, y, -o, n); }
      else if (q.mode === "stack") {
        const n = k < 1 ? Math.floor((q.h * k) / 2) * 2 : q.h, y0 = q.h - n; if (n > 0) c.drawImage(cv, 0, y0, q.w, n, x, q.y + y0, q.w, n);
        // the next course falls into place, block by block
        if (k < 1 && y0 > 0) { const f = ((q.h * k) / 2) % 1, h = Math.min(4, y0); for (let i = 0; i < q.w; i += 4) { const t = clamp(f * 2 - bayer(i >> 2, y0 >> 2)); if (t > 0) c.drawImage(cv, i, y0 - h, Math.min(4, q.w - i), h, x + i, q.y + y0 - h - Math.round((1 - t) * 7), Math.min(4, q.w - i), h); } }
      } else {
        if (!this.born.has(q.i)) this.born.set(q.i, now); const t = still ? 9 : now - this.born.get(q.i), z = t > 0.3 ? 1 : t < 0.08 ? 0.45 : t < 0.16 ? 1.16 : t < 0.23 ? 0.94 : 1.04, h = Math.round(q.h * z); c.drawImage(cv, x, q.y + q.h - h, q.w, h);
      }
      q.live?.(c, { x, y: q.y, t: still ? 1.3 : now, p, lit, still, tone: (h) => mul(h, g ? this.lit : this.dim) });
    }
    this.life(c, now, p, g, off(1.1), still, lit);
  }
  water(c, now, p, g, dx, still) {
    const f = this.fall, k = clamp((p.land - 0.82) / 0.12), T = (h) => mul(h, g ? this.lit : this.dim); if (k <= 0) return; const n = Math.round(f.h * k), t = still ? 0 : now;
    c.fillStyle = T("#8fc4e8"); c.fillRect(f.x + dx, f.y, f.w, n); for (let j = 0; j < n; j += 2) { const o = Math.floor(j - t * 26); c.fillStyle = T(((o % 9) + 9) % 9 < 3 ? "#ffffff" : "#b9dcf2"); c.fillRect(f.x + dx + ((((o >> 1) % 3) + 3) % 3), f.y + j, 2, 2); c.fillRect(f.x + dx + f.w - 2, f.y + j, 1, ((o % 5) + 5) % 5 < 2 ? 2 : 1); }
    if (n >= f.h) for (let i = -2; i < f.w + 2; i++) { const o = Math.floor(t * 7 + i * 2.6), h = 1 + (((o % 3) + 3) % 3 === 0 ? 1 : 0); c.fillStyle = T(o & 1 ? "#ffffff" : "#b9dcf2"); c.fillRect(f.x + dx + i, f.y + f.h - h, 1, h); } // (it breaks on the lake)
  }
  // what moves on a piece. o: where the piece is, the seconds, what stands, the light
  ripples(x0, y0, w, h, col) { return (c, o) => { if (o.p.land < 0.9) return; c.fillStyle = o.tone(col); for (let i = 0; i < w / 5; i++) { const y = 1 + ((i * 7) % Math.max(1, h - 2)), x = (i * 23 + Math.floor(o.t * 1.5 + i) * 3) % Math.max(1, w - 14); if (Math.sin(o.t * 1.7 + i * 2.1) > 0.1) c.fillRect(o.x + x0 + x, o.y + y0 + y, 4, 1); } }; }
  // a pole of h pixels standing on (x, y), its cloth of w × ch
  flag(c, o, x, y, h, w, ch) { if (o.p.castle < 0.97) return; const X = o.x + Math.round(x), Y = o.y + y - h; c.fillStyle = o.tone("#33333b"); c.fillRect(X, Y, 1, h); for (let i = 0; i < w; i += 2) { c.fillStyle = o.tone(i % 4 ? "#b3202f" : "#d8323f"); c.fillRect(X + 1 + i, Y + Math.round(Math.sin(o.t * 5 - i * 0.7) * (i / w) * 1.4), 2, ch); } }
  banner(c, o, x, y, w, h) { if (o.p.castle < 0.99) return; const X = o.x + Math.round(x - w / 2), Y = o.y + y; for (let j = 0; j < h; j += 2) { c.fillStyle = o.tone(j % 4 ? "#b3202f" : "#c42a3a"); c.fillRect(X + Math.round(Math.sin(o.t * 2.4 - j * 0.4) * (j / h)), Y + j, w, 2); } c.fillStyle = o.tone("#d9b84a"); c.fillRect(X, Y - 1, w, 1); }
  // windows, one after the other, when the hour has its lamps
  burn(c, o, panes, house) { if (!o.lit || !this.sky.lamp || (!house && o.p.castle < 1)) return; for (const [x, y, w, h, r] of panes) { c.fillStyle = Math.sin(o.t * 1.3 + r * 50) > 0.96 ? "#e8963c" : "#ffd27a"; c.fillRect(o.x + x, o.y + y, w, h); if (w > 3) { c.fillStyle = "#a8642c"; c.fillRect(o.x + x + (w >> 1), o.y + y, 1, h); } } }
  smoke(c, o, x, s) { for (let i = 0; i < 5; i++) { const q = (o.t * 0.28 + s + i * 0.2) % 1, z = q < 0.35 ? 1 : 2; if (q >= 0.9) continue; c.fillStyle = o.tone(q < 0.5 ? "#c9ccd6" : "#b4bac8"); c.fillRect(o.x + Math.round(x + q * 4 + Math.sin((q + s) * 5)), o.y + Math.round(-q * 13 - z), z, z); } }
  // what is alive once it all stands
  life(c, now, p, g, dx, still, lit) {
    const tone = (h) => mul(h, g ? this.lit : this.dim), t = still ? 1.3 : now, R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h); };
    if (p.around > 0.9) for (const [d, f] of this.folk.map((f) => { const span = 34 * this.k + 26, q = (t * f.v + f.t) % (span * 2); return [q < span ? q : span * 2 - q, f]; }).sort((a, b) => a[0] - b[0])) { const y = this.base + this.moat.h + 3 + d, half = 7 * this.k + (y - this.base) * 0.34, x = this.cx + f.s * half * f.o + dx, z = d > 26 ? 2 : 1, st = Math.floor(t * 5 + f.t) % 2; R(x, y - 4 * z, z + 1, z, tone("#e8c39a")); R(x, y - 3 * z, z + 1, 2 * z, tone(f.c)); R(x + (st ? 0 : z), y - z, z, z, tone("#33333b")); }
    if (lit && !this.sky.lamp && !still) { const q = (t * 9) % (this.W + 260) - 60; for (const [bx, by, r] of this.birds) { const x = q - bx * 1.4, y = this.L.v.y + 16 + by * 1.6 + Math.sin(t + r * 6) * 2, up = Math.floor(t * 7 + r * 9) % 2; c.fillStyle = "#33333b"; c.fillRect(Math.round(x), Math.round(y), 1, 1); c.fillRect(Math.round(x) - 1, Math.round(y) - (up ? 1 : 0), 1, 1); c.fillRect(Math.round(x) + 1, Math.round(y) - (up ? 1 : 0), 1, 1); } }
    // the street's lamps, and what they throw around them
    if (lit && this.sky.lamp) {
      for (const [x, y, a] of this.lamps) { if (p.around < a + 0.05) continue; c.fillStyle = "#ffc46b"; const n = 5; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) < n && bayer(x + i, y + j) < 0.42 - Math.hypot(i, j) * 0.06) c.fillRect(x + i + dx, y + j, 1, 1); R(x + dx - 1, y - 1, 3, 3, "#fff0c0"); }
    }
  }
}
