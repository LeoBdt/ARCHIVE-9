import { PILLARS, wet } from "./sewers-plan.js";

/* ---------- where the water of the sewers goes ----------
   One real current, worked out once on a grid of half metres: it comes in by the sluice, the waterfall and the Tri's pipe, passes under the causeways
   by four culverts, and leaves by the drain at the south. The drawing of the water, its scum and all that floats follow the same answer. */
const X0 = 61, Z0 = -46, NX = 82, NZ = 146, N = NX * NZ;
export const DRAIN = [86, 26, 89]; // x0, z, x1: in the south quay
export const CULVERTS = [[68, 9.5, 70, 12.5], [89, 9.5, 91, 12.5], [77, -1, 79.5, 1], [77, 14, 79.5, 16]];
const inC = (x, z) => CULVERTS.some(([a, b, c, d]) => x > a && x < c && z > b && z < d), channel = (x, z) => z < -38 && x > 89 && x < 91;
export const drawn = (x, z) => wet(x, z) || channel(x, z);
let U = null, W = null, open = null;
function solve() {
  open = new Uint8Array(N); U = new Float32Array(N); W = new Float32Array(N); const p = new Float32Array(N), src = new Float32Array(N), out = new Uint8Array(N), cells = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, x = X0 + i / 2 + 0.25, z = Z0 + j / 2 + 0.25; if (!(drawn(x, z) || inC(x, z)) || PILLARS.some(([a, b]) => Math.abs(x - a) < 1.6 && Math.abs(z - b) < 1.6)) continue;
    open[k] = 1; cells.push(k); if (z < -45.5) src[k] = 0.25; else if (x < 63 && z > -4 && z < 2) src[k] = 0.04; else if (x < 63 && z > 20) src[k] = 0.03; if (z > DRAIN[1] - 0.5 && x > DRAIN[0] && x < DRAIN[2]) out[k] = 1; }
  cells.reverse(); const side = (k, d) => (open[k + d] ? k + d : k);
  for (let n = 0; n < 500; n++) for (const k of cells) { if (out[k]) continue; let s = src[k], c = 0; for (const d of [1, -1, NX, -NX]) if (open[k + d]) { s += p[k + d]; c++; } if (c) p[k] += 1.93 * (s / c - p[k]); }
  for (const k of cells) { const u = (p[side(k, -1)] - p[side(k, 1)]) / 2, w = out[k] ? 0.2 : (p[side(k, -NX)] - p[side(k, NX)]) / 2, m = Math.hypot(u, w); if (m < 1e-5) continue; const v = Math.min(0.95, Math.sqrt(m / 0.25) * 0.6) / m; U[k] = u * v; W[k] = w * v; }
}
const cell = (x, z) => { const i = Math.floor((x - X0) * 2), j = Math.floor((z - Z0) * 2); return i > 0 && j >= 0 && i < NX - 1 && j < NZ - 1 ? j * NX + i : 0; };
// the current at a point, in metres a second, [0, 0] on dry ground
export function current(x, z, to = [0, 0]) { if (!U) solve(); const k = cell(x, z); to[0] = U[k]; to[1] = W[k]; return to; }
export const floats = (x, z) => { if (!U) solve(); return open[cell(x, z)] === 1; };
// how much scum lies there (0..1): where water falls, where it is held up, where it leaves
export function scum(x, z, bank) {
  const far = (a, b, c, d) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - d)), [u, w] = current(x, z), slow = Math.max(0, 1 - Math.hypot(u, w) / 0.42);
  let s = 0.95 * Math.exp(-far(DRAIN[0], DRAIN[1], DRAIN[2], 26) / 1.9) + 0.85 * Math.exp(-far(61, -3.8, 63.2, 1.8) / 1.8) + 0.5 * Math.exp(-far(62, 21, 63.4, 23) / 1.2) + slow * slow * 0.42 * Math.max(0, 1 - bank); for (const c of CULVERTS) s += 0.3 * Math.exp(-far(...c) / 0.9); return Math.min(1, s);
}
