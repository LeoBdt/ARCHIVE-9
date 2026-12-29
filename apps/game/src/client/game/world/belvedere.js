import { fr, pick, rng } from "../engine/boot.js";
import { Vox, add, sh, solid, vnoise } from "../engine/three-setup.js";
import { SEATS } from "../actors/seats-list.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_M, natOff, natOn, set_NS_M } from "../engine/surfaces-nature.js";
import { TREE_FAM, treeLeafy } from "./trees.js";
import { RL } from "./relief.js";
import { AUTUMN } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { posteCrate } from "./stations.js";
import { brazierAt } from "./flames.js";
import { fireAt, fires } from "./castle.js";
import { tipBox } from "./surroundings.js";
import { zoneById } from "./places.js";



export function init() {
/* ---------- the belvedere's ledge, dressed (Léo, 28/12: « un peu triste ») ----------
   A watchman's corner: his lean-to against the rock with a bench, a map and a brazier, the spyglass on a stone foot, a table that shows the
   kingdom below, a compass laid in the paving, a maple in the corner, ivy, moss and flowers. The steps come up at (12, -186.5): the way to the
   spyglass, and the middle where the bird lands (2, -195), stay clear. Built last, with its own dice: nothing laid before it moves. */
{
  const v = new Vox(), tree = new Vox(), r = rng(1228), Y = 12.03, W1 = "#6b4527", W2 = "#4a2f18", ST = "#8d8d98", ST2 = "#6b6b75", BR = "#d9b84a", BR2 = "#b8862e", FL = ["#b3202f", "#f5d76e", "#e9e9ee", "#c4a0ff"];
  v.soft = tree.soft = true; tree.surf = false;
  const scope0 = RL.scope; RL.scope = 0; // all of it stands on the ledge: nothing follows the meadow's relief below (24-relief.js)
  const leaves = (fn) => { const was = NS_M; set_NS_M(TREE_FAM.leaf3); try { fn(); } finally { set_NS_M(was); } }, grass = (fn) => { natOn("wild"); try { fn(); } finally { natOff(); } };
  const flower = (x, y, z) => v.box(x, y, z, 0.0625, 0.25, 0.0625, "#2f6b34").box(x - 0.0625, y + 0.25, z - 0.0625, 0.1875, 0.125, 0.1875, pick(FL, r));
  const clump = (x, z, s, c, y = Y) => leaves(() => { v.box(x - 0.6 * s, y, z - 0.5 * s, 1.2 * s, 0.7 * s, s, c).box(x - 0.35 * s, y + 0.7 * s, z - 0.3 * s, 0.75 * s, 0.3 * s, 0.65 * s, sh(c, 1.18)).box(x + 0.6 * s, y, z - 0.3 * s, 0.35 * s, 0.4 * s, 0.6 * s, sh(c, 0.9)).box(x - 0.25 * s, y, z + 0.5 * s, 0.6 * s, 0.35 * s, 0.3 * s, sh(c, 1.08)); });

  // the spyglass: a stone foot, a brass fork, a tube in three draws that looks south; its small end is where you stand
  v.box(-0.5, 12, -190.5, 1, 0.25, 1, ST2).box(-0.3, 12.25, -190.3, 0.6, 0.75, 0.6, ST).box(-0.4, 13, -190.4, 0.8, 0.125, 0.8, ST2);
  v.box(-0.3125, 13.125, -190.1, 0.0625, 0.5, 0.2, BR2).box(0.25, 13.125, -190.1, 0.0625, 0.5, 0.2, BR2).box(-0.375, 13.36, -190.05, 0.75, 0.09, 0.09, "#2b2b35");
  v.box(-0.25, 13.17, -190.0, 0.5, 0.5, 0.9, W1).box(-0.1875, 13.2325, -190.65, 0.375, 0.375, 0.65, BR).box(-0.125, 13.295, -191.1, 0.25, 0.25, 0.45, BR2);
  v.box(-0.3, 13.12, -190.06, 0.6, 0.6, 0.12, BR).box(-0.3125, 13.1075, -189.2, 0.625, 0.625, 0.2, BR).box(-0.2, 13.22, -189.02, 0.4, 0.4, 0.04, "#9fd0f0", true).box(-0.16, 13.26, -191.18, 0.32, 0.32, 0.08, "#2b2b35");

  // the bench: planks, a back, two legs (its seat stays where it was: 45-around.js)
  for (let k = 0; k < 3; k++) v.box(5, 12.4, -192 + k * 0.3, 3, 0.1, 0.27, k % 2 ? "#7a5230" : W1);
  for (const x of [5.2, 7.6]) v.box(x, 12, -191.9, 0.2, 0.4, 0.7, W2).box(x, 12, -192.1, 0.2, 1.15, 0.1, W2);
  v.box(5, 12.68, -192, 3, 0.16, 0.08, W1).box(5, 12.93, -192, 3, 0.16, 0.08, "#7a5230");

  // the table: the kingdom in small, north behind you as on the ground
  const tx = -6.5, tz = -190.6;
  v.box(tx - 0.5, 12, tz - 0.35, 1, 0.85, 0.7, ST).box(tx - 0.65, 12, tz - 0.5, 1.3, 0.15, 1, ST2).box(tx - 1.1, 12.85, tz - 0.8, 2.2, 0.12, 1.6, ST2).box(tx - 1, 12.97, tz - 0.7, 2, 0.05, 1.4, "#4a7f3e");
  { const P = (a, b, w, d, h, c) => v.box(tx + a, 13.02, tz + b, w, h, d, c);
    P(-0.95, -0.66, 1.9, 0.14, 0.18, "#6b6b75"); P(-0.7, -0.66, 0.35, 0.12, 0.27, "#e9e9ee"); P(0.3, -0.66, 0.4, 0.12, 0.31, "#e9e9ee"); P(-0.98, -0.5, 0.12, 1, 0.12, "#6b6b75"); P(0.86, -0.5, 0.12, 1, 0.12, "#6b6b75");
    P(-0.7, -0.2, 0.36, 0.26, 0.012, "#4f96c8"); P(-0.25, -0.24, 0.5, 0.44, 0.012, "#4f96c8"); P(-0.19, -0.18, 0.38, 0.32, 0.06, ST); P(-0.07, -0.1, 0.14, 0.12, 0.2, "#2f4a7a"); for (const [a, b] of [[-0.19, -0.18], [0.13, -0.18], [-0.19, 0.08], [0.13, 0.08]]) P(a, b, 0.06, 0.06, 0.13, "#b3202f");
    P(-0.03, 0.2, 0.06, 0.48, 0.01, "#c9b27a"); for (const [a, b] of [[-0.3, 0.3], [-0.17, 0.32], [0.09, 0.3], [0.24, 0.33], [-0.26, 0.45], [0.12, 0.46]]) P(a, b, 0.09, 0.07, 0.07, "#a8482f");
    for (const [a, b, c] of [[0.4, -0.38, "#16483a"], [0.52, -0.3, "#16483a"], [0.62, -0.42, "#16483a"], [0.5, 0.05, "#d9772b"], [0.64, 0.14, "#c8622a"], [-0.6, -0.36, "#e58fb1"], [-0.76, 0.1, "#e58fb1"], [-0.55, 0.45, "#b7c23a"], [0.6, 0.48, "#b7c23a"]]) P(a, b, 0.1, 0.1, 0.1, c); }
  solid(tx - 1.1, 12, tz - 0.8, 2.2, 1.1, 1.6);
  tipBox(tx - 1.1, 12.8, tz - 0.8, 2.2, 0.6, 1.6, () => fiche("La table d'orientation", ...["castle", "town", "pine-woods", "rust-woods", "cherry-woods"].map((id) => { const z = zoneById[id]; return [z.name.replace(/^L[ea]s? /, (m) => m), `à ${fr(Math.round(Math.hypot(z.at[0] - tx, z.at[1] - tz) / 10) * 10)} m`]; })));

  // the compass in the paving, its long arm to the north
  { const cx = 2, cz = -195.6, T1 = (x, z, w, d, c, h = 0.03) => v.box(cx + x, Y, cz + z, w, h, d, c);
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, R1 = 2.75; T1(Math.round((Math.cos(a) * R1 - 0.125) * 8) / 8, Math.round((Math.sin(a) * R1 - 0.125) * 8) / 8, 0.25, 0.25, "#4a4a55", 0.024 + (i % 2) * 0.004); }
    for (let k = 0; k < 9; k++) { const w = 0.1 + (8 - k) * 0.075, a = 0.3 + k * 0.25, c = k % 2 ? "#e9e9ee" : "#d8dce6"; T1(-w, -a - 0.25, w * 2, 0.25, "#b3202f"); T1(-w, a, w * 2, 0.25, c); T1(a, -w, 0.25, w * 2, c); T1(-a - 0.25, -w, 0.25, w * 2, c); }
    T1(-0.3, -0.3, 0.6, 0.6, BR, 0.036); }

  // the watchman's lean-to, against the rock: four posts, a tiled roof that falls to the south, a bench, his map, a lantern, a barrel, crates
  { const x0 = -7, x1 = -0.6, zb = -203.9, zf = -200.6, w = x1 - x0;
    for (const x of [x0, x1 - 0.25]) { v.box(x, 12, zf, 0.25, 2.75, 0.25, W2).box(x, 12, zb + 0.05, 0.25, 3.5, 0.25, W2).box(x + 0.03, 14.4, zf - 2.9, 0.19, 0.19, 2.9, W1); solid(x, 12, zf, 0.25, 2.6, 0.25); }
    v.box(x0 - 0.2, 14.75, zf, w + 0.4, 0.22, 0.25, W1);
    for (const [x, s] of [[x0 + 0.25, 1], [x1 - 0.25, -1]]) for (let k = 0; k < 3; k++) v.box(s > 0 ? x + k * 0.2 : x - (k + 1) * 0.2, 14.15 + k * 0.2, zf + 0.04, 0.2, 0.2, 0.17, W1);
    surfAs(v, "roof", () => { for (let k = 0; k < 6; k++) v.box(x0 - 0.4, 14.95 + k * 0.17, zf + 0.35 - (k + 1) * 0.66, w + 0.8, 0.2, 0.72, k % 2 ? "#8f2a2a" : "#a83232"); });
    for (let k = 0; k < 3; k++) v.box(x0 + 0.5, 12.42, zb + 0.25 + k * 0.24, 3, 0.1, 0.21, k % 2 ? "#7a5230" : W1); for (const x of [x0 + 0.7, x0 + 3.1]) v.box(x, 12, zb + 0.3, 0.2, 0.42, 0.6, W2);
    solid(x0 + 0.5, 12, zb + 0.2, 3, 0.52, 0.8); SEATS.push({ x: x0 + 2, y: 12.52, z: zb + 0.62, yaw: 0, w: 3 });
    v.box(x0 + 0.5, 12.52, zb + 0.22, 0.9, 0.22, 0.6, "#b3202f"); // a folded blanket
    // his map, pinned over the bench: water, woods, roads, the keep in red
    { const mx = x0 + 1, my = 13.35, mz = zb + 0.1; v.box(mx - 0.08, my - 0.08, mz, 2.16, 1.16, 0.06, W2).box(mx, my, mz + 0.06, 2, 1, 0.03, "#e6dcc0"); const M = (a, b, ww, hh, c) => v.box(mx + a, my + b, mz + 0.09, ww, hh, 0.02, c); M(0.1, 0.8, 1.8, 0.12, "#8a8a92"); M(0.25, 0.4, 0.4, 0.25, "#6fa8cf"); M(0.98, 0.06, 0.05, 0.4, "#b08a52"); M(0.3, 0.2, 1.4, 0.05, "#b08a52"); M(0.86, 0.46, 0.28, 0.22, "#b3202f"); M(1.35, 0.5, 0.35, 0.22, "#5f8f4a"); M(1.5, 0.27, 0.25, 0.15, "#d9772b"); M(0.1, 0.08, 0.3, 0.1, "#8fae4a"); }
    v.box(x0 + 3.2, 14.2, zf - 1.6, 0.0625, 0.75, 0.0625, "#2b2b35").box(x0 + 3.03, 13.75, zf - 1.77, 0.4, 0.45, 0.4, "#ffc46b", "lamp").box(x0 + 2.98, 14.2, zf - 1.82, 0.5, 0.08, 0.5, "#2b2b35").box(x0 + 2.98, 13.69, zf - 1.82, 0.5, 0.06, 0.5, "#2b2b35");
    v.box(x0, 14.95, zf - 1.62, w, 0.12, 0.12, W2);
    // a small table with his mug and his book, a crate and a barrel
    v.box(x1 - 2.1, 12.8, zb + 0.4, 1.3, 0.1, 0.8, W1); for (const a of [0.08, 1.1]) for (const b of [0.06, 0.62]) v.box(x1 - 2.1 + a, 12, zb + 0.4 + b, 0.12, 0.8, 0.12, W2); solid(x1 - 2.1, 12, zb + 0.4, 1.3, 0.9, 0.8);
    v.box(x1 - 1.9, 12.9, zb + 0.6, 0.45, 0.06, 0.34, "#e9e4d6").box(x1 - 1.69, 12.96, zb + 0.6, 0.03, 0.012, 0.34, "#b3202f").box(x1 - 1.15, 12.9, zb + 0.65, 0.17, 0.2, 0.17, "#e9e9ee").box(x1 - 1.12, 13.1, zb + 0.68, 0.11, 0.01, 0.11, "#4a2f18");
  }
  posteCrate(v, 0.1, -203.7, 0.9, 12); posteCrate(v, 1.15, -203.6, 0.7, 12); posteCrate(v, 0.25, -203.6, 0.6, 12.9); solid(0.1, 12, -203.7, 1.75, 1.2, 0.95);
  // logs for the fire, then the brazier
  for (const [a, b] of [[0, 0], [0.32, 0], [0.64, 0], [0.16, 0.3], [0.48, 0.3]]) v.box(2.4 + a, 12.03 + b, -203.75, 0.29, 0.28, 1.3, W2).box(2.44 + a, 12.07 + b, -202.45, 0.21, 0.2, 0.02, "#c89a62"); solid(2.4, 12, -203.75, 0.95, 0.65, 1.3);
  fires.push(fireAt(1.4, brazierAt(v, 1.4, 12.03, -200.6, 0.6), -200.6, 0.7)); solid(0.9, 12, -201.1, 1, 1.3, 1);

  // the maple in the north-east corner, in its ring of stones
  { const x = 11.6, z = -200.6; for (const [a, b, w, d] of [[-1.5, -1.5, 3, 0.35], [-1.5, 1.15, 3, 0.35], [-1.5, -1.15, 0.35, 2.3], [1.15, -1.15, 0.35, 2.3]]) v.box(x + a, 12, z + b, w, 0.45, d, ST).box(x + a - 0.04, 12.45, z + b - 0.04, w + 0.08, 0.08, d + 0.08, ST2);
    natOn("earth"); tree.box(x - 1.15, 12, z - 1.15, 2.3, 0.35, 2.3, "#4a3a26"); natOff(); solid(x - 1.5, 12, z - 1.5, 3, 0.53, 3);
    treeLeafy(x, z, rng(41), tree, AUTUMN[0], 0, 12.35);
    for (let i = 0; i < 9; i++) flower(x - 1 + r() * 2, 12.35, z + (i % 2 ? 0.55 : -0.95) + r() * 0.35);
    // its leaves on the paving
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, q = 1.8 + r() * 3.2, lx = x + Math.cos(a) * q, lz = z + Math.sin(a) * q; if (lx < 15.6 && lz > -203.6) v.box(lx, Y, lz, 0.15, 0.02 + (i % 4) * 0.004, 0.15, pick(["#c8622a", "#d9772b", "#a84a22", "#e0913a"], r)); } }

  // moss and grass along the rock, bushes and flowers in it
  grass(() => {
    for (let x = -12; x < 15.5; x += 1) if (x < -7.6 || x > 3) { const d = 0.5 + r() * 1.3; v.box(x, 12, -204, 1, 0.07 + r() * 0.05, d, "#4a7f3e"); }
    for (let z = -203; z < -190; z += 1) { v.box(-12, 12, z, 0.4 + r() * 1.2, 0.07 + r() * 0.05, 1, "#4a7f3e"); if (z < -192) { const w = 0.3 + r() * 0.8; v.box(16 - w, 12, z, w, 0.07 + r() * 0.05, 1, "#4a7f3e"); } }
  });
  for (const [x, z, s, c] of [[-11, -202.6, 1.1, "#2f6b34"], [-8.7, -203.2, 0.8, "#3a7a3a"], [-11.3, -197.3, 0.8, "#3a7a3a"], [-11.2, -192.6, 0.7, "#2f6b34"], [4.8, -203.2, 0.9, "#3a7a3a"], [7.2, -203.3, 1.1, "#2f6b34"], [15.1, -195.2, 0.8, "#3a7a3a"], [14.9, -203.2, 0.8, "#2f6b34"]]) clump(x, z, s, c);
  for (let i = 0; i < 34; i++) { const west = i % 3 === 0; if (west) flower(-11.8 + r() * 1.1, 12.08, -202 + r() * 11); else flower(3.6 + r() * 6, 12.08, -203.9 + r() * 1.2); }

  // ivy down the rock: strands of unequal length from the top of the back wall and of the west one
  leaves(() => {
    for (let x = -11.5; x < 15; x += 0.5) { const k = vnoise(x / 3 + 7, 3); if (k < 0.45) continue; const len = 1 + (k - 0.45) * 9 + r() * 1.6, top = 19.8 - r() * 0.4, low = x > -7.6 && x < 0 ? 16.4 : 12.4; const y = Math.max(low, top - len); v.box(x, y, -204, 0.5, top - y, 0.1 + r() * 0.12, ["#2f6b34", "#3a7a3a", "#285c30"][Math.floor(r() * 3)]); if (r() < 0.5) v.box(x + 0.1, y - 0.3, -204, 0.25, 0.3, 0.1, "#4a8a44"); }
    for (let z = -203.5; z < -189; z += 0.5) { const k = vnoise(9, z / 3 + 2); if (k < 0.5) continue; const len = 0.6 + (k - 0.5) * 6 + r(), top = 15.9 - r() * 0.3, y = Math.max(12.3, top - len); v.box(-12, y, z, 0.1 + r() * 0.12, top - y, 0.5, ["#2f6b34", "#3a7a3a", "#285c30"][Math.floor(r() * 3)]); }
  });

  // flower boxes on the rail: seen from the meadow below as well
  for (const x of [-10.4, -4.4, 1.6, 4.6, 7.6]) { v.box(x, 12.62, -188.2, 1.8, 0.3, 0.32, W1).box(x + 0.06, 12.9, -188.14, 1.68, 0.03, 0.2, "#4a3a26"); leaves(() => v.box(x + 0.1, 12.92, -188.16, 1.6, 0.12, 0.24, "#3a7a3a").box(x + 0.2, 12.5, -187.88, 0.4, 0.45, 0.08, "#3a7a3a").box(x + 1.1, 12.38, -187.88, 0.45, 0.57, 0.08, "#2f6b34")); for (let i = 0; i < 7; i++) flower(x + 0.15 + i * 0.23, 12.95, -188.06 + r() * 0.06); }
  add(v.build()); add(tree.build()); RL.scope = scope0;
}
}
