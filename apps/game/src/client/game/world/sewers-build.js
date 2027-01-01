import * as T from "three";
import { rng } from "../engine/boot.js";
import { Vox, h2, solid } from "../engine/three-setup.js";
import { g4In } from "../engine/grain-named.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { PIXFONT } from "./square.js";
import { posteWad } from "./stations.js";
import { CULVERTS, DRAIN } from "./sewers-current.js";
import { BAL, BALCONY, BED, CEIL, FL, FLIGHT, HEAP, HOLE, PILLARS, ROOMS, STAIR, wet } from "./sewers-plan.js";

/* ---------- the walls of the sewers, in boxes ----------
   Every function gives back a group; sewers.js says when it is made and when it shows. The ground of the plan stops you at the walls, so only what
   stands in a room asks for a collision box: those are laid apart (sewerSolids), once, when the world is built. */
const ROCK = ["#646e78", "#59636d", "#6e7882"], BRICK = ["#6b5853", "#60504c", "#77635c"], PAVE = ["#6c7580", "#616b75", "#78818b"], TRIM = "#949c9e", TRIM2 = "#7f888c", IRON = "#2b2b35", IRON2 = "#4a4a55", RUST = "#5c4a40", WOOD = "#6b4527", WOOD2 = "#4a2f18", GLASS = "#ffc46b";
export const CAP = ["#3fe0b8", "#5af0d0", "#38c8e0"];
const TILE = {}; for (const c of ROCK) TILE[c] = "wall3"; for (const c of BRICK) TILE[c] = "brick3"; for (const c of PAVE) TILE[c] = "flag2"; TILE[TRIM] = TILE[TRIM2] = "keep3"; TILE[IRON] = TILE[IRON2] = TILE[RUST] = "iron3"; TILE[WOOD] = TILE[WOOD2] = "wood3";
const named = (fn) => g4In("egouts", (hex) => TILE[hex], fn), pickOf = (a, i, j) => a[Math.floor(h2(i * 1.7 + 3, j * 2.3 + 1) * a.length) % a.length];
const B = (v, x0, y0, z0, x1, y1, z1, c, glow) => v.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), c, glow);

// a wall along x (ax 0) or z (ax 1): f0..f1 its thickness, `into` the side you see (+1 / -1), openings [from, to, lintel]. Rock at the foot, brick over it, a course of dressed stone between
function wall(v, ax, f0, f1, into, a, b, y0, y1, opens = [], foot = 2.8) {
  const face = into > 0 ? Math.max(f0, f1) : Math.min(f0, f1), box = (p, q, r, s, c, out = 0) => { const g0 = out ? face : f0, g1 = out ? face + into * out : f1; return ax ? B(v, g0, r, p, g1, s, q, c) : B(v, p, r, g0, q, s, g1, c); };
  const band = y0 + foot, cut = [...new Set([a, b, ...opens.flatMap((o) => [o[0], o[1]])])].sort((p, q) => p - q);
  for (let i = 0; i < cut.length - 1; i++) { const p = cut[i], q = cut[i + 1], o = opens.find((k) => p >= k[0] - 0.01 && q <= k[1] + 0.01), from = o ? o[2] : y0;
    for (let k = p; k < q - 0.01; k += 4) { const e = Math.min(q, k + 4);
      if (from < band) box(k, e, from, Math.min(band, y1), pickOf(ROCK, k, y0)); if (y1 > band) for (let y = Math.max(from, band); y < y1 - 0.01; y += 3) box(k, e, y, Math.min(y1, y + 3), pickOf(BRICK, k + 9, y)); }
    if (from < band && y1 > band) box(p, q, band - 0.15, band + 0.2, TRIM, 0.14); }
  for (const [p, q, y] of opens) { for (const k of [p - 0.45, q]) for (let h = y0, n = 0; h < y - 0.01; h += 0.6, n++) box(n % 2 ? k + (k < p ? 0.12 : 0) : k, n % 2 ? k + (k < p ? 0.45 : 0.33) : k + 0.45, h, Math.min(y, h + 0.6), n % 2 ? TRIM : TRIM2, 0.12);
    const n = Math.max(5, Math.round((q - p) / 0.7)); for (let k = 0; k < n; k++) { const w = (q - p + 0.9) / n, lift = 0.3 * Math.sin(((k + 0.5) / n) * Math.PI); box(p - 0.45 + k * w, p - 0.45 + (k + 1) * w, y, y + 0.5 + lift, k % 2 ? TRIM2 : TRIM, k === n >> 1 ? 0.26 : 0.16); } }
}
// a round arch between two supports, cut in steps of half a metre
function arch(v, ax, at, t, a, b, spring, crown, top) {
  const n = Math.round((b - a) / 0.5), w = (b - a) / n, half = (b - a) / 2, mid = (a + b) / 2;
  for (let k = 0; k < n; k++) { const s = (a + (k + 0.5) * w - mid) / half, y = Math.round((spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - s * s))) * 4) / 4, p = a + k * w, c = k % 2 ? TRIM : TRIM2;
    if (ax) { B(v, at - t / 2, y, p, at + t / 2, y + 0.45, p + w, c); if (y + 0.45 < top) B(v, at - t / 2 + 0.12, y + 0.45, p, at + t / 2 - 0.12, top, p + w, pickOf(BRICK, k >> 2, at)); }
    else { B(v, p, y, at - t / 2, p + w, y + 0.45, at + t / 2, c); if (y + 0.45 < top) B(v, p, y + 0.45, at - t / 2 + 0.12, p + w, top, at + t / 2 - 0.12, pickOf(BRICK, k >> 2, at)); } }
}
// the paving, by runs of dry half metres; a lighter kerb along the water
function floor(v, w, [x0, z0, x1, z1, y]) {
  for (let z = z0; z < z1 - 0.01; z += 0.5) { let a = null; const D = Math.min(0.5, z1 - z);
    for (let x = x0; ; x += 0.5) { const end = x >= x1 - 0.01, dry = !end && !(y === FL && wet(x + 0.25, z + 0.25)), brk = a !== null && Math.floor(x / 2) !== Math.floor((x - 0.5) / 2);
      if (a !== null && (!dry || brk)) { const e = Math.min(x, x1); B(v, a, y - 1.3, z, e, y, z + D, pickOf(PAVE, Math.floor(a / 2), Math.floor(z / 1.5))); a = null; } if (dry && a === null) a = x;
      if (dry && y === FL && [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([i, j]) => wet(x + 0.25 + i, z + 0.25 + j))) w.box(x, y, z, 0.5, 0.05, D, TRIM); if (end) break; } }
}
// what grows down there, in the kingdom's own leaves: ivy that hangs, ferns at the foot of a wall. Moss is painted by the look (look/deep.js)
const leaves = (fn) => { natOn("scatter"); try { fn(); } finally { natOff(); } }, LEAF = "#3f8a4a";
const ivy = (w, x, y, z, len, ax, k) => leaves(() => { for (let t = 0; t < 3; t++) { const off = (t - 1) * 0.22 + (h2(k, t + 9) - 0.5) * 0.2, L = len * (0.55 + h2(t, k) * 0.45); for (let i = 0, d = 0; d < L; i++, d += 0.17) { const s = 0.13 + h2(k + t, i) * 0.13, o = off + (h2(i, k + t) - 0.5) * 0.26, p = 0.05 + h2(i, 3 + k) * 0.16; if (ax) w.box(x + (h2(i, t) - 0.5) * 0.06, y - d - s, z + o - s / 2, p, s, s, LEAF); else w.box(x + o - s / 2, y - d - s, z + (h2(i, t) - 0.5) * 0.06, s, s, p, LEAF); } } });
const fern = (w, x, y, z, k) => leaves(() => { for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + k, r = 0.1 + h2(k, i) * 0.05, H = 0.3 + h2(i, k) * 0.3; for (let j = 0; j < 6; j++) { const t = j / 5, s = 0.13 - t * 0.07; w.box(x + Math.cos(a) * r * j - s / 2, y + H * Math.sin(0.3 + t * 2.1), z + Math.sin(a) * r * j - s / 2, s, 0.045, s, LEAF); } } });
// mushrooms that glow: they are what lights the places no lamp reaches
export function shrooms(w, x, y, z, n, k) { for (let i = 0; i < n; i++) { const a = h2(k, i) * 6.28, d = 0.12 + h2(i, k) * 0.75, h = 0.18 + h2(k + 7, i) * 0.55, s = 0.12 + h2(i, k + 5) * 0.2, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; w.box(X - 0.04, y, Z - 0.04, 0.08, h, 0.08, "#cfe6d8").box(X - s * 0.8, y + h, Z - s * 0.8, 1.6 * s, 0.05, 1.6 * s, CAP[(k + i) % 3], true).box(X - s, y + h + 0.04, Z - s, 2 * s, 0.1, 2 * s, "#1f5f6a").box(X - s * 0.66, y + h + 0.14, Z - s * 0.66, 1.32 * s, 0.08, 1.32 * s, "#2a7a80"); for (let j = 0; j < 3; j++) w.box(X + (h2(i, j + k) - 0.5) * s * 1.1, y + h + 0.215, Z + (h2(j + k, i) - 0.5) * s * 1.1, 0.05, 0.02, 0.05, CAP[1], true); } }
// a lantern on an arm, out of a wall: (x, y, z) the wall's skin, (ox, oz) out of it
function lamp(v, w, [x, y, z, ox, oz]) {
  const X = x + ox * 0.62, Z = z + oz * 0.62; B(v, x - (oz ? 0.12 : 0), y - 0.3, z - (ox ? 0.12 : 0), x + (oz ? 0.12 : ox * 0.08), y + 0.75, z + (ox ? 0.12 : oz * 0.08), IRON); B(v, x - (oz ? 0.05 : 0), y + 0.5, z - (ox ? 0.05 : 0), oz ? x + 0.05 : X, y + 0.6, ox ? z + 0.05 : Z, IRON);
  v.box(X - 0.2, y + 0.36, Z - 0.2, 0.4, 0.08, 0.4, IRON).box(X - 0.24, y - 0.22, Z - 0.24, 0.48, 0.07, 0.48, IRON); w.box(X - 0.15, y - 0.15, Z - 0.15, 0.3, 0.51, 0.3, GLASS, true); for (const [a, b] of [[-0.2, -0.2], [0.15, -0.2], [-0.2, 0.15], [0.15, 0.15]]) v.box(X + a, y - 0.15, Z + b, 0.05, 0.51, 0.05, IRON);
}
// where they hang, by part; sewers.js gives each its light
export const LAMPS_AT = {
  well: [[79, -1.2, 32.6, 0, 1], [70.4, -4.7, 35.6, 0, -1]],
  hall: [[66, -5.9, 31, 0, -1], [72, -5.9, 31, 0, -1], [80.4, -8.4, 31, 0, -1], [92.6, -11, 31, 0, -1], [62, -10.6, 14, 1, 0], [102, -10.4, 7.6, -1, 0], [102, -10.4, 14.4, -1, 0], [102, -10.6, 26, -1, 0], [85.4, -10.6, -9, 0, 1], [94.6, -10.6, -9, 0, 1], [66, -10.6, -9, 0, 1], [83, -10.6, 17, -1, 0], [73, -10.6, 4, 1, 0], [95, -10.6, 4, -1, 0]],
  rooms: [[107, -10.6, 18, 0, -1], [112.4, -10.6, 18, 0, -1], [108.9, -10.6, 4, 0, 1], [87, -10.8, -16, 1, 0], [93, -10.8, -26, -1, 0], [83, -10.4, -40, 1, 0], [97, -10.4, -40, -1, 0], [55.5, -11.4, -5.2, 1, 0]],
};
// what is written on a board or a plate: one picture each, redrawn when its words change
export function board(w, h, ink = "#f3f0e7", back = "#3a2a18") {
  const c = document.createElement("canvas"); c.width = Math.round(w * 64); c.height = Math.round(h * 64); const tex = new T.CanvasTexture(c); tex.magFilter = T.NearestFilter; tex.minFilter = T.LinearMipmapLinearFilter; tex.anisotropy = 4; tex.colorSpace = T.SRGBColorSpace;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.55 })); m.receiveShadow = true; m.raycast = () => { /* the pointer goes through */ };
  m.say = (lines) => { m.said = lines; const g = c.getContext("2d"), n = lines.length, H = c.height / n; g.fillStyle = back; g.fillRect(0, 0, c.width, c.height); g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; lines.forEach((t, i) => { const px = Math.min(32, Math.floor(H * 0.62 / 8) * 8 || 8); g.font = PIXFONT(px); const wide = g.measureText(t).width; g.save(); g.translate(c.width / 2, H * (i + 0.5)); g.scale(Math.min(1, (c.width - 12) / wide), 1); g.fillText(t, 0, 0); g.restore(); }); tex.needsUpdate = true; };
  document.fonts?.load?.(PIXFONT(16)).then(() => m.said && m.say(m.said), () => { /* the fallback font stays */ }); return m;
}
const put = (g, m, x, y, z, turn) => { m.position.set(x, y, z); m.rotation.y = turn; g.add(m); return m; };
const group = (v, w) => { const g = new T.Group(); g.add(v.build(), w.build(false)); return g; };

/* --- the surface: a small paved square, the grate one looks down through, the Tri's pipe that goes in the ground, the stair --- */
export function buildSquare() {
  const v = new Vox(), w = new Vox(), [hx0, hz0, hx1, hz1] = HOLE, { x1, z0, z1, sky } = STAIR;
  named(() => {
    // the square, where the old pit was (64..84 × 20..36): its paving, less the hole and the stair
    for (let x = 64; x < 84; x += 2) for (let z = 20; z < 36; z += 2) for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const X = x + a, Z = z + c;
      if (X + 0.5 > hx0 - 0.5 && X + 0.5 < hx1 + 0.5 && Z + 0.5 > hz0 && Z + 0.5 < hz1) continue; if (X + 0.5 > sky && Z + 0.5 > z0 - 0.2 && Z + 0.5 < z1 + 0.6) continue; B(v, X, -0.4, Z, X + 1, 0.02, Z + 1, pickOf(PAVE, x + a * 3, z + c * 5)); }
    // the grate: a kerb of dressed stone, flush, and bars you can walk on
    B(v, hx0 - 1, -1, hz0 - 0.6, hx1 + 1, 0.06, hz0, TRIM); B(v, hx0 - 1, -1, hz1, hx1 + 1, 0.06, hz1 + 0.6, TRIM); B(v, hx0 - 1, -1, hz0, hx0, 0.06, hz1, TRIM2); B(v, hx1, -1, hz0, hx1 + 1, 0.06, hz1, TRIM2);
    for (let k = 1; k < 10; k++) B(w, hx0 + k * 0.5 - 0.05, -0.12, hz0, hx0 + k * 0.5 + 0.05, 0.03, hz1, k === 5 ? IRON2 : IRON); for (let k = 1; k < 5; k++) B(w, hx0, -0.2, hz0 + k - 0.07, hx1, -0.02, hz0 + k + 0.07, IRON2);
    // the stair's mouth: low walls on three sides, a rail on them, two stone posts at its foot
    for (const [a, c, e, f] of [[sky - 0.6, z0 - 0.6, x1 + 0.2, z0], [sky - 0.6, z1, x1 + 0.2, z1 + 0.6], [sky - 0.6, z0, sky, z1]]) { B(v, a, -0.4, c, e, 0.75, f, ROCK[1]); B(v, a - 0.08, 0.75, c - 0.08, e + 0.08, 0.95, f + 0.08, TRIM); }
    for (const z of [z0 - 0.75, z1 - 0.15]) { B(v, x1 - 0.2, 0, z, x1 + 0.7, 1.5, z + 0.9, ROCK[0]); B(v, x1 - 0.3, 1.5, z - 0.1, x1 + 0.8, 1.7, z + 1, TRIM); }
    // the arch over the mouth, with the name on it, both ways
    for (const z of [z0 - 0.55, z1 + 0.05]) B(v, x1 - 0.02, 1.7, z, x1 + 0.48, 3.3, z + 0.5, ROCK[2]);
    B(v, x1 - 0.12, 3.3, z0 - 0.75, x1 + 0.58, 4.1, z1 + 0.75, ROCK[0]); B(v, x1 - 0.22, 4.1, z0 - 0.9, x1 + 0.68, 4.3, z1 + 0.9, TRIM); B(v, x1 - 0.12, 4.3, z0 + 0.5, x1 + 0.58, 4.7, z1 - 0.5, ROCK[1]); B(v, x1 - 0.2, 4.7, z0 + 0.35, x1 + 0.66, 4.85, z1 - 0.35, TRIM2);
    // the Tri's drain (it comes over the moat to x 61.7) goes on to a brick house, and down
    for (let k = 0; k < 2; k++) { B(v, 61.6 + k * 1.5, -0.95, 27.3, 63.1 + k * 1.5, 0.35, 28.7, BRICK[k]); B(v, 61.55 + k * 1.5, -1, 27.24, 61.85 + k * 1.5, 0.42, 28.76, IRON2); }
    B(v, 64.4, 0, 26, 67.6, 2.3, 30, BRICK[0]); B(v, 64.2, 0, 25.8, 67.8, 0.5, 30.2, ROCK[0]); B(v, 64.15, 2.3, 25.75, 67.85, 2.6, 30.25, TRIM); B(v, 64.7, 2.6, 26.4, 67.3, 3, 29.6, ROCK[1]); B(v, 65.4, 3, 27.2, 66.6, 3.8, 28.4, BRICK[1]); B(v, 65.25, 3.8, 27.05, 66.75, 4, 28.55, TRIM2);
    B(w, 67.6, 0.7, 27.1, 67.66, 2, 28.9, "#0a0a0d"); for (let z = 27.2; z < 28.9; z += 0.3) B(w, 67.66, 0.7, z, 67.74, 2, z + 0.08, IRON2);
    // vents, from which the warm air of the vaults comes out
    for (const [x, z] of [[70.2, 22], [81, 29.6]]) { B(v, x, 0, z, x + 1, 1.1, z + 1, BRICK[1]); B(v, x - 0.1, 1.1, z - 0.1, x + 1.1, 1.25, z + 1.1, TRIM); B(w, x + 0.12, 1.25, z + 0.12, x + 0.88, 1.27, z + 0.88, "#0a0a0d"); for (let k = 0; k < 3; k++) B(w, x + 0.1, 1.25, z + 0.2 + k * 0.25, x + 0.9, 1.31, z + 0.28 + k * 0.25, IRON2); }
    // two benches that face the grate
    for (const z of [19.9, 28.6]) { const s = z < 24 ? -1 : 1; for (const x of [74.6, 77]) B(v, x, 0, z, x + 0.3, 0.42, z + 0.6, TRIM2); B(v, 74.4, 0.42, z - 0.05, 77.5, 0.54, z + 0.65, WOOD); if (s < 0) B(v, 74.4, 0.75, z - 0.05, 77.5, 1.15, z + 0.03, WOOD); }
  });
  const g = group(v, w); 
  const plants = new Vox(); for (let k = 0; k < 46; k++) { const s = Math.floor(h2(k, 5) * 4), t = h2(5, k), x = s < 2 ? 64 + t * 20 : s === 2 ? 63.6 : 84.3, z = s === 0 ? 19.6 : s === 1 ? 36.3 : 20 + t * 12, h = 0.5 + h2(k, k + 1) * 0.9; plants.box(x, 0, z, 0.12, h, 0.12, "#6f8a3a"); plants.box(x + 0.2, 0, z + 0.14, 0.12, h * 0.7, 0.12, "#5a7a34"); if (k % 3 === 0) plants.box(x - 0.03, h, z - 0.03, 0.18, 0.35, 0.18, WOOD2); } g.add(plants.build());
  const name = board(3.4, 0.62); name.say(["LES ÉGOUTS"]); put(g, name, x1 + 0.6, 3.7, (z0 + z1) / 2, Math.PI / 2);
  return g;
}

/* --- the stair: 24 steps between two damp walls, then a vault, and the landing --- */
export function buildWell() {
  const v = new Vox(), w = new Vox(), { x0, x1, z0, z1, n, run, sky } = STAIR, [lx0] = ROOMS.landing, [px0, , px1, , , py] = ROOMS.pass;
  named(() => {
    for (let k = 0; k < n; k++) { const top = (BAL / n) * (k + 1), x = x1 - run * (k + 1); B(v, x, top - 0.9, z0, x + run, top, z1, k % 2 ? PAVE[0] : PAVE[1]); B(w, x + run - 0.09, top, z0, x + run, top + 0.015, z1, TRIM); }
    for (const [f0, f1, s] of [[z0 - 0.6, z0, 1], [z1, z1 + 0.6, -1]]) for (let x = lx0; x < x1; x += 2) { const e = Math.min(x + 2, x1), top = e <= sky + 1 ? 0 : -0.4, foot = BAL / n * Math.floor((x1 - x) / run) - 0.6, door = s > 0 && x < px1 && x + 2 > px0;
      for (let y = Math.max(BAL - 0.6, foot); y < top - 0.01; y += 2) { if (door && y < py) continue; B(v, x, y, f0, e, Math.min(top, y + 2), f1, pickOf(y < -5 ? ROCK : BRICK, x, y + f0)); } }
    B(v, px1, BAL - 0.6, z0 - 0.6, x0 + 0.6, py, z0, ROCK[0]); B(v, lx0, BAL - 0.6, z0 - 0.6, px0, py, z0, ROCK[2]); // the wall on both sides of the way in
    B(v, lx0 - 0.8, BAL - 0.6, z0 - 0.6, lx0, 0, z1 + 0.6, ROCK[1]); B(v, x1, -1.6, z0, x1 + 0.3, 0, z1, ROCK[1]);
    // the vault: it follows the stair down
    for (const [a, b, y] of [[lx0, x0 + 0.6, -4.2], [x0 + 0.6, 72.6, -3.4], [72.6, sky, -2.4]]) { B(v, a, y, z0, b, -0.4, z1, pickOf(BRICK, a, 1)); B(v, b - 0.35, y - 0.28, z0, b, y, z1, TRIM); }
    B(v, lx0, BAL - 0.8, z0, x0, BAL, z1, PAVE[2]); B(v, px0, BAL - 0.8, 31, px1, BAL, z0, PAVE[1]);
    // a rail along the wall
    for (let k = 1; k < n; k += 3) { const x = x1 - run * k, y = (BAL / n) * k + 0.95; B(w, x - 3 * run, y - 1, z1 - 0.16, x, y - 0.93, z1 - 0.08, IRON2); B(w, x - 0.05, y - 1, z1 - 0.16, x + 0.05, y, z1 - 0.06, IRON); B(w, x - 3 * run, y - 0.35, z1 - 0.18, x, y - 0.27, z1 - 0.1, IRON2); }
    // ivy that has found its way in, moss lower down
    for (let k = 0; k < 30; k++) { const x = sky + h2(k, 71) * 8.6; ivy(w, x, 0.72, k % 2 ? z0 + 0.02 : z1 - 0.2, 0.7 + h2(71, k) * 2.6, 0, k); }
    for (let k = 0; k < 7; k++) fern(w, lx0 + 0.4 + h2(k, 9) * 3.4, BAL, k % 2 ? z0 + 0.3 : z1 - 0.3, k);
    for (const l of LAMPS_AT.well) lamp(v, w, l);
  });
  const g = group(v, w), out = board(1.5, 0.46); out.say(["SORTIE ↑"]); put(g, out, 71.7, -4.05, (z0 + z1) / 2 + 0.6, -Math.PI / 2); return g;
}

/* --- the great cistern: 40 × 40 m, 12 m under its vaults --- */
export function buildHall() {
  const v = new Vox(), w = new Vox(), [x0, z0, x1, z1] = ROOMS.hall, [hx0, hz0, hx1, hz1] = HOLE, SP = -7, CR = -3.25, [bx0, bz0, bx1, bz1] = BALCONY, F_ = FLIGHT;
  named(() => {
    floor(v, w, ROOMS.hall); floor(v, w, ROOMS.storeDoor); floor(v, w, ROOMS.galleryDoor);
    const [px0, , px1, , , py] = ROOMS.pass; wall(v, 0, z1, z1 + 0.9, -1, x0 - 1, x1 + 1, FL - 1.3, BAL, [], 4); wall(v, 0, z1, z1 + 0.9, -1, x0 - 1, x1 + 1, BAL, CEIL, [[px0, px1, py]], 0); // (the way in is high in the south wall)
    wall(v, 0, z0 - 1.4, z0, 1, x0 - 1, x1 + 1, FL - 1.3, CEIL, [[ROOMS.galleryDoor[0], ROOMS.galleryDoor[2], ROOMS.galleryDoor[5]]], 4);
    wall(v, 1, x0 - 1, x0, 1, z0, z1, FL - 1.3, CEIL, [[ROOMS.hideDoor[1], ROOMS.hideDoor[3], ROOMS.hideDoor[5]]], 4); wall(v, 1, x1, x1 + 1.4, -1, z0, z1, FL - 1.3, CEIL, [[ROOMS.storeDoor[1], ROOMS.storeDoor[3], ROOMS.storeDoor[5]]], 4);
    // the vaults: a flat of brick between the arches, open under the grate
    for (const [a, c, b, d] of [[x0 - 1, z0 - 1, hx0, z1 + 1], [hx1, z0 - 1, x1 + 1, z1 + 1], [hx0, z0 - 1, hx1, hz0], [hx0, hz1, hx1, z1 + 1]]) for (let x = a; x < b; x += 6) for (let z = c; z < d; z += 6) B(v, x, CEIL, z, Math.min(b, x + 6), CEIL + 0.9, Math.min(d, z + 6), pickOf(BRICK, x, z));
    for (const [a, b, c, d] of [[hx0 - 0.7, hz0 - 0.7, hx1 + 0.7, hz0], [hx0 - 0.7, hz1, hx1 + 0.7, hz1 + 0.7], [hx0 - 0.7, hz0, hx0, hz1], [hx1, hz0, hx1 + 0.7, hz1]]) B(v, a, CEIL - 0.5, b, c, -0.98, d, TRIM);
    for (const z of [17, 4]) for (const [a, b] of [[x0, 71], [73, 83], [85, 95], [97, x1]]) arch(v, 0, z, 1.4, a, b, SP, CR, CEIL); for (const x of [72, 84, 96]) for (const [a, b] of [[z0, 3], [5, 16], [18, z1]]) arch(v, 1, x, 1.4, a, b, SP, CR, CEIL);
    for (const [x, z] of PILLARS) { const at = (r, a, b, c) => B(v, x - r, a, z - r, x + r, b, z + r, c);
      at(1.6, FL - 1.3, FL + 0.35, ROCK[0]); at(1.35, FL + 0.35, FL + 0.7, TRIM); for (let y = FL + 0.7, k = 0; y < SP - 0.7; y += 1.05, k++) at(k % 3 === 2 ? 1.06 : 1, y, Math.min(SP - 0.6, y + 1.05), k % 3 === 2 ? TRIM2 : BRICK[k % 2]); at(1.25, SP - 0.6, SP - 0.25, TRIM); at(1.45, SP - 0.25, SP + 0.1, TRIM2); at(0.98, SP + 0.1, CEIL, BRICK[2]);
      if (h2(x, z) > 0.35) { ivy(w, x + 1.02, SP - 0.4, z - 0.4 + h2(z, x), 1.4 + h2(x + 1, z) * 2.6, 1, x + z); ivy(w, x - 0.3, SP - 0.3, z + 1.02, 1 + h2(x, z + 1) * 2.2, 0, x - z); } fern(w, x - 1.3, FL + 0.35, z + 1.28, x); }
    // the balcony, on corbels, and its flight
    B(v, bx0, BAL - 0.5, bz0, bx1, BAL, bz1, PAVE[0]); B(v, bx0, BAL - 0.62, bz0 - 0.12, bx1, BAL - 0.1, bz0 + 0.3, TRIM); for (let x = bx0 + 1; x < bx1; x += 3) { B(v, x, BAL - 1.3, bz1 - 1.8, x + 0.7, BAL - 0.5, bz1, ROCK[1]); B(v, x, BAL - 2.1, bz1 - 0.9, x + 0.7, BAL - 1.3, bz1, ROCK[2]); }
    for (const x of [71, 76]) { B(v, x - 0.55, FL, bz0 + 0.1, x + 0.55, BAL - 0.5, bz0 + 1.2, ROCK[0]); B(v, x - 0.7, FL, bz0 - 0.05, x + 0.7, FL + 0.5, bz0 + 1.35, TRIM2); }
    for (let k = 0; k < F_.n; k++) { const top = BAL - ((BAL - FL) / F_.n) * (k + 1), x = F_.x0 + k * F_.run; B(v, x, FL, F_.z0, x + F_.run, top, F_.z1, k % 2 ? ROCK[0] : ROCK[2]); B(v, x, top - 0.12, F_.z0 - 0.1, x + F_.run, top + 0.001, F_.z1, k % 2 ? PAVE[0] : PAVE[2]); }
    // rails: the balcony's edge, its end over the hall, the flight's side
    for (let x = bx0 + 0.1; x < bx1 + 0.2; x += 2) { B(w, x, BAL, bz0 + 0.08, x + 0.12, BAL + 1.1, bz0 + 0.2, IRON); } for (const y of [0.45, 1.05]) { B(w, bx0, BAL + y, bz0 + 0.1, bx1 + 0.1, BAL + y + 0.08, bz0 + 0.18, IRON2); B(w, bx1, BAL + y, bz0 + 0.1, bx1 + 0.08, BAL + y + 0.08, F_.z0 - 0.1, IRON2); }
    for (let k = 0; k < F_.n; k += 2) { const top = BAL - ((BAL - FL) / F_.n) * (k + 1), x = F_.x0 + k * F_.run; B(w, x, top, F_.z0 - 0.08, x + 0.1, top + 1.1, F_.z0 + 0.02, IRON); B(w, x, top + 0.98 - 0.33, F_.z0 - 0.07, x + 1.2, top + 1.06 - 0.33, F_.z0 + 0.01, IRON2); B(w, x, top + 0.98, F_.z0 - 0.07, x + 0.6, top + 1.06, F_.z0 + 0.01, IRON2); }
    // the bridge at the north, planks over the channel; the slabs at the foot of the waterfall
    for (let k = 0; k < 7; k++) B(v, 88.7, FL - 0.04, -8 + k * 0.32, 91.3, FL + 0.1, -7.72 + k * 0.32, k % 2 ? WOOD : WOOD2); for (const z of [-8.1, -5.85]) { B(w, 88.6, FL + 0.95, z, 91.4, FL + 1.03, z + 0.08, WOOD); for (const x of [88.6, 91.3]) B(w, x, FL, z, x + 0.1, FL + 1, z + 0.1, WOOD2); }
    // where the water goes: a mouth on each side of a causeway, and the drain, under its lintel, behind its bars
    const mouth = (ax, f, s, a, b) => { const q = (p0, p1, y0, y1, d0, d1, c) => (ax ? B(w, f + s * d0, y0, p0, f + s * d1, y1, p1, c) : B(w, p0, y0, f + s * d0, p1, y1, f + s * d1, c)); q(a, b, BED, FL - 0.06, 0, 0.03, "#0a0a0d"); q(a - 0.3, a, BED, FL + 0.06, 0, 0.12, TRIM2); q(b, b + 0.3, BED, FL + 0.06, 0, 0.12, TRIM2); for (let p = a + 0.3; p < b - 0.05; p += 0.42) q(p, p + 0.08, BED, FL - 0.04, 0.03, 0.1, RUST); };
    for (const [a, b, c, d] of CULVERTS) if (d - b > 2.5) { mouth(0, b, -1, a, c); mouth(0, d, 1, a, c); } else { mouth(1, a, -1, b, d); mouth(1, c, 1, b, d); }
    mouth(0, DRAIN[1], -1, DRAIN[0], DRAIN[2]); B(v, DRAIN[0] - 0.4, FL - 0.1, DRAIN[1] - 0.14, DRAIN[2] + 0.4, FL + 0.42, DRAIN[1] + 0.5, TRIM);
    // the Tri's pipe: a mouth of brick out of the west wall, three bars, a stain under it
    B(v, 62, -6.3, 20.4, 63.1, -5.7, 23.6, BRICK[1]); for (const z of [20.4, 23]) B(v, 62, -5.7, z, 63.1, -4, z + 0.6, BRICK[0]); B(v, 62, -4, 20.4, 63.2, -3.4, 23.6, TRIM2); B(w, 62.05, -5.7, 21, 62.1, -4, 23, "#0a0a0d"); for (let z = 21.3; z < 23; z += 0.45) B(w, 62.9, -4.6, z, 63, -4, z + 0.1, RUST); B(w, 62.01, -13.9, 21.2, 62.06, -6.3, 22.8, "#3a3b34");
    B(v, 64, FL - 0.3, 20.2, 65.6, FL + 0.12, 23.8, TRIM2); B(v, 63.9, FL + 0.12, 20.2, 64.05, FL + 0.3, 23.8, TRIM); B(v, 65.55, FL + 0.12, 20.2, 65.7, FL + 0.3, 23.8, TRIM); // a slab over what it lets out
    // ferns along the walls, ivy that comes down by the grate; mushrooms where no lamp burns
    for (let k = 0; k < 44; k++) { const t = h2(k, 21), s = k % 4, x = s < 2 ? x0 + 1 + t * 38 : s === 2 ? x0 + 0.35 : x1 - 0.35, z = s === 0 ? z0 + 0.35 : s === 1 ? z1 - 0.35 : z0 + 1 + t * 38; if (!wet(x, z) && !(s === 1 && x > 79 && x < 92) && !(s > 1 && z > -7 && z < 5) && !(s > 1 && z > 8.5 && z < 13.5)) fern(w, x, FL, z, k); }
    for (let k = 0; k < 22; k++) { const t = h2(k, 61) * 4.8, s = k % 4; ivy(w, s < 2 ? hx0 + t : s === 2 ? hx0 + 0.02 : hx1 - 0.2, -0.9, s === 0 ? hz0 + 0.02 : s === 1 ? hz1 - 0.2 : hz0 + t, 1.6 + h2(61, k) * 3.6, s > 1 ? 1 : 0, k + 40); }
    for (const [x, z, n, k] of [[62.7, -8.2, 9, 1], [101.2, -7.9, 9, 2], [101.2, 21, 7, 3], [62.7, 7.2, 8, 4], [98.6, 28.2, 5, 5], [78.3, -7.9, 6, 6], [70.6, 5.4, 5, 7], [97.4, 15.6, 6, 8], [85.4, 2.7, 6, 9], [78.2, -4.3, 5, 10], [62.8, 25.6, 7, 11]]) shrooms(w, x, wet(x, z) ? FL + 0.36 : FL, z, n, k);
    // the store of whoever looks after the place: crates, barrels, a boat tied to its post
    for (const [x, z, s] of [[73, 30, 1], [74.2, 29.9, 0.8], [73.5, 29.2, 0.6], [100.6, 29.6, 1.1], [99.4, 30, 0.8]]) { B(v, x, FL, z, x + s, FL + s, z + s, WOOD); B(w, x - 0.03, FL + s * 0.42, z - 0.03, x + s + 0.03, FL + s * 0.56, z + s + 0.03, WOOD2); }
    B(v, 93, FL - 0.62, 21.2, 96.4, FL - 0.4, 22.8, WOOD2); for (const z of [21.1, 22.7]) B(v, 92.8, FL - 0.4, z, 96.6, FL + 0.05, z + 0.2, WOOD); for (const x of [92.7, 96.5]) B(v, x, FL - 0.4, 21.2, x + 0.2, FL + 0.18, 22.8, WOOD); B(v, 94.4, FL - 0.1, 21.2, 94.8, FL, 22.8, WOOD2); B(v, 98.3, FL, 21.8, 98.55, FL + 0.8, 22.05, WOOD2);
    for (const l of LAMPS_AT.hall) lamp(v, w, l);
  });
  return group(v, w);
}
/* --- the small places --- */
export function buildRooms() {
  const v = new Vox(), w = new Vox(), room = ([x0, z0, x1, z1, y, c], sides) => { floor(v, w, [x0, z0, x1, z1, y]); for (let x = x0 - 0.8; x < x1 + 0.8; x += 4) B(v, x, c, z0 - 0.8, Math.min(x1 + 0.8, x + 4), c + 0.7, z1 + 0.8, pickOf(BRICK, x, z0)); sides(); };
  const R = ROOMS;
  named(() => {
    // THE HIDEOUT, behind the waterfall
    room(R.hide, () => { const [x0, z0, x1, z1, y, c] = R.hide; wall(v, 1, x0 - 0.8, x0, 1, z0 - 0.8, z1 + 0.8, y - 1, c); wall(v, 0, z0 - 0.8, z0, 1, x0, x1 + 1, y - 1, c); wall(v, 0, z1, z1 + 0.8, -1, x0, x1 + 1, y - 1, c); });
    floor(v, w, R.hideDoor);
    B(v, 56, FL, -3, 56.7, FL + 0.44, 0.6, ROCK[2]); B(v, 55.9, FL + 0.44, -3.1, 56.8, FL + 0.56, 0.7, WOOD); B(v, 55.55, FL + 0.56, -3.1, 55.7, FL + 1.3, 0.7, WOOD2); B(v, 56.1, FL + 0.56, -2.7, 56.6, FL + 0.72, -2, "#8a2a33"); // a bench, a cushion
    B(v, 57.6, FL, 2.6, 58.9, FL + 0.7, 3.6, WOOD); B(w, 57.55, FL + 0.7, 2.55, 58.95, FL + 0.78, 3.65, WOOD2); for (const [x, z, h, c] of [[57.8, 2.8, 0.34, "#b87333"], [58.3, 3, 0.16, "#e9e4d6"], [58.5, 3.3, 0.16, "#e9e4d6"]]) B(w, x, FL + 0.78, z, x + 0.22, FL + 0.78 + h, z + 0.22, c); // a crate for a table, a kettle and two cups
    B(v, 57, FL, -2.7, 59.6, FL + 0.03, 0.3, "#4a4550"); B(w, 57.2, FL + 0.03, -2.5, 59.4, FL + 0.035, 0.1, "#6a5a5e");
    for (const [x, z, n, k] of [[56.2, 3.6, 12, 21], [60, -5.8, 9, 22], [60.2, 3.8, 8, 23], [56.2, -4.4, 6, 24]]) shrooms(w, x, FL, z, n, k);
    // THE STORE: niches on three sides, a bale in each (sewers-data.js)
    room(R.store, () => { const [x0, z0, x1, z1, y, c] = R.store; for (const [ax, f0, f1, s, a, b] of [[1, x1 + 0.9, x1 + 1.7, -1, z0 - 1, z1 + 1], [0, z0 - 1.7, z0 - 0.9, 1, x0, x1 + 1], [0, z1 + 0.9, z1 + 1.7, -1, x0, x1 + 1]]) wall(v, ax, f0, f1, s, a, b, y - 1, c + 0.7);
      for (const [ax, f0, f1, list, a, b] of [[1, x1, x1 + 1, STORE.filter((q) => q[2] === 0), z0, z1], [0, z0 - 1, z0, STORE.filter((q) => q[2] === 1), x0, x1], [0, z1, z1 + 1, STORE.filter((q) => q[2] === 2), x0, x1]]) { let at = a - 0.9; const seg = (p, q, r, s, col) => (ax ? B(v, f0, r, p, f1, s, q, col) : B(v, p, r, f0, q, s, f1, col));
        for (const q of [...list].sort((m, n) => (ax ? m[1] - n[1] : m[0] - n[0]))) { const m = ax ? q[1] : q[0]; seg(at, m - 0.95, y - 1, c, pickOf(BRICK, m, f0)); seg(m - 0.95, m + 0.95, y + 2.7, c, BRICK[1]); seg(m - 0.95, m + 0.95, y - 1, y + 0.18, TRIM); seg(m - 0.95, m - 0.6, y + 2.35, y + 2.7, TRIM2); seg(m + 0.6, m + 0.95, y + 2.35, y + 2.7, TRIM2); at = m + 0.95; } seg(at, b + 0.9, y - 1, c, BRICK[0]); }
      arch(v, 1, 108.9, 1, z0, z1, y + 3.4, c - 0.3, c); });
    B(v, 106.4, FL, 10, 109.6, FL + 0.85, 12, WOOD); B(v, 106.3, FL + 0.85, 9.9, 109.7, FL + 0.97, 12.1, WOOD2); for (let k = 0; k < 5; k++) surfAs(w, "cloth", () => w.box(106.6 + k * 0.12, FL + 0.97 + k * 0.05, 10.3 + (k % 2) * 0.1, 0.7, 0.05, 0.9, k % 2 ? "#e9e4d6" : "#d8d0ba")); B(w, 108.4, FL + 0.97, 10.4, 108.7, FL + 1.25, 10.7, "#8a2a33"); B(w, 108.45, FL + 1.25, 10.45, 108.65, FL + 1.3, 10.65, "#d8d0ba"); B(w, 109, FL + 0.97, 11.2, 109.3, FL + 1.02, 11.5, "#8a2a33"); // the table where they are tied: sheets, a ball of string
    // THE GALLERY: the channel between two ledges, an arch every five metres, a bridge halfway
    room(R.gallery, () => { const [x0, z0, x1, z1, y, c] = R.gallery; wall(v, 1, x0 - 0.8, x0, 1, z0, z1, y - 1.3, c); wall(v, 1, x1, x1 + 0.8, -1, z0, z1, y - 1.3, c); for (let z = z0 + 2.2; z < z1; z += 5) arch(v, 0, z, 0.9, x0, x1, y + 3, c - 0.2, c + 0.1); });
    for (let k = 0; k < 7; k++) B(v, 88.8, FL - 0.04, -22.6 + k * 0.32, 91.2, FL + 0.1, -22.32 + k * 0.32, k % 2 ? WOOD : WOOD2);
    for (const [x, z, n, k] of [[87.5, -12.2, 7, 31], [92.5, -19, 9, 32], [87.5, -28.4, 9, 33], [92.5, -31.6, 5, 34]]) shrooms(w, x, FL, z, n, k); for (let k = 0; k < 14; k++) fern(w, k % 2 ? 87.3 : 92.7, FL, -32 + h2(k, 51) * 21, k + 200);
    B(v, 87.1, FL + 2.9, -33, 87.4, FL + 3.2, -10.4, RUST); for (let z = -31; z < -11; z += 4) B(v, 87, FL + 2.8, z, 87.5, FL + 3.3, z + 0.25, IRON); // a pipe along the wall
    // THE SLUICE ROOM: the water comes in by a round mouth, two wheels, and the level of the day in its glass (sewers-data.js)
    floor(v, w, R.sluiceDoor);
    room(R.sluice, () => { const [x0, z0, x1, z1, y, c] = R.sluice; wall(v, 1, x0 - 0.8, x0, 1, z0 - 0.8, z1 + 0.8, y - 1.3, c); wall(v, 1, x1, x1 + 0.8, -1, z0 - 0.8, z1 + 0.8, y - 1.3, c); wall(v, 0, z0 - 0.8, z0, 1, x0, x1, y - 1.3, c); wall(v, 0, z1, z1 + 1.2, -1, x0, x1, y - 1.3, c, [[R.sluiceDoor[0], R.sluiceDoor[2], R.sluiceDoor[5]]]); arch(v, 0, -40, 1, x0, x1, y + 4.6, c - 0.4, c); });
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, r = 1.75, x = 90 + Math.cos(a) * r, y = FL + 0.9 + Math.sin(a) * r; if (y < FL - 0.6) continue; B(v, x - 0.35, y - 0.35, -46, x + 0.35, y + 0.35, -45.1, k % 2 ? IRON2 : RUST); } B(w, 88.6, FL - 1, -45.98, 91.4, FL + 2.3, -45.9, "#050a0c");
    for (const x of [87, 93]) { B(v, x - 0.3, FL, -44.6, x + 0.3, FL + 0.9, -44, IRON); B(v, x - 0.08, FL + 0.9, -44.4, x + 0.08, FL + 1.5, -44.2, IRON2); } // the wheels' feet (the wheels turn: sewers-life.js)
    for (const [x, z, n, k] of [[83.7, -45.2, 8, 41], [96.3, -35, 7, 42], [96.2, -45.2, 6, 43]]) shrooms(w, x, FL, z, n, k);
    for (const l of LAMPS_AT.rooms) lamp(v, w, l);
  });
  return group(v, w);
}
// the store's niches: [x, z, wall (0 east, 1 north, 2 south)], the biggest first in front of the door
export const STORE = [[114.9, 11, 0], [114.9, 8.3, 0], [114.9, 13.7, 0], [114.9, 5.6, 0], [114.9, 16.4, 0], [107, 3.5, 1], [111, 3.5, 1], [105.2, 18.5, 2], [109.4, 18.5, 2]];

/* --- the heap: what he ignored since midnight, one ball for three or four messages, 300 at most (as before) --- */
export function buildHeap(ignored) {
  const v = new Vox(), n = Math.min(300, Math.round(ignored / 3.5)), r = rng(3), R = heapSize(ignored);
  const top = (x, z) => { const d = Math.hypot(x, z) / R; return d > 1 ? 0 : Math.round(((1 - d) ** 0.85 * 2.05 + (h2(x * 3.1, z * 3.7) - 0.5) * 0.34) / 0.085) * 0.085; };
  surfAs(v, "cloth", () => { for (let x = -3.2; x < 3.2; x += 0.4) for (let z = -3.2; z < 3.2; z += 0.4) { const h = top(x + 0.2, z + 0.2); if (h < 0.08) continue; const o = (h2(x, z) - 0.5) * 0.12, c = ["#cfc7b0", "#bdb59d", "#dcd4bd", "#a9a18b"][Math.floor(h2(z, x) * 4)]; B(v, HEAP[0] + x + o, FL, HEAP[1] + z - o, HEAP[0] + x + 0.46 + o, FL + h, HEAP[1] + z + 0.46 - o, c); if (h2(x + 1, z) > 0.45) v.box(HEAP[0] + x - 0.06, FL + h, HEAP[1] + z + 0.02, 0.5, 0.025, 0.36, "#e6dfcc"); } });
  for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * (R + 0.5), x = Math.cos(a) * d, z = Math.sin(a) * d; posteWad(v, HEAP[0] + x - 0.2, FL + top(Math.floor(x / 0.4) * 0.4 + 0.2, Math.floor(z / 0.4) * 0.4 + 0.2), HEAP[1] + z - 0.2, i); }
  return v.build();
}
export const STEP = 0.34, HEAP_MAX = 3.1, heapSize = (ignored) => Math.min(HEAP_MAX, 1 + Math.sqrt(Math.min(300, ignored / 3.5)) * 0.122);

let heapBoxes = [];
export function fitHeap(ignored) { const R = heapSize(ignored); heapBoxes.forEach((b, k) => { const q = R * (1 - k / 6.4) * 0.9; b[0] = HEAP[0] - q; b[2] = HEAP[1] - q; b[3] = HEAP[0] + q; b[5] = HEAP[1] + q; }); }

/* --- what stands in your way, laid once with the world: a list, nothing to draw --- */
export function sewerSolids(ignored) {
  const s = (x0, y0, z0, x1, y1, z1) => solid(x0, y0, z0, x1 - x0, y1 - y0, z1 - z0), { x1, z0, z1, sky } = STAIR, F_ = FLIGHT;
  // the surface
  for (const q of [[sky - 0.6, -0.4, z0 - 0.6, x1 - 0.2, 1.5, z0], [sky - 0.6, -0.4, z1, x1 - 0.2, 1.5, z1 + 0.6], [sky - 0.6, -0.4, z0, sky, 1.5, z1], [x1 - 0.2, 0, z0 - 0.75, x1 + 0.7, 3.4, z0], [x1 - 0.2, 0, z1, x1 + 0.7, 3.4, z1 + 0.75], [61.6, -1, 27.3, 64.4, 0.35, 28.7], [64.2, 0, 25.8, 67.8, 3.9, 30.2], [70.2, 0, 22, 71.2, 1.25, 23], [81, 0, 29.6, 82, 1.25, 30.6], [74.4, 0, 19.85, 77.5, 0.54, 20.55], [74.4, 0, 28.55, 77.5, 0.54, 29.25]]) s(...q);
  for (const [a, b, y] of [[66.4, 71, -4.2], [71, 72.6, -3.4], [72.6, sky, -2.4]]) s(a, y, z0, b, -0.05, z1);
  // the cistern: pillars, the balcony as a floor (it is a ceiling under it), rails, posts, crates, the boat, the bridge
  for (const [x, z] of PILLARS) { s(x - 1.6, BED, z - 1.6, x + 1.6, FL + 0.35, z + 1.6); s(x - 1.05, FL, z - 1.05, x + 1.05, CEIL, z + 1.05); }
  s(62, BAL - 0.6, 27, 80, BAL, 31); s(62, BAL, 27.02, 80, BAL + 1.1, 27.22); s(80, BAL, 27.02, 80.12, BAL + 1.1, F_.z0); s(F_.x0, FL, F_.z0, F_.x0 + 3, BAL - 2.2, F_.z1);
  for (let k = 0; k < F_.n; k += 2) { const top = BAL - ((BAL - FL) / F_.n) * (k + 1), x = F_.x0 + k * F_.run; s(x, top - 0.4, F_.z0 - 0.1, x + 2 * F_.run, top + 1.05, F_.z0 + 0.02); }
  for (const x of [71, 76]) s(x - 0.7, FL, 27, x + 0.7, BAL - 0.5, 28.3);
  for (const q of [[DRAIN[0] - 0.4, FL - 0.1, DRAIN[1] - 0.14, DRAIN[2] + 0.4, FL + 0.42, DRAIN[1] + 0.5], [73, FL, 29.2, 75, FL + 1, 31], [99.4, FL, 29.6, 101.7, FL + 1.1, 30.9], [92.7, BED, 21.1, 96.7, FL + 0.1, 22.9], [98.3, FL, 21.8, 98.55, FL + 0.8, 22.05], [64, FL - 0.3, 20.2, 65.6, FL + 0.12, 23.8], [88.7, FL - 0.3, -8.1, 91.3, FL + 0.1, -5.7], [88.8, FL - 0.3, -22.6, 91.2, FL + 0.1, -20.4]]) s(...q);
  // the heap, laid at its widest (the grid of the solids is made once), then brought to the day's size
  heapBoxes = Array.from({ length: 6 }, (_, k) => s(HEAP[0] - HEAP_MAX, FL + k * STEP, HEAP[1] - HEAP_MAX, HEAP[0] + HEAP_MAX, FL + (k + 1) * STEP, HEAP[1] + HEAP_MAX)); fitHeap(ignored);
  // the small places
  for (const q of [[55.5, FL, -3.1, 56.8, FL + 0.56, 0.7], [57.55, FL, 2.55, 58.95, FL + 0.78, 3.65], [106.3, FL, 9.9, 109.7, FL + 0.97, 12.1], [85.9, FL, -44.6, 86.5, FL + 1.9, -44], [93.5, FL, -44.6, 94.1, FL + 1.9, -44]]) s(...q);
}
