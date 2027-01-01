import { T } from "../engine/boot.js";
import { Vox, h2, sh, solid } from "../engine/three-setup.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { g4In } from "../engine/grain-named.js";
import { g3Fit } from "../engine/grain-fitted.js";

/* ---------- grain4, the shapes: what was a plain box and is now built (Léo's notes on the choice page). No two pieces share a plane that shows. Tiles: g4In(), 10-zz-grain4.js ---------- */
// the boxes of fn, each colour in its own tile (a colour left out: flat)
export const g4Mat = (name, map, fn) => g4In(name, (hex) => map[hex] ?? false, fn);

/* --- bunting: one rope from pole to pole, its steps joined. put: (u along, y, length, height) --- */
export function g4Rope(n, a, b, yAt, t, put) {
  const s = (b - a) / n, Y = (k) => yAt((k + 0.5) / n);
  for (let k = 0; k < n; k++) { put(a + k * s, Y(k), s, t); if (k) { const lo = Math.min(Y(k), Y(k - 1)), hi = Math.max(Y(k), Y(k - 1)); if (hi - lo > t) put(a + k * s - t / 2, lo + t, t, hi - lo - t); } }
}

/* --- the throne: posts with their rings, a panel in three quilted widths, a crest that steps up to the stone, arms on spindles --- */
export function g4Throne(v) {
  const W = "#2b2b35", W2 = "#3a3a44", G = "#d9b84a", G2 = "#b8963a", C = "#8a1f2b", C2 = "#6b1822";
  const au = v.auto; v.auto = false; // 40-castle.js has one solid for the whole throne
  const both = (x, y, z, w, h, d, c, f) => { v.box(x, y, z, w, h, d, c, false, f); v.box(-x - w, y, z, w, h, d, c, false, f); };
  g4Mat("trone", { [W]: "tim3", [W2]: "tim3", [G]: "iron3", [G2]: "iron3", [C]: "cloth3", [C2]: "cloth3" }, () => {
    // the back
    v.box(-2.46, 0.66, -38.9, 4.92, 8.18, 0.6, W).box(-2.12, 1.9, -38.32, 4.24, 6.3, 0.06, C2);
    both(-2.26, 1.76, -38.36, 0.14, 6.58, 0.2, G); v.box(-2.12, 8.2, -38.35, 4.24, 0.14, 0.18, G).box(-2.12, 1.76, -38.35, 4.24, 0.14, 0.18, G);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) v.box(-2.06 + i * 1.39, 1.96 + j * 1.56, -38.3, 1.34, 1.5, 0.13, C); // quilted
    for (let i = 0; i < 4; i++) for (let j = 1; j < 4; j++) v.box(-2.11 + i * 1.39 - (i === 0 ? -0.06 : i === 3 ? 0.06 : 0), 1.86 + j * 1.56, -38.24, 0.14, 0.14, 0.12, G);
    // the posts
    both(-2.98, 0.65, -38.94, 0.54, 8.65, 0.8, W2); both(-3.05, 0.64, -38.97, 0.68, 0.5, 0.9, G2);
    for (const y of [3.1, 6.1, 9]) both(-3.03, y, -38.96, 0.64, 0.14, 0.88, G);
    both(-2.92, 9.3, -38.86, 0.42, 0.34, 0.6, G); both(-2.83, 9.64, -38.76, 0.24, 0.4, 0.4, G); both(-2.77, 10.04, -38.66, 0.12, 0.22, 0.2, "#f5d76e");
    // the crest
    v.box(-2.44, 8.84, -38.93, 4.88, 0.24, 0.76, G).box(-1.98, 9.08, -38.88, 3.96, 0.42, 0.6, W).box(-2.04, 9.5, -38.91, 4.08, 0.12, 0.68, G).box(-1.2, 9.62, -38.86, 2.4, 0.56, 0.56, W).box(-1.28, 10.18, -38.9, 2.56, 0.12, 0.64, G).box(-0.3, 10.3, -38.8, 0.6, 0.3, 0.44, G).box(-0.14, 10.6, -38.7, 0.28, 0.26, 0.24, "#f5d76e");
    both(-1.72, 9.2, -38.29, 0.5, 0.16, 0.06, G); // two bars either side of the stone
    v.box(-0.56, 9.2, -38.31, 1.12, 0.94, 0.13, G2).box(-0.44, 9.32, -38.2, 0.88, 0.7, 0.08, G);
    // the seat: its frame, an apron, a cushion and its piping
    v.box(-2.3, 0.64, -38.28, 4.6, 0.7, 2.5, W2).box(-2.14, 0.78, -35.8, 4.28, 0.4, 0.05, W).box(-2.28, 1.24, -35.79, 4.56, 0.1, 0.08, G).box(-2.22, 1.34, -38.1, 4.44, 0.2, 2.34, C).box(-2.24, 1.4, -35.78, 4.48, 0.05, 0.05, G2);
    for (const x of [-1.7, -0.62, 0.46]) v.box(x, 0.88, -35.76, 1.24, 0.2, 0.03, C2);
    // the arms: a skirting, three spindles, the rest and its pad, a front post with its scroll
    both(-2.86, 0.67, -38.12, 0.5, 0.62, 2.1, W); both(-2.9, 0.82, -37.9, 0.05, 0.32, 1.7, C2);
    for (let i = 0; i < 3; i++) both(-2.7, 1.29, -37.8 + i * 0.6, 0.18, 0.96, 0.18, G2);
    both(-2.9, 2.25, -38.13, 0.58, 0.16, 2.09, W2); both(-2.82, 2.41, -37.9, 0.42, 0.1, 1.76, C);
    both(-2.94, 0.65, -36.05, 0.66, 1.72, 0.44, W2); both(-2.99, 0.645, -36.08, 0.76, 0.2, 0.52, G2); both(-2.97, 1.7, -36.07, 0.72, 0.09, 0.5, G);
    both(-3, 2.37, -36.1, 0.78, 0.16, 0.56, G); both(-2.88, 2.53, -36, 0.54, 0.26, 0.38, G); both(-2.79, 2.79, -35.93, 0.36, 0.09, 0.24, "#f5d76e");
  });
  v.box(-0.34, 9.42, -38.13, 0.68, 0.5, 0.08, "#b3202f", true).box(-0.26, 9.74, -38.06, 0.2, 0.1, 0.02, "#ff7a85", true); v.auto = au;
}

/* --- the farm --- */
// the barn's roof: ten courses of shingles where there were five slabs (same outline), red boards in the gables under the roof's edge, an eave that
// hangs over with its rafters' ends, a ridge, a loft door on each gable
export function g4BarnRoof(v) {
  const A = "#5a3a1e", B = "#4a2f18", x0 = 75.4, L = 13.2, mid = 151;
  const half = (i) => 5.6 - i * 0.55;
  g4Mat("grange", { [A]: "rtile2", [B]: "rtile2", "#6b4527": "rtile2", "#3a2412": "rtile2" }, () => {
    for (let i = 0; i < 10; i++) v.box(x0, 5 + i * 0.4, mid - half(i), L, 0.4, half(i) * 2, i % 2 ? B : A);
    v.box(x0 - 0.04, 4.8, mid - 5.76, L + 0.08, 0.18, 0.34, "#3a2412").box(x0 - 0.04, 4.8, mid + 5.42, L + 0.08, 0.18, 0.34, "#3a2412").box(x0 - 0.08, 9, mid - 0.25, L + 0.16, 0.2, 0.5, "#6b4527");
  });
  g4Mat("grange", { "#4a2f19": "tim3" }, () => { for (let k = 0; k < 9; k++) for (const z of [mid - 5.68, mid + 5.18]) v.box(x0 + 0.5 + k * 1.51, 4.64, z, 0.16, 0.16, 0.5, "#4a2f19"); });
  for (const s of [-1, 1]) {
    const X = (d, w) => (s < 0 ? x0 - d - w : x0 + L + d), f = s < 0 ? 2 | 4 | 16 | 32 : 1 | 4 | 16 | 32;
    g4Mat("grange", { "#8a2a33": "wood3" }, () => { for (let i = 0; i < 8; i++) v.box(X(0, 0.05), 5 + i * 0.4, mid - half(i) + 0.62, 0.05, 0.4, half(i) * 2 - 1.24, "#8a2a33", false, f); });
    v.box(X(0.05, 0.05), 5.5, mid - 0.85, 0.05, 1.7, 1.7, "#f3f0e7", false, f | 8); g4Mat("grange", { "#5a2a2a": "wood3" }, () => v.box(X(0.1, 0.03), 5.62, mid - 0.73, 0.03, 1.46, 1.46, "#5a2a2a", false, f | 8));
    v.box(X(0.13, 0.03), 6.3, mid - 0.73, 0.03, 0.12, 1.46, "#f3f0e7", false, f | 8).box(X(0.13, 0.025), 5.62, mid - 0.06, 0.025, 1.46, 0.12, "#f3f0e7", false, f);
    g4Mat("grange", { "#4a2f18": "tim3" }, () => v.box(X(0.05, 0.75), 7.5, mid - 0.1, 0.75, 0.2, 0.2, "#4a2f18")); v.box(X(0.6, 0.06), 6.9, mid - 0.03, 0.06, 0.6, 0.06, "#2b2b35"); // the hoist and its hook
  }
}
// a sheep, its nose towards +z
export function g4Sheep(v) {
  const w = "#f3f0e7", w2 = "#e9e4d6", k = "#2b2b35", k2 = "#3f3f4a";
  g4Mat("betes", { [w]: "wool3", [w2]: "wool3", [k]: "soft3", [k2]: "soft3" }, () => {
    v.box(-0.42, 0.45, -0.68, 0.84, 0.74, 1.3, w).box(-0.5, 0.56, -0.58, 1, 0.52, 1.08, w2).box(-0.32, 1.19, -0.54, 0.64, 0.08, 0.98, w2).box(-0.33, 0.62, 0.62, 0.66, 0.56, 0.12, w2);
    v.box(-0.12, 0.72, -0.8, 0.24, 0.32, 0.12, w2).box(-0.08, 0.62, -0.78, 0.16, 0.1, 0.09, w); // the tail
    v.box(-0.2, 0.84, 0.74, 0.4, 0.42, 0.36, k).box(-0.15, 0.82, 1.1, 0.3, 0.26, 0.2, k2).box(-0.21, 1.26, 0.68, 0.42, 0.12, 0.3, w).box(-0.13, 1.17, 0.98, 0.26, 0.11, 0.13, w2); // head, muzzle, the fleece that falls on the brow
    for (const s of [-1, 1]) { v.box(s < 0 ? -0.4 : 0.2, 1.05, 0.78, 0.2, 0.1, 0.12, k).box(s < 0 ? -0.46 : 0.36, 1, 0.79, 0.1, 0.1, 0.1, k2); }
    for (const [a, b] of [[-0.36, -0.54], [0.18, -0.54], [-0.36, 0.34], [0.18, 0.34]]) v.box(a, 0.08, b, 0.18, 0.4, 0.18, k).box(a - 0.02, 0, b - 0.02, 0.22, 0.08, 0.22, "#16161c");
  });
  g4In("betes", () => false, () => { for (const s of [-1, 1]) v.box(s < 0 ? -0.215 : 0.195, 1.02, 0.95, 0.02, 0.1, 0.1, "#f5d76e").box(s < 0 ? -0.225 : 0.205, 1.03, 0.98, 0.02, 0.08, 0.04, "#16161c").box(s < 0 ? -0.1 : 0.05, 0.94, 1.295, 0.05, 0.05, 0.015, "#16161c"); v.box(-0.07, 0.87, 1.295, 0.14, 0.02, 0.012, "#16161c"); });
}
// a pumpkin: two pairs of ribs crossed over a heart, sunk round the stalk
export function g4Pumpkin(v, x, z, s) {
  const h = s * 0.8, c = "#e0782a", c2 = "#cf6a22", at = (dx, y, dz, w, hh, d, col) => v.box(x + s * dx, y, z + s * dz, s * w, hh, s * d, col);
  const au = v.auto; v.auto = false; if (au) solid(x, 0, z, s, h, s);
  g3Fit("rind", () => { at(0.08, 0.02, 0.08, 0.84, h * 0.92, 0.84, c2); at(0, h * 0.1, 0.24, 1, h * 0.76, 0.52, c); at(0.24, h * 0.1 + 0.004, 0, 0.52, h * 0.76, 1, c); at(0.2, h * 0.5, 0.2, 0.6, h * 0.5, 0.6, c); });
  g4In("betes", () => false, () => { const m = x + s / 2, n = z + s / 2; v.box(m - 0.045, h, n - 0.045, 0.09, 0.1, 0.09, "#3f6e36").box(m - 0.03, h + 0.1, n - 0.03, 0.13, 0.06, 0.06, "#4f7f42").box(m - 0.05, h + 0.001, n + 0.045, 0.2, 0.025, 0.14, "#4f8a3a"); }); v.auto = au;
}
// lavender: a grey tuft, four stalks, a spike on each, dark at its foot and pale at its tip
// a bird, same places as before: its wings still turn on their two pivots
export function mkBird(c = "#e9e9ee", c2 = "#bdbdc8") {
  const g = new T.Group(), v = new Vox(), dk = sh(c2, 0.72), nk = c === "#1a1a20" ? "#33334a" : "#6f8f8a", tl = { [c]: "soft3", [c2]: "feath3", [dk]: "feath3", [nk]: "soft3" };
  g4Mat("betes", tl, () => {
    v.box(-0.17, 0.04, -0.36, 0.34, 0.3, 0.6, c).box(-0.14, 0.02, 0.24, 0.28, 0.27, 0.1, c).box(-0.12, 0, -0.26, 0.24, 0.04, 0.44, c2); // body, breast, belly
    v.box(-0.11, 0.27, 0.12, 0.22, 0.16, 0.19, nk).box(-0.12, 0.43, 0.13, 0.24, 0.2, 0.24, c); // the neck's sheen, the head
    v.box(-0.1, 0.16, -0.56, 0.2, 0.06, 0.2, c2).box(-0.15, 0.15, -0.76, 0.3, 0.05, 0.2, c2).box(-0.16, 0.145, -0.82, 0.32, 0.055, 0.06, dk); // the tail fans out
  });
  g4In("betes", () => false, () => { v.box(-0.045, 0.49, 0.37, 0.09, 0.07, 0.1, "#ff9b3d").box(-0.03, 0.47, 0.47, 0.06, 0.05, 0.05, "#c9702a").box(-0.05, 0.56, 0.365, 0.1, 0.03, 0.05, "#f3f0e7"); for (const s of [-1, 1]) v.box(s < 0 ? -0.13 : 0.11, 0.53, 0.25, 0.02, 0.06, 0.06, "#ff9b3d").box(s < 0 ? -0.135 : 0.115, 0.545, 0.265, 0.02, 0.03, 0.03, "#16161c").box(s < 0 ? -0.1 : 0.05, -0.08, -0.02, 0.05, 0.1, 0.05, "#d9603a").box(s < 0 ? -0.115 : 0.035, -0.1, -0.02, 0.08, 0.02, 0.13, "#d9603a"); });
  g.add(v.build(false));
  g.userData.wings = [-1, 1].map((s) => {
    const pv = new T.Group(), w = new Vox(), b = (a, y, z, l, h, d, col) => w.box(s > 0 ? a : -a - l, y, z, l, h, d, col);
    g4Mat("betes", tl, () => { b(0, 0, -0.2, 0.42, 0.07, 0.44, c2); b(0.42, 0.01, -0.24, 0.22, 0.05, 0.42, c2); b(0.64, 0.015, -0.28, 0.14, 0.04, 0.34, dk); b(0.02, 0.005, -0.29, 0.4, 0.05, 0.09, dk); });
    pv.add(w.build(false)); pv.position.set(s * 0.17, 0.26, 0); g.add(pv); return pv;
  });
  return g;
}

/* --- a window's bars: a frame in the hole, a mullion and a transom, thinner bars between them. Oak in plaster, lead in stone.
   bx: hall()'s own (along, up, depth…) · a, y, ww, hh: the hole · o: the wall --- */
export function g4Window(bx, v, X, a, y, ww, hh, o, wood) {
  const c = wood ? "#5a3f26" : "#4a4a56", z = (d) => o + 0.5 - d / 2, two = X ? 48 : 3, L = X ? 1 : 16, Rr = X ? 2 : 32, m = y + hh * 0.55, f = 0.07;
  g4In("fenetres", () => (wood ? "tim3" : "iron3"), () => {
    bx(v, a, y, z(0.26), f, hh, 0.26, c, false, two | L); bx(v, a + ww - f, y, z(0.26), f, hh, 0.26, c, false, two | Rr); bx(v, a + f, y + hh - f, z(0.26), ww - 2 * f, f, 0.26, c, false, two | 8); bx(v, a + f, y, z(0.26), ww - 2 * f, f, 0.26, c, false, two | 4);
    bx(v, a + ww / 2 - 0.045, y + f, z(0.2), 0.09, hh - 2 * f, 0.2, c, false, two | L | Rr); bx(v, a + f, m, z(0.19), ww - 2 * f, 0.09, 0.19, c, false, two | 12);
    for (const s of [0.25, 0.75]) bx(v, a + ww * s - 0.022, y + f, z(0.15), 0.044, hh - 2 * f, 0.15, c, false, two | L | Rr); bx(v, a + f, y + f + (m - y - f) / 2 - 0.022, z(0.14), ww - 2 * f, 0.044, 0.14, c, false, two | 12);
  });
}

/* --- gauges: a mark every tenth, a long one at the half, notched into the edge like a measuring jug's. Dark on what is full, pale on what is empty:
   the level stays the only place where they change --- */
export function g4Marks(v, x, y, z, s, H, fh) {
  for (let i = 1; i < 10; i++) { const l = i === 5 ? 0.17 : 0.09, yy = y + (i / 10) * H; if (Math.abs(yy - (y + fh)) < 0.02) continue; v.box(x + s - l, yy - 0.01, z - 0.012, l + 0.025, 0.02, s + 0.024, yy < y + fh ? "#1f2a2a" : "#b9b9c4", true, 61); }
}

/* --- a crystal: it lights itself, so its facets are painted. Eight sides (three boxes laid across one another), cut in growths that narrow and slide a
   little as they go up, each side its own tone, darker at the foot; veins inside, two edges the light runs along, a point cut aslant; splinters
   round its foot, leaning away. All drawn from its place. --- */
const g4Lit = (hex, k) => "#" + new T.Color(hex).lerp(new T.Color(k > 0 ? "#ffffff" : "#1a1030"), Math.abs(k)).getHexString();
const SIDES = [[1, 0.2], [2, -0.3], [16, 0.02], [32, -0.18]]; // +x, -x, +z, -z
// one growth, w by d: across, along, and the cut corners between, a tone of their own
function growth(v, x, z, y, w, h, d, hex, k, top) {
  for (const [a, b, t] of [[1, 0.6, 0], [0.6, 1, 0], [0.84, 0.84, 0.09]]) { const p = w * a, q = d * b; for (const [f, s] of SIDES) v.box(x - p / 2, y, z - q / 2, p, h, q, g4Lit(hex, s + t + k), true, f); v.box(x - p / 2, y, z - q / 2, p, h, q, g4Lit(hex, top + t), true, 4); }
}
function shard(v, x, y, z, w, h, d, hex, lx, lz, n) {
  const r = (k) => h2(x * 9.1 + k * 2.3, z * 7.7 + k), cap = Math.min(h * 0.4, Math.min(w, d) * 1.05), body = h - cap, dx = (k) => x + lx * k, dz = (k) => z + lz * k; let y0 = y;
  for (let i = 0; i < n; i++) { // (each a little narrower than the one under it: its rim shows as a bright ledge)
    const t = (i + 0.5) / n, hh = (body / n) * (i === n - 1 ? 1 : 0.86 + r(i) * 0.28), e = Math.min(y + body, y0 + hh), s = 1 - i * 0.07, o = (r(i + 9) - 0.5) * 0.05 * w;
    growth(v, dx(t) + o, dz(t) - o, y0, w * s, (i === n - 1 ? y + body : e) - y0, d * s, hex, -0.36 + 0.3 * t, 0.2); y0 = e;
  }
  const s = 1 - (n - 1) * 0.07; // the point: four cuts, drawn to one side
  for (let i = 0; i < 4; i++) { const k = s * (0.8 - i * 0.2), c = (i + 1) * 0.045 * w; growth(v, dx(1) + c, dz(1) + c * 0.5, y + body + (cap * i) / 4, w * k, cap / 4, d * k, hex, -0.02 + i * 0.07, 0.24 + i * 0.07); }
  if (n < 3) return;
  for (let i = 0; i < 5; i++) { const t = 0.1 + r(i + 20) * 0.62, hh = h * (0.07 + r(i + 30) * 0.12), a = (r(i + 40) - 0.5) * 0.36, q = 0.018; // veins, a hair off the sides
    if (i % 2) v.box(dx(t) + w * 0.5 - 0.006, y + t * body, dz(t) + a * d, 0.012, hh, q, g4Lit(hex, 0.5), true, 51); else v.box(dx(t) + a * w, y + t * body, dz(t) + d * 0.5 - 0.006, q, hh, 0.012, g4Lit(hex, 0.42), true, 51); }
  for (const [a, b] of [[0.5, 0.3], [-0.3, 0.5]]) for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, k = 1 - i * 0.07; v.box(dx(t) + a * w * k - 0.012, y + (body * i) / n, dz(t) + b * d * k - 0.012, 0.024, (body / n) * 0.94, 0.024, g4Lit(hex, 0.46), true, 51); }
}
export function g4Crystal(v, x, y, z, w, h, d, hex) {
  const cx = x + w / 2, cz = z + d / 2, r = (k) => h2(x * 3.7 + k * 1.9, z * 5.3 - k), lean = (k) => (r(k) - 0.5) * 0.16 * h; natOn("crystal");
  shard(v, cx, y, cz, w * 0.8, h, d * 0.8, hex, lean(1) * 0.5, lean(2) * 0.5, h > 0.8 ? 4 : 3);
  const m = h > 1 ? 5 : 3, a0 = r(3) * 6.28; for (let i = 0; i < m; i++) { const a = a0 + (i * 6.283) / m + (r(i + 5) - 0.5) * 0.7, s = 0.2 + r(i + 11) * 0.16, hh = h * (0.16 + r(i + 17) * 0.24); shard(v, cx + Math.cos(a) * w * 0.44, y - 0.04, cz + Math.sin(a) * d * 0.44, w * s, hh, d * s, i % 3 ? hex : g4Lit(hex, 0.18), Math.cos(a) * hh * 0.3, Math.sin(a) * hh * 0.3, 2); }
  natOff();
}
