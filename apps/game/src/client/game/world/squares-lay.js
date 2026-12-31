import { pick, rng } from "../engine/boot.js";
import { solid } from "../engine/three-setup.js";
import { g3Cloth } from "../engine/grain-fitted.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { SURF, surfAs, surfMean } from "../engine/surfaces.js";
import { cellarCut, cutOut } from "./archive-plan.js";
import { COBBLE, CX, CZ, GROUND } from "./land.js";
import { fmPatchTile } from "./shapes.js";

/* ---------- what the castle's square is laid and furnished with (trial) ---------- */
// The floors, by name. Stone comes in the road's own tones, so that the square is the end of the road and not another place
const floors = () => ({
  yard: ["flag", "#a69e8b"], pale: ["flag", surfMean(COBBLE.heart)], road: ["cobble", surfMean(COBBLE.main), 2], lane: ["cobble", surfMean([...COBBLE.street, ...COBBLE.frame, ...COBBLE.frame]), 0],
  setts: ["cobble", surfMean(COBBLE.street)], dark: ["cobble", surfMean(COBBLE.frame)], sand: ["earth", "#c4a873"], lawn: ["lawn", GROUND[0][2]],
});
let FLOOR;
/** Lays the whole square: `at(x, z)` names the floor of a half-metre cell. Cells alike are laid as one piece (at most 8 m, as the lamps' light is worked out near each). */
export function lay(v, grass, at, stair) {
  const openings = (r) => cutOut(r, stair).flatMap(cellarCut);
  FLOOR = floors(); // (a mean of colours needs the engine up)
  const S = 0.5, nx = (2 * CX) / S, nz = (2 * CZ) / S, cell = new Array(nx * nz), MAX = 8 / S;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) cell[i + j * nx] = at(-CX + (i + 0.5) * S, -CZ + (j + 0.5) * S);
  const kind = cell.slice();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = cell[i + j * nx]; if (!k) continue;
    let w = 1, d = 1; while (w < MAX && i + w < nx && cell[i + w + j * nx] === k) w++;
    const row = (jj) => { for (let a = 0; a < w; a++) if (cell[i + a + jj * nx] !== k) return false; return true; };
    while (d < MAX && j + d < nz && row(j + d)) d++;
    for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) cell[i + a + (j + b) * nx] = null;
    piece(v, grass, openings, k, -CX + i * S, -CZ + j * S, w * S, d * S);
  }
  // one sheet of stone just under: no hole shows where a large piece meets small ones
  SURF.auto = "flag"; for (const r of openings([-CX, -CZ, CX, CZ])) v.top(r[0], -0.04, r[1], r[2] - r[0], r[3] - r[1], FLOOR.yard[1]);
  // each metre of lawn its own green, as in the meadows
  for (let x = -CX; x < CX; x += 4) for (let z = -CZ; z < CZ; z += 4) fmPatchTile(x, z, 4, GROUND[0], 2);
  return (x, z) => kind[Math.floor((x + CX) / S) + Math.floor((z + CZ) / S) * nx];
}
function piece(v, grass, openings, k, x, z, w, d) {
  const [kind, hex, run = null] = FLOOR[k];
  for (const [a, b, c, e] of openings([x, z, x + w, z + d])) {
    if (kind === "lawn") { grass.top(a, 0, b, c - a, e - b, hex); continue; }
    if (kind === "earth") { natOn("earth"); v.top(a, 0, b, c - a, e - b, hex); natOff(); continue; }
    SURF.auto = kind; SURF.run = run; v.top(a, 0, b, c - a, e - b, hex); SURF.run = null;
  }
}
/** How far a place is from the well's middle, in an octagon's rings. */
export const ring = (x, z) => { const a = Math.abs(x), b = Math.abs(z - 12); return Math.max(a, b, (a + b) * 0.7071); };
export const inside = (x, z, [x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1;

/* --- things that grow --- */
export const hedge = (v, x, z, w, d, h = 0.6, c = "#2f6b34") => { natOn("bush"); v.box(x, 0, z, w, h, d, c); natOff(); };
// flowers in a rectangle, two in five of the squares of half a metre: a bed, not a carpet. The colours are the ones asked for
export function flowers(v, x, z, w, d, colours, y = 0) {
  const r = rng(Math.round(x * 31 + z * 17) + 900), auto = v.auto; v.auto = false;
  for (let a = 0; a < w * 2; a++) for (let b = 0; b < d * 2; b++) { if (r() < 0.4) continue; const fx = x + a / 2 + r() * 0.25, fz = z + b / 2 + r() * 0.25, h = 0.2 + r() * 0.15; surfAs(v, false, () => v.box(fx, y, fz, 0.1, h, 0.1, "#2f6b34").box(fx - 0.07, y + h, fz - 0.07, 0.24, 0.18, 0.24, pick(colours, r))); }
  v.auto = auto;
}
/** A bed: a stone kerb, a low hedge inside it, lawn (laid with the floor) and a line of flowers along the hedge. */
export function bed(v, [x0, z0, x1, z1], colours) {
  const w = x1 - x0, d = z1 - z0, K = 0.25, H = 0.5, st = "#8d8d98";
  v.box(x0, 0, z0, w, 0.2, K, st).box(x0, 0, z1 - K, w, 0.2, K, st).box(x0, 0, z0 + K, K, 0.2, d - 2 * K, st).box(x1 - K, 0, z0 + K, K, 0.2, d - 2 * K, st);
  const a = x0 + K, b = z0 + K, c = x1 - K, e = z1 - K;
  hedge(v, a, b, c - a, H); hedge(v, a, e - H, c - a, H); hedge(v, a, b + H, H, e - b - 2 * H); hedge(v, c - H, b + H, H, e - b - 2 * H);
  const i = H + 0.15; flowers(v, a + i, b + i, c - a - 2 * i, 0.5, colours); flowers(v, a + i, e - i - 0.5, c - a - 2 * i, 0.5, colours);
}
/** The stone edge of a tree's own square of grass, `r` from its trunk. */
export const pit = (v, x, z, r) => { const K = 0.25; v.box(x - r, 0, z - r, 2 * r, 0.2, K, "#8d8d98").box(x - r, 0, z + r - K, 2 * r, 0.2, K, "#8d8d98").box(x - r, 0, z - r + K, K, 0.2, 2 * r - 2 * K, "#8d8d98").box(x + r - K, 0, z - r + K, K, 0.2, 2 * r - 2 * K, "#8d8d98"); };
/* --- things that are built --- */
// four posts and a roof of cloth in stripes, lower in front (dz: +1 its front looks south, -1 north)
export function awning(v, x, z, w, d, dz, colours, wood = "#4a2f18") {
  const hi = 3, lo = 2.5, back = dz > 0 ? z : z + d - 0.2, front = dz > 0 ? z + d - 0.2 : z;
  for (const px of [x, x + w - 0.2]) v.box(px, 0, back, 0.2, hi, 0.2, wood).box(px, 0, front, 0.2, lo, 0.2, wood);
  v.box(x, hi, back, w, 0.14, 0.2, wood).box(x, lo, front, w, 0.14, 0.2, wood);
  const n = Math.round(w / 0.75), sw = (w + 0.4) / n;
  g3Cloth(v, () => { for (let k = 0; k < n; k++) { const c = colours[k % 2]; for (let s = 0; s < 4; s++) { const sd = (d + 0.4) / 4, y = hi + 0.14 - s * 0.14, zz = dz > 0 ? z - 0.2 + s * sd : z + d + 0.2 - (s + 1) * sd; v.box(x - 0.2 + k * sw, y, zz, sw, 0.14, sd, c); } v.box(x - 0.2 + k * sw, lo - 0.02, dz > 0 ? z + d + 0.14 : z - 0.2, sw, 0.22, 0.06, colours[(k + 1) % 2]); } });
}
// a pole and its long banner, both sides
export function standard(v, x, z, c, trim = "#d9b84a") {
  v.box(x - 0.25, 0, z - 0.25, 0.5, 0.35, 0.5, "#7d7d8c").box(x - 0.08, 0.35, z - 0.08, 0.16, 5.2, 0.16, "#4a2f18").box(x - 0.14, 5.55, z - 0.14, 0.28, 0.28, 0.28, trim).box(x - 0.75, 5, z - 0.06, 1.5, 0.12, 0.12, "#4a2f18");
  g3Cloth(v, () => v.box(x - 0.6, 2.7, z + 0.09, 1.2, 2.3, 0.08, c).box(x - 0.6, 2.4, z + 0.09, 0.4, 0.3, 0.08, c).box(x + 0.2, 2.4, z + 0.09, 0.4, 0.3, 0.08, c));
  v.box(x - 0.25, 3.6, z + 0.17, 0.5, 0.5, 0.03, trim);
}
export const table = (v, x, z, w, d, c = "#6b4527") => { v.box(x, 0.72, z, w, 0.12, d, c); for (const [a, b] of [[0.1, 0.1], [w - 0.26, 0.1], [0.1, d - 0.26], [w - 0.26, d - 0.26]]) v.box(x + a, 0, z + b, 0.16, 0.72, 0.16, "#4a2f18"); solid(x, 0, z, w, 0.84, d); };
export const sack = (v, x, z, s = 1) => v.box(x, 0, z, 0.7 * s, 0.6 * s, 0.7 * s, "#c9a66b").box(x + 0.18 * s, 0.6 * s, z + 0.18 * s, 0.34 * s, 0.2 * s, 0.34 * s, "#b89558");
// the hay cart that has always been here, wherever it is put
export function cart(v, x, z) {
  const wood = "#5a3a1e";
  v.box(x, 0.7, z + 0.3, 3.4, 0.5, 1.9, wood).box(x, 1.2, z + 0.3, 0.14, 0.6, 1.9, "#6b4527").box(x + 3.26, 1.2, z + 0.3, 0.14, 0.6, 1.9, "#6b4527").box(x + 0.3, 1.2, z + 0.5, 2.8, 0.5, 1.5, "#d9b84a").box(x + 3.4, 0.8, z + 0.7, 1.8, 0.12, 0.12, wood).box(x + 3.4, 0.8, z + 1.7, 1.8, 0.12, 0.12, wood);
  for (const [a, b] of [[0.4, 0], [2.4, 0], [0.4, 2.2], [2.4, 2.2]]) v.box(x + a, 0, z + b, 0.9, 0.9, 0.2, "#2b2b35"); solid(x, 0, z, 3.4, 1.7, 2.4);
}
// the training ground's straw man and its rack of staves
export function strawMan(v, x, z) { const wood = "#5a3a1e"; v.box(x - 0.1, 0, z, 0.2, 2, 0.2, wood).box(x - 0.8, 1.3, z + 0.02, 1.6, 0.16, 0.16, wood).box(x - 0.32, 0.7, z - 0.2, 0.64, 0.95, 0.6, "#d9b84a").box(x - 0.24, 1.75, z - 0.14, 0.48, 0.44, 0.48, "#c9a63a").box(x - 0.34, 1.1, z - 0.22, 0.68, 0.1, 0.64, "#8a2a33"); solid(x - 0.35, 0, z - 0.2, 0.7, 2.1, 0.6); }
export function staves(v, x, z) { const wood = "#5a3a1e"; v.box(x, 0, z, 0.2, 1.3, 0.2, wood).box(x, 0, z + 4.4, 0.2, 1.3, 0.2, wood).box(x - 0.02, 1.1, z, 0.24, 0.12, 4.6, "#6b4527"); for (let k = 0; k < 6; k++) v.box(x + 0.25, 0.05, z + 0.5 + k * 0.7, 0.1, 1.9, 0.1, k % 2 ? "#8a6a3a" : "#7a5a3a"); solid(x - 0.05, 0, z, 0.45, 1.3, 4.6); }
// a rail between two points, on posts every two metres or so
export function rail(v, x0, z0, x1, z1) {
  const X = z0 === z1, L = X ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / 2));
  for (let k = 0; k <= n; k++) { const t = (L - 0.2) * (k / n); v.box(X ? x0 + t : x0, 0, X ? z0 : z0 + t, 0.2, 1.1, 0.2, "#4a2f18"); }
  for (const y of [0.45, 0.85]) v.box(X ? x0 : x0 + 0.05, y, X ? z0 + 0.05 : z0, X ? L : 0.1, 0.12, X ? 0.1 : L, "#6b4527");
  solid(x0, 0, z0, X ? L : 0.2, 1.1, X ? 0.2 : L);
}
