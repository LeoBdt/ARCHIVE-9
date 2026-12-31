import { h2, sh, solid } from "../engine/three-setup.js";
import { g3Cloth } from "../engine/grain-fitted.js";
import { barrel, crate, lantern } from "./land.js";
import { bench } from "./square-paving.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { sack } from "./court-lay.js";

/* ---------- the carriers' yard, between the Tri and the waiting room (trial « La cour retravaillée ») ----------
   Where the mail coach rests between two rounds. Scenery: nothing here counts anything, and nothing carries a red gem. */
export const RELAY = [27, 9.6, 49.4, 18.4];
const hedge = (v, x, z, w, d, h = 0.6, c = "#2f6b34") => { natOn("bush"); v.box(x, 0, z, w, h, d, c); natOff(); };
const table = (v, x, z, w, d, c = "#6b4527") => { v.box(x, 0.72, z, w, 0.12, d, c); for (const [a, b] of [[0.1, 0.1], [w - 0.26, 0.1], [0.1, d - 0.26], [w - 0.26, d - 0.26]]) v.box(x + a, 0, z + b, 0.16, 0.72, 0.16, "#4a2f18"); solid(x, 0, z, w, 0.84, d); };
const WOOD = "#5a3a1e", W2 = "#6b4527", DK = "#4a2f18", IRON = "#2b2b35", RED = "#a8262f", GOLD = "#e0b84a", CREAM = "#efe6cf";

// a wheel in steps of an eighth: a tyre, a rim, eight spokes, a hub. It stands along x
function wheel(v, x, y, z, r, d = 0.16) {
  const U = 0.125, n = Math.ceil(r / U);
  for (let j = -n; j < n; j++) for (let i = -n, from = -n, was = null; i <= n; i++) {
    const a = (i + 0.5) * U, b = (j + 0.5) * U, q = Math.hypot(a, b), k = i === n || q > r ? null : q > r - 0.11 ? IRON : q > r - 0.25 ? W2 : q < 0.2 ? DK : Math.abs(a) < 0.08 || Math.abs(b) < 0.08 || Math.abs(Math.abs(a) - Math.abs(b)) < 0.07 ? "#7a5230" : null;
    if (k !== was) { if (was) v.box(x + from * U, y + j * U, z + (was === IRON ? 0 : 0.02), (i - from) * U, U, was === IRON ? d : d - 0.04, was); from = i; was = k; }
  }
  v.box(x - 0.1, y - 0.1, z - 0.06, 0.2, 0.2, d + 0.12, GOLD);
}
/** The mail coach: 4.4 m long, its shafts to the west. A red body with a gold line, a hood in stripes, the sacks behind it. */
export function coach(v, x, z) {
  const L = 4.2, D = 1.9, auto = v.auto; v.auto = false;
  for (const [a, r] of [[0.85, 0.62], [3.3, 0.8]]) { wheel(v, x + a, r, z - 0.24, r); wheel(v, x + a, r, z + D + 0.08, r); v.box(x + a - 0.07, r - 0.07, z - 0.1, 0.14, 0.14, D + 0.2, DK); }
  v.box(x, 0.86, z + 0.1, L, 0.16, D - 0.2, DK).box(x + 0.05, 1.02, z, L - 0.1, 0.12, D, W2);
  // the body: planks painted red, gold along its top, a cream panel with the envelope on each side
  for (const zz of [z, z + D - 0.1]) { for (let k = 0; k < 3; k++) v.box(x + 0.7, 1.14 + k * 0.26, zz, L - 0.7, 0.245, 0.1, sh(RED, 0.92 + k * 0.08)); const o = zz === z ? -0.02 : 0.02; v.box(x + 0.66, 1.92, zz + o, L - 0.62, 0.09, 0.1, GOLD).box(x + 0.66, 1.12, zz + o, L - 0.62, 0.07, 0.1, GOLD);
    const f = zz === z ? z - 0.035 : z + D; v.box(x + 1.9, 1.24, f, 1.1, 0.62, 0.035, CREAM); const e = zz === z ? f - 0.02 : f + 0.03; v.box(x + 2.05, 1.32, e, 0.8, 0.46, 0.03, "#fffaf0"); for (let k = 0; k < 3; k++) v.box(x + 2.1 + k * 0.12, 1.7 - k * 0.09, zz === z ? e - 0.01 : e + 0.02, 0.7 - k * 0.24, 0.05, 0.02, "#c9b98a"); v.box(x + 2.37, 1.42, zz === z ? e - 0.02 : e + 0.03, 0.16, 0.14, 0.02, "#b3202f"); }
  v.box(x + 0.7, 1.14, z + 0.1, 0.1, 0.78, D - 0.2, sh(RED, 0.8)).box(x + L - 0.1, 1.14, z + 0.1, 0.1, 0.45, D - 0.2, sh(RED, 0.85));
  // the driver's seat, his foot board, a lantern each side
  v.box(x + 0.1, 1.5, z + 0.2, 0.6, 0.12, D - 0.4, W2).box(x + 0.16, 1.62, z + 0.26, 0.5, 0.1, D - 0.52, "#7a2a33").box(x - 0.25, 1.0, z + 0.2, 0.4, 0.1, D - 0.4, DK).box(x - 0.3, 1.05, z + 0.2, 0.08, 0.4, D - 0.4, W2);
  for (const zz of [z - 0.16, z + D]) v.box(x + 0.78, 1.98, zz, 0.16, 0.05, 0.16, IRON).box(x + 0.79, 2.03, zz + 0.01, 0.14, 0.2, 0.14, "#ffcf7a", true).box(x + 0.76, 2.23, zz - 0.02, 0.2, 0.06, 0.2, IRON);
  // the hood: hoops under a cloth in red and cream, open at both ends
  const arch = [[0, 1.98, 0.62], [0.06, 2.55, 0.36], [0.2, 2.88, 0.2], [0.42, 3.05, 0.13]];
  g3Cloth(v, () => { for (let k = 0; k < 6; k++) { const c = k % 2 ? CREAM : RED, a = x + 0.95 + k * 0.54; for (const [i, y, h] of arch) v.box(a, y, z + i - 0.04, 0.54, h, 0.1, c).box(a, y, z + D - i - 0.06, 0.54, h, 0.1, c); v.box(a, 3.15, z + 0.44, 0.54, 0.08, D - 0.88, c); v.box(a, 1.86, z - 0.07, 0.54, 0.14, 0.05, k % 2 ? RED : CREAM).box(a, 1.86, z + D + 0.02, 0.54, 0.14, 0.05, k % 2 ? RED : CREAM); } });
  for (const a of [x + 0.92, x + L - 0.06]) for (const [i, y, h] of arch) v.box(a, y, z + i + 0.05, 0.08, h, 0.09, DK).box(a, y, z + D - i - 0.15, 0.08, h, 0.09, DK);
  // the load, seen from behind; the shafts, down on their prop
  for (const [a, b, y, s] of [[3.2, 0.25, 1.14, 0.95], [3.3, 1, 1.14, 0.85], [2.4, 0.5, 1.14, 1], [2.9, 0.6, 1.72, 0.8], [1.5, 0.4, 1.14, 1.05]]) v.box(x + a, y, z + b, 0.7 * s, 0.56 * s, 0.7 * s, h2(a, b) < 0.5 ? "#c9a66b" : "#bd9a60").box(x + a + 0.2 * s, y + 0.56 * s, z + b + 0.2 * s, 0.3 * s, 0.18 * s, 0.3 * s, "#a98a52").box(x + a + 0.17 * s, y + 0.56 * s, z + b + 0.17 * s, 0.36 * s, 0.05, 0.36 * s, "#b3202f");
  for (const zz of [z + 0.3, z + D - 0.4]) for (let k = 0; k < 6; k++) v.box(x - 0.4 - k * 0.36, 0.92 - k * 0.13, zz, 0.38, 0.1, 0.1, WOOD); v.box(x - 2.3, 0.26, z + 0.22, 0.1, 0.1, D - 0.44, W2);
  v.auto = auto; solid(x + 0.1, 0, z - 0.2, L, 3.1, D + 0.4); solid(x - 2.3, 0, z + 0.25, 2.4, 0.9, D - 0.5);
}
// a pony at its trough, looking west; it stands for the two that pull
function pony(v, x, z, coat = "#8a5a34", mane = "#3a2416") {
  const auto = v.auto, b = (a, y, d, w, h, t, c) => v.box(x + a, y, z + d, w, h, t, c); v.auto = false;
  for (const [a, d] of [[0.12, 0.05], [0.12, 0.45], [1.22, 0.05], [1.22, 0.45]]) { b(a, 0.12, d, 0.2, 0.72, 0.2, coat); b(a - 0.02, 0, d - 0.02, 0.24, 0.14, 0.24, "#2b2420"); b(a - 0.005, 0.14, d - 0.005, 0.21, 0.16, 0.21, "#e9dcc4"); }
  b(0.02, 0.78, 0, 1.5, 0.66, 0.7, coat); b(0.1, 0.72, 0.08, 1.3, 0.1, 0.54, sh(coat, 0.85)); b(1.44, 0.9, 0.1, 0.12, 0.46, 0.5, coat);
  b(-0.2, 1.2, 0.18, 0.42, 0.5, 0.34, coat); b(-0.36, 1.5, 0.2, 0.42, 0.42, 0.3, coat); b(-0.78, 1.46, 0.17, 0.5, 0.36, 0.36, coat); b(-0.98, 1.44, 0.2, 0.24, 0.28, 0.3, sh(coat, 1.2)); b(-0.62, 1.68, 0.29, 0.3, 0.15, 0.12, "#e9dcc4");
  for (const d of [0.16, 0.44]) { b(-0.38, 1.9, d, 0.1, 0.2, 0.1, coat); b(-0.66, 1.66, d === 0.16 ? 0.155 : 0.52, 0.09, 0.09, 0.025, "#17120f"); }
  b(-0.18, 1.5, 0.28, 0.16, 0.48, 0.14, mane); b(-0.04, 1.3, 0.28, 0.16, 0.42, 0.14, mane); b(-0.44, 1.86, 0.28, 0.22, 0.12, 0.14, mane); b(1.54, 0.55, 0.27, 0.13, 0.72, 0.16, mane);
  b(0.4, 1.43, -0.02, 0.62, 0.05, 0.74, "#8a2a33"); b(0.4, 1.0, -0.03, 0.62, 0.43, 0.03, "#8a2a33"); b(0.4, 1.0, 0.7, 0.62, 0.43, 0.03, "#8a2a33"); b(0.4, 1.0, -0.035, 0.62, 0.06, 0.03, GOLD); b(0.4, 1.0, 0.705, 0.62, 0.06, 0.03, GOLD);
  v.auto = auto; solid(x - 0.4, 0, z - 0.02, 2, 1.8, 0.76);
}
export function relay(v) {
  const [, z0, x1, z1] = RELAY;
  coach(v, 33.2, 12.9);
  // the shed along the rampart: posts, a roof of planks that comes down to the west, two stalls
  const X = x1 - 4.4, post = (x, z, h) => v.box(x, 0, z, 0.24, h, 0.24, DK);
  for (const z of [z0 + 0.6, (z0 + z1) / 2 - 0.12, z1 - 0.84]) { post(X, z, 2.7); post(x1 - 0.4, z, 3.5); v.box(X, 2.7, z, 4.3, 0.18, 0.24, DK).box(X + 0.24, 2.3, z + 0.05, 0.4, 0.14, 0.14, W2); }
  v.box(X, 2.55, z0 + 0.6, 0.24, 0.2, z1 - z0 - 1.2, DK);
  for (let s = 0; s < 6; s++) for (let k = 0; k < 11; k++) v.box(X - 0.5 + s * 0.84, 2.78 + s * 0.16, z0 + 0.3 + k * 0.75, 0.9, 0.12, 0.735, sh("#7a3a2a", 0.86 + h2(s * 3, k) * 0.3));
  v.box(X + 0.6, 0, (z0 + z1) / 2 - 0.08, 3.4, 1.3, 0.14, W2).box(X + 0.6, 1.3, (z0 + z1) / 2 - 0.12, 3.4, 0.1, 0.22, WOOD);
  natOn("straw"); for (let i = 0; i < 26; i++) v.box(X + 0.8 + h2(i, 1) * 3, 0, z0 + 0.8 + h2(i, 2) * 7, 0.7, 0.04 + h2(i, 3) * 0.03, 0.5, i % 2 ? "#d9b84a" : "#c9a63a"); natOff();
  pony(v, X + 1.5, z0 + 1.7); pony(v, X + 1.7, z1 - 2.5, "#6f6a68", "#2a2724");
  // their trough and their hay
  v.box(X - 0.1, 0, z0 + 1.1, 0.7, 0.55, 2.1, "#7d7d8c").box(X + 0.02, 0.5, z0 + 1.22, 0.46, 0.06, 1.86, "#2a6a9c"); v.box(X - 0.1, 0, z1 - 3.1, 0.7, 0.45, 2, WOOD).box(X - 0.02, 0.4, z1 - 3.02, 0.54, 0.35, 1.84, "#d9b84a");
  // the south side: what waits to be loaded, under the Tri's wall; the north side: the carriers' table
  crate(39.6, 16.8, 1.1, 0, v); crate(40.8, 17, 0.8, 0, v); crate(39.8, 16.9, 0.7, 1.1, v); sack(v, 38.6, 17.1); sack(v, 37.8, 17.3, 0.85); sack(v, 38.3, 16.4, 0.8); barrel(41.9, 17, v);
  v.box(36, 0, 17.4, 1.5, 0.12, 0.8, W2).box(36.1, 0.12, 17.46, 1.3, 0.5, 0.68, "#c9a66b").box(36.1, 0.32, 17.45, 1.3, 0.06, 0.7, "#b3202f").box(36.7, 0.12, 17.45, 0.08, 0.51, 0.7, "#b3202f");
  table(v, 40.6, 10.8, 2, 0.9); v.box(41, 0.84, 11, 0.16, 0.2, 0.16, "#8d8d98").box(42, 0.84, 11.3, 0.16, 0.2, 0.16, "#8d8d98").box(41.4, 0.84, 11.1, 0.42, 0.02, 0.3, "#f3ead2").box(41.45, 0.86, 11.15, 0.42, 0.015, 0.3, "#e9dcc4"); bench(41.6, 10.3, 0, 1.9, v);
  // its mouth: two hedges and two lamps
  hedge(v, 27.2, 9.8, 0.6, 2.2, 0.7); hedge(v, 27.2, 16, 0.6, 2.2, 0.7); lantern(28.4, 10.2, v); lantern(28.4, 17.6, v); lantern(43.4, 14, v);
}
/** Where the old cart stood: the lawn's writing table, under the oaks. A letter begins somewhere before it takes the ways. */
export function writing(v, x, z) {
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if (h2(i * 5 + 1, j * 3 + 2) < 0.86 && !((i === 0 || i === 5) && (j === 0 || j === 4))) v.box(x - 1.5 + i * 0.75, 0, z - 1.2 + j * 0.75, 0.7, 0.05, 0.7, sh("#b5a790", 0.86 + h2(i, j) * 0.24));
  table(v, x, z, 2.2, 1.05); const auto = v.auto; v.auto = false; const Y = 0.84;
  v.box(x + 0.7, Y, z + 0.3, 0.5, 0.02, 0.4, "#f7f0dc").box(x + 0.78, Y + 0.02, z + 0.38, 0.32, 0.008, 0.03, "#3a3a4a").box(x + 0.78, Y + 0.02, z + 0.46, 0.26, 0.008, 0.03, "#3a3a4a").box(x + 0.78, Y + 0.02, z + 0.54, 0.3, 0.008, 0.03, "#3a3a4a");
  v.box(x + 1.4, Y, z + 0.32, 0.16, 0.14, 0.16, "#23305e").box(x + 1.46, Y + 0.14, z + 0.38, 0.03, 0.3, 0.03, "#e9e2cf").box(x + 1.44, Y + 0.3, z + 0.36, 0.07, 0.24, 0.07, "#fffaf0");
  for (let k = 0; k < 4; k++) v.box(x + 0.16 + (k % 2) * 0.03, Y + k * 0.045, z + 0.24 - (k % 2) * 0.03, 0.4, 0.04, 0.28, k % 2 ? "#efe0bb" : "#f7f0dc"); v.box(x + 0.31, Y + 0.18, z + 0.33, 0.1, 0.02, 0.1, "#b3202f");
  v.box(x + 1.75, Y, z + 0.6, 0.2, 0.05, 0.2, "#2b2b35").box(x + 1.78, Y + 0.05, z + 0.63, 0.14, 0.2, 0.14, "#ffcf7a", true).box(x + 1.75, Y + 0.25, z + 0.6, 0.2, 0.05, 0.2, "#2b2b35");
  v.auto = auto; bench(x + 1.1, z + 1.75, Math.PI, 1.9, v); bench(x + 1.1, z - 0.7, 0, 1.9, v);
}
