import { Vox, add, h2, sh, solid, vnoise } from "../engine/three-setup.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { bloom } from "./flowers.js";
import { FIELDS, cropMat } from "./land.js";
import { RL, reliefAt } from "./relief.js";
import { sow, stack } from "./wheat.js";

/* ---------- the kitchen garden, the farm's field (south) ----------
   Beds side by side, a path between each: leeks, green cabbages, lettuces, red cabbages, carrots, and beans climbing their poles at the far end. By the gate
   part of the cabbages is already in: crates, a wheelbarrow, a watering can. Marigolds line it, as gardeners plant them against the greenfly. */
const [X0, Z0, W, D] = FIELDS[1], X1 = X0 + W, Z1 = Z0 + D, GATE = 151; // the gate is on the west side (CROPS, land.js)
const F = { X0, Z0, X1, Z1 }, FAR = X1 - 7; // the beans' poles start there
const SOFT = { kind: "cabbage", bend: 0.5, squash: 0.15 };
// a bed: [from z, to z, between rows, between plants, what]
const BEDS = [[Z0, Z0 + 3.8, 0.6, 0.36, "leek"], [Z0 + 4.4, Z0 + 9.2, 1.2, 0.95, "green"], [Z0 + 12.4, Z0 + 14.4, 0.62, 0.55, "lettuce"], [Z0 + 14.9, Z0 + 18.5, 1.2, 0.95, "red"], [Z0 + 19, Z1, 0.55, 0.3, "carrot"]];
const cut = (x, z) => x < X0 + 9 - 4 * vnoise(z / 3 + 2, 8) && z < Z0 + 9.3 && z > Z0 + 4; // cabbages already in
const bare = (x, z) => h2(x * 3, z * 5) < 0.04; // one in twenty-five did not take

export function* init() {
  RL.scope = 0;
  try {
    const v = new Vox(), far = new Vox(), mat = cropMat(SOFT, false), dark = cropMat(SOFT, true); v.soft = true;
    for (const [i, [a, b, row, step, what]] of BEDS.entries()) { yield; const G = GROWN[what]; yield* sow(F, { seed: 731 + i, full: [G(0, true), G(1, true)], light: G(0, false), mat, dark, even: true, row: [row, step], from: a - Z0 + row / 2, to: b, in: step / 2 + 0.2, end: FAR, skip: (x, z) => bare(x, z) || cut(x, z) }); }
    yield; beans(v); yield; harvest(v, far); yield; marigolds(v); stack(F, v, far); yield; add(v.build()); yield; add(far.build());
  } finally { RL.scope = null; }
}

/* --- what grows: each in full near you, in two or three boxes far off --- */
const geo = (draw) => { const v = new Vox(); draw((x, y, z, w, h, d, c, faces = 55) => v.box(x - w / 2, y, z - d / 2, w, h, d, c, false, faces)); return v.build(false).children[0].geometry; };
// a cabbage: outer leaves lying open with their pale rib, a second turn standing up, the heart closed over
const cabbage = (out, mid, heart, rib) => (k, full) => geo((b) => {
  if (!full) { b(0, 0.02, 0, 0.72, 0.16, 0.72, out); b(0, 0.16, 0, 0.44, 0.2, 0.44, mid); b(0, 0.3, 0, 0.26, 0.1, 0.26, heart); return; }
  for (let i = 0; i < 4; i++) { const s = i < 2 ? 1 : -1, X = i % 2 === 0, l = 0.3 + h2(k, i) * 0.06, p = (a, c, y, w, h, d, col) => (X ? b(a * s, y, c, w, h, d, col, 63) : b(c, y, a * s, d, h, w, col, 63));
    p(l * 0.75, 0.03 * (i % 3) - 0.02, 0.05 + i * 0.012, 0.3, 0.04, 0.34, sh(out, 0.9 + h2(i, k) * 0.16)); p(l * 1.2, 0, 0.085 + i * 0.012, 0.14, 0.05, 0.24, sh(out, 1.1)); p(l * 0.8, 0.03 * (i % 3) - 0.02, 0.092 + i * 0.012, 0.3, 0.012, 0.035, rib); p(0.17, 0, 0.1, 0.06, 0.2, 0.3, i % 2 ? mid : sh(mid, 0.93)); }
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { b(x * 0.24, 0.05, z * 0.24, 0.2, 0.05, 0.2, sh(out, 0.84), 63); b(x * 0.15, 0.12, z * 0.15, 0.12, 0.17, 0.12, sh(mid, 1.05)); }
  b(0, 0.08, 0, 0.3, 0.25, 0.3, heart); b(0, 0.32, 0, 0.2, 0.06, 0.2, sh(heart, 1.08)); b(0.03, 0.37, 0.02, 0.11, 0.025, 0.13, sh(heart, 1.16));
});
const GROWN = {
  green: cabbage("#4f8a46", "#6ba458", "#a5cc7a", "#b9d69a"), red: cabbage("#5a4a6e", "#7a3f74", "#9c4f86", "#c48ab4"),
  // a leek: the white foot, leaves in a fan that bend over at the tip
  leek: (k, full) => geo((b) => { b(0, 0, 0, 0.07, 0.13, 0.07, "#eef0dc"); b(0, 0.13, 0, 0.075, 0.1, 0.075, "#a9c486"); if (!full) { b(0, 0.22, 0, 0.3, 0.3, 0.07, "#5f8f78"); return; }
    for (let i = 0; i < 5; i++) { const s = i % 2 ? 1 : -1, r = 0.03 + i * 0.014, h = 0.3 - i * 0.03 + h2(k, i) * 0.05, c = ["#5a8a74", "#6a9a80", "#4f7f6c"][i % 3]; b(s * r, 0.2, (i - 2) * 0.008, 0.055, h, 0.03, c, 63); b(s * (r + 0.05), 0.2 + h - 0.03, (i - 2) * 0.008, 0.07, 0.035, 0.032, sh(c, 1.1), 63); b(s * (r + 0.105), 0.2 + h - 0.09, (i - 2) * 0.008, 0.05, 0.07, 0.028, sh(c, 1.16), 63); } }),
  // a lettuce: two turns of frilled leaves, light at the edge
  lettuce: (k, full) => geo((b) => { b(0, 0.01, 0, 0.36, 0.1, 0.36, "#6fa63e"); b(0, 0.1, 0, 0.22, 0.09, 0.22, "#a8cf5e"); if (!full) return; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 + k, x = Math.cos(a), z = Math.sin(a); b(x * 0.19, 0.05, z * 0.19, 0.12, 0.07, 0.12, i % 2 ? "#7fb648" : "#8cc253", 63); b(x * 0.215, 0.115, z * 0.215, 0.1, 0.022, 0.1, "#b7dc74", 63); } b(0, 0.18, 0, 0.12, 0.03, 0.12, "#cfe58e"); }),
  // a carrot: its shoulder out of the earth, a plume of cut leaves
  carrot: (k, full) => geo((b) => { b(0, 0, 0, 0.07, 0.045, 0.07, "#e8792e"); if (!full) { b(0, 0.04, 0, 0.2, 0.26, 0.16, "#5f9a3e"); return; } for (let i = 0; i < 5; i++) { const a = i * 1.257 + k, x = Math.cos(a), z = Math.sin(a), h = 0.2 + h2(i, k) * 0.12; b(x * 0.03, 0.04, z * 0.03, 0.018, h, 0.018, "#6fa848", 51); for (const t of [0.45, 0.7, 0.95]) b(x * (0.03 + t * 0.07), 0.04 + h * t, z * (0.03 + t * 0.07), 0.11 - t * 0.05, 0.022, 0.11 - t * 0.05, i % 2 ? "#5f9a3e" : "#74b04e", 63); } }),
};

/* --- the beans: four poles tied at the top, the plant winding up them, red flowers, pods --- */
function beans(v) {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 7; j++) {
    const x = FAR + 2 + i * 3.1, z = Z0 + 1.9 + j * 3; if (Math.abs(z - GATE) < 1.2) continue; const y = reliefAt(x, z), H = 2.1 + h2(i, j) * 0.25; solid(x - 0.35, y, z - 0.35, 0.7, 1.8, 0.7);
    for (const [a, c] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) for (let k = 0; k < 8; k++) {
      const t = k / 8, px = x + a * 0.5 * (1 - t * 1.05), pz = z + c * 0.5 * (1 - t * 1.05), q = h2(k + i * 9, j * 5 + a * 2 + c); v.box(px - 0.022, y + t * H, pz - 0.022, 0.044, H / 8 + 0.02, 0.044, "#9a7a48");
      if (t > 0.86 - q * 0.1) continue; const g = ["#3f7f3a", "#4f9244", "#356f34"][k % 3], w = 0.17 + q * 0.1; v.box(px - w / 2 + 0.05 * a, y + t * H + 0.05, pz - w / 2, w, 0.05, w, g).box(px - w * 0.35, y + t * H + 0.15, pz - w * 0.5 + 0.06 * c, w * 0.8, 0.045, w * 0.8, sh(g, 1.14));
      if (q > 0.68) v.box(px + a * 0.08 - 0.035, y + t * H + 0.1, pz + c * 0.08 - 0.035, 0.07, 0.07, 0.07, "#d8402f").box(px + a * 0.08 - 0.02, y + t * H + 0.17, pz + c * 0.08 - 0.02, 0.04, 0.025, 0.04, "#f2836a"); else if (q < 0.26) v.box(px + a * 0.07, y + t * H - 0.12, pz + c * 0.07, 0.025, 0.19, 0.025, "#8fb84e");
    }
    v.box(x - 0.07, y + H - 0.1, z - 0.07, 0.14, 0.06, 0.14, "#c9b27a");
  }
}

/* --- by the gate: stumps left in the rows, crates of cabbages, a wheelbarrow with the last of them, a watering can, a spade stood in the earth --- */
function head(v, x, y, z, red = false, s = 1) { const [a, b, c] = red ? ["#5a4a6e", "#7a3f74", "#9c4f86"] : ["#5f9a50", "#7fb566", "#a5cc7a"]; v.box(x - 0.17 * s, y, z - 0.17 * s, 0.34 * s, 0.17 * s, 0.34 * s, a).box(x - 0.13 * s, y + 0.06 * s, z - 0.19 * s, 0.26 * s, 0.2 * s, 0.38 * s, b).box(x - 0.11 * s, y + 0.2 * s, z - 0.11 * s, 0.22 * s, 0.1 * s, 0.22 * s, c); }
function harvest(v, far) {
  for (let z = Z0 + 5; z < Z0 + 9.2; z += 1.2) for (let x = X0 + 0.7; x < X0 + 9; x += 0.95) if (cut(x, z)) { const y = reliefAt(x, z); far.box(x - 0.05, y, z - 0.05, 0.1, 0.09, 0.1, "#b9cf96").box(x - 0.22, y + 0.02, z - 0.06, 0.2, 0.025, 0.14, "#4f8a46").box(x + 0.05, y + 0.02, z - 0.02, 0.16, 0.025, 0.12, "#5f9a50"); }
  const crate = (x, z, red) => { const y = reliefAt(x, z), w = 0.95, d = 0.7; solid(x, y, z, w, 0.5, d); v.box(x, y + 0.03, z, w, 0.04, d, "#8a6a3a"); for (const yy of [0.05, 0.2, 0.35]) v.box(x, y + yy, z, w, 0.11, 0.04, "#b08a52").box(x, y + yy, z + d - 0.04, w, 0.11, 0.04, "#a27d47").box(x, y + yy, z + 0.04, 0.04, 0.11, d - 0.08, "#a27d47").box(x + w - 0.04, y + yy, z + 0.04, 0.04, 0.11, d - 0.08, "#b08a52"); for (const a of [0.02, w - 0.08]) for (const c of [0.02, d - 0.08]) v.box(x + a, y, z + c, 0.06, 0.5, 0.06, "#6b4527");
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) head(v, x + 0.26 + i * 0.42, y + 0.2 + h2(i, j) * 0.06, z + 0.2 + j * 0.3, red, 0.9); head(v, x + 0.48, y + 0.42, z + 0.36, red, 0.9); };
  crate(X0 + 1, Z0 + 5.4, false); crate(X0 + 1.1, Z0 + 6.4, false); crate(X0 + 1, Z0 + 13.2, true);
  // the wheelbarrow, its wheel to the east
  { const x = X0 + 4.4, z = Z0 + 7.4, y = reliefAt(x, z), wd = "#7a5230"; solid(x - 0.6, y, z - 0.4, 1.3, 0.8, 0.8); v.box(x - 0.5, y + 0.34, z - 0.3, 0.95, 0.05, 0.6, wd).box(x - 0.52, y + 0.38, z - 0.36, 1.05, 0.24, 0.05, "#84592f").box(x - 0.52, y + 0.38, z + 0.31, 1.05, 0.24, 0.05, "#84592f").box(x + 0.45, y + 0.38, z - 0.32, 0.05, 0.3, 0.64, wd);
    for (const s of [-1, 1]) v.box(x - 1.15, y + 0.34, z + s * 0.27 - 0.03, 2, 0.06, 0.06, "#5a3a1e").box(x - 0.42, y, z + s * 0.27 - 0.03, 0.06, 0.34, 0.06, "#5a3a1e"); for (let k = 0; k < 10; k++) { const t = (k * Math.PI) / 5; v.box(x + 0.8 + Math.cos(t) * 0.17 - 0.055, y + 0.22 + Math.sin(t) * 0.17 - 0.05, z - 0.04, 0.11, 0.1, 0.08, k % 2 ? "#3a3a44" : "#4a4a55"); } v.box(x + 0.76, y + 0.18, z - 0.26, 0.08, 0.08, 0.52, "#6b4527");
    for (const [a, c, h] of [[-0.28, -0.12, 0.38], [0.1, -0.1, 0.38], [-0.1, 0.14, 0.4], [0.26, 0.14, 0.38], [0, 0, 0.58]]) head(v, x + a, y + h, z + c, false, 0.95); }
  { const x = X0 + 1.6, z = Z0 + 9.9, y = reliefAt(x, z), t = "#7f9a9a", l = "#9db6b4"; v.box(x - 0.15, y, z - 0.15, 0.3, 0.34, 0.3, t).box(x - 0.17, y + 0.3, z - 0.17, 0.34, 0.04, 0.34, l).box(x - 0.17, y, z - 0.17, 0.34, 0.03, 0.34, l); for (let k = 0; k < 5; k++) v.box(x + 0.14 + k * 0.06, y + 0.1 + k * 0.07, z - 0.025, 0.07, 0.08, 0.05, t); v.box(x + 0.42, y + 0.42, z - 0.07, 0.05, 0.12, 0.14, l).box(x - 0.3, y + 0.08, z - 0.02, 0.04, 0.34, 0.04, l).box(x - 0.3, y + 0.42, z - 0.02, 0.34, 0.04, 0.04, l); }
  { const x = X0 + 6.6, z = Z0 + 5.4, y = reliefAt(x, z); v.box(x - 0.025, y + 0.16, z - 0.025, 0.05, 1, 0.05, "#9a7a44").box(x - 0.1, y + 1.14, z - 0.03, 0.2, 0.05, 0.06, "#6b4527").box(x - 0.11, y, z - 0.015, 0.22, 0.24, 0.03, "#8d939e"); natOn("earth"); far.box(x - 0.35, y, z - 0.1, 0.5, 0.09, 0.35, "#5a3d25").box(x - 0.24, y + 0.09, z - 0.04, 0.3, 0.06, 0.22, "#6e4c2e"); natOff(); }
}

/* --- marigolds along the fence, in clumps, never across the gate --- */
function marigolds(v) {
  for (let x = X0 + 0.4; x < X1 - 0.3; x += 0.42) for (const z of [Z0 - 0.5, Z1 + 0.5]) { if (vnoise(x / 3, z) < 0.42) continue; const px = x + h2(x, z) * 0.2, pz = z + (h2(z, x) - 0.5) * 0.3; bloom(v, px, pz, h2(x * 2, z) < 0.6 ? "orange" : "gold", reliefAt(px, pz), 0.75); }
  for (let z = Z0 + 0.4; z < Z1 - 0.3; z += 0.42) for (const x of [X0 - 0.5, X1 - 0.5]) { if (vnoise(z / 3, x) < 0.42 || (x < X0 && Math.abs(z - GATE) < 2.2)) continue; bloom(v, x + (h2(z, x) - 0.5) * 0.3, z, h2(z * 2, x) < 0.6 ? "orange" : "gold", reliefAt(x, z), 0.75); }
}
