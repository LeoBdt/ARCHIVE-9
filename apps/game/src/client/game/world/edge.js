import { V } from "../engine/boot.js";
import { S, Vox, add, h2, sh, solid, stone, vnoise } from "../engine/three-setup.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { SURF } from "../engine/surfaces.js";
import { player } from "../actors/people.js";
import { fiche } from "../ui/info-sheet.js";
import { torchAt } from "./flames.js";
import { MH, mIdx } from "./land.js";
import { src } from "./lights.js";
import { MORE } from "./more-hook.js";
import { RL } from "./relief.js";
import { critters, tipBox } from "./surroundings.js";
import { treeLarch } from "./trees.js";

/* ---------- the edge of the world (a trial: trial/trials/cloture.ts) ----------
   The pass was the one way out: past the arrival it opened on a bare green plain, 316 m from the keep. The road now comes out of the mountain, by a
   tunnel whose grille is down. And past the mountains, where the plain showed from high up, there are lands: forests, then other ranges.
   THE FACE stands at z 288: the arrival's first picture is taken from z 285.5 (ARR_PLAN, camera/arrival.js). */
const FACE = 288, HALF = 4, TOP = 7, ROCK = ["#5d6470", "#535a66", "#666d78", "#6b5d52", "#5a616c", "#4d545f"];
const lump = (x, z) => 2 * Math.round(h2(Math.floor(x / 4) * 0.37 + 2.3, Math.floor(z / 4) * 0.61 + 4.1) * 3 - 1.5);
// how high the rock stands over the tunnel, row by row, and higher on its sides
const wall = (x, z) => [18, 26, 34][Math.max(0, Math.min(2, Math.floor((z - FACE) / 4)))] + (Math.abs(x) > 12 ? 4 : 0) + lump(x, z);
MORE.carve = () => {
  for (let z = FACE; z < 320; z += 4) for (let x = -44; x < 44; x += 4) {
    if (Math.abs(x + 2) < HALF && z < 296) continue; const k = mIdx(x + 2, z + 2); if (k >= 0) MH[k] = Math.max(MH[k], wall(x + 2, z));
  }
  // the last bend before it: the two sides close in, so that the face is not a dam across a street
  for (const s of [-1, 1]) for (const [x, z, h] of [[14, 286, 12], [18, 286, 20], [22, 286, 26], [18, 282, 14], [22, 282, 22], [10, 286, 4]]) { const k = mIdx(s * x, z); if (k >= 0) MH[k] = Math.max(MH[k], h + lump(s * x, z)); }
};

export function init() {
  RL.scope = 0; try { add(tunnel()); for (const g of beyond()) add(g); } finally { RL.scope = null; }
  solid(-HALF, 0, FACE + 0.3, 2 * HALF, TOP, 1.5);
  tipBox(-HALF, 0, FACE - 0.1, 2 * HALF, TOP, 0.8, () => fiche("La grille du col", "Fermée. Le Royaume est de l'autre côté, au nord."));
  // someone who left the game out there comes back on the road
  critters.push({ tick: () => { const p = player.position; if (p.z > FACE - 0.4 && Math.abs(p.x) < 46 && !S.intro && !S.tp) p.set(Math.max(-3, Math.min(3, p.x)), 0, FACE - 3); } });
}

/* --- the tunnel: its arch, the grille, and what one sees through it --- */
function tunnel() {
  const v = new Vox(), st = "#7d7d8c", lt = "#9a9aa6", dk = "#5f5f6b", iron = "#2b2b35", Z = FACE - 1.4;
  // the rock over the way
  natOn("rock"); for (let z = FACE; z < 296; z += 4) for (let y = TOP + 1; y < wall(0, z) + 2; y += 4) v.box(-HALF, y, z, 2 * HALF, Math.min(4, wall(0, z) - y + 0.5), 4, sh(ROCK[(y >> 2) % 6], 0.96 + h2(y, z) * 0.12)); natOff();
  // two buttresses, stepped, and the vault's stones between them
  for (const s of [-1, 1]) {
    const x = (a, w) => (s > 0 ? a : -a - w);
    stone(v, x(HALF, 2.6), 0, Z, 2.6, 8, 1.8, st); stone(v, x(HALF + 0.3, 2), 8, Z + 0.3, 2, 2.4, 1.5, st); v.box(x(HALF - 0.1, 2.9), 0, Z - 0.3, 2.9, 0.9, 2.2, dk).box(x(HALF - 0.1, 2.9), 7.7, Z - 0.2, 2.9, 0.4, 2, lt).box(x(HALF + 0.1, 2.4), 10.4, Z + 0.1, 2.4, 0.35, 1.8, lt);
    solid(x(HALF, 2.6), 0, Z - 0.3, 2.6, 8, 2.2);
    for (const [a, y, w] of [[3.1, 4.9, 0.9], [2.3, 5.8, 1.7], [1.3, 6.5, 2.7]]) stone(v, x(a, w), y, Z + 0.2, w, 1, 1.4, a > 3 ? st : lt);
    torchAt(v, x(HALF + 1.05, 0.5) + 0.25, 4.4, Z, "-z"); src(V(s * (HALF + 1.3), 5, Z - 0.9), "#ff9b3d", 34, 18, null, "always").fl = 1;
  }
  stone(v, -HALF, 7.3, Z + 0.1, 2 * HALF, 2.2, 1.5, st); v.box(-HALF, 9.5, Z - 0.1, 2 * HALF, 0.35, 1.8, lt).box(-0.55, 6.7, Z - 0.15, 1.1, 1.5, 0.5, lt);
  for (let x = -5.8; x < 5.5; x += 2.1) v.box(x, Math.abs(x) > 3.6 ? 10.75 : 9.85, Z + 0.1, 1.1, 0.9, 1.4, st);
  // the grille: flat bars, a cross bar every metre and a half, points in the ground
  for (let x = -3.75; x < 3.9; x += 0.75) v.box(x - 0.08, 0.05, FACE + 0.5, 0.16, TOP, 0.16, iron); for (let y = 0.9; y < 7; y += 1.45) v.box(-HALF, y, FACE + 0.44, 2 * HALF, 0.16, 0.28, "#3a3a44");
  for (let x = -3.75; x < 3.9; x += 0.75) for (let y = 0.94; y < 7; y += 1.45) v.box(x - 0.1, y - 0.02, FACE + 0.38, 0.2, 0.2, 0.08, "#6b6b78");
  // behind: the road goes on for eight metres, a lantern, and the doors of the other side, shut
  SURF.auto = "cobble"; for (let z = FACE - 2; z < 296; z++) v.top(-3, 0.05, z, 6, 1, "#717179"); SURF.auto = true;
  v.box(-HALF, 0, FACE, 0.3, TOP, 8, dk).box(HALF - 0.3, 0, FACE, 0.3, TOP, 8, dk).box(-HALF, TOP, FACE, 2 * HALF, 1, 8, dk);
  for (const z of [291, 294]) v.box(-HALF, TOP - 0.7, z, 2 * HALF, 0.7, 0.6, "#4a2f18").box(-HALF + 0.3, 0, z, 0.5, TOP - 0.7, 0.6, "#4a2f18").box(HALF - 0.8, 0, z, 0.5, TOP - 0.7, 0.6, "#4a2f18");
  for (let i = 0; i < 10; i++) v.box(-3.7 + i * 0.74, 0, 295.4, 0.72, 6.3, 0.4, i % 2 ? "#4a2f18" : "#54361c"); for (const y of [1.2, 3.2, 5.2]) v.box(-3.7, y, 295.3, 7.4, 0.3, 0.15, iron); v.box(-0.12, 0, 295.28, 0.24, 6.3, 0.2, iron);
  v.box(-0.04, 5.2, 292.3, 0.08, 1.2, 0.08, iron).box(-0.3, 4.5, 292.05, 0.6, 0.7, 0.6, "#ffcf7a", true).box(-0.36, 5.2, 291.99, 0.72, 0.12, 0.72, iron).box(-0.36, 4.4, 291.99, 0.72, 0.12, 0.72, iron); src(V(0, 4.3, 291.6), "#ffa850", 26, 12, null, "always").fl = 0.6;
  // what grows on it and what fell from it
  natOn("stone"); for (const [x, z, s] of [[-7.6, 285.2, 1.6], [-6.6, 284.2, 0.8], [6.9, 285.4, 1.3], [7.9, 283.9, 1.9], [6.3, 284.1, 0.6]]) { v.box(x, 0, z, s, s * 0.7, s * 0.9, sh(ROCK[Math.round(s * 7) % 6], 1)); solid(x, 0, z, s, s * 0.7, s * 0.9); } natOff();
  natOn("bush"); for (let i = 0; i < 26; i++) { const x = -6.6 + h2(i, 3) * 13.2, l = 0.5 + h2(i, 8) * 2.2, y = Math.abs(x) > HALF ? 10.4 : 9.5; v.box(x, y - l, Z - 0.12, 0.5, l, 0.14, i % 3 ? "#3a6b34" : "#2f5a30"); } natOff();
  for (const [x, z, s] of [[-7, 290.5, 0.9], [9.5, 290.2, 1.1], [-13, 289.8, 0.8], [2.5, 294, 1], [14.5, 293.6, 0.9], [-3.4, 293.4, 0.8]]) treeLarch(x, z, v, Math.abs(x) < HALF ? wall(0, z) + 0.4 : wall(x, z), s);
  return v.build();
}

/* --- the lands beyond: blocks of 16 m, drawn from the place alone. Low forests at the foot of the range, then a second range that closes the horizon.
   Eight slices, so that only those in front of the camera are drawn --- */
const CELL = 16, FAR = 720, GREENS = ["#35592f", "#3a6236", "#42703a", "#4a6a3a"], HIGH = ["#6a7078", "#5f6670", "#737a84"];
function land(x, z) {
  const r = Math.hypot(x, z); if (r > FAR || (r < 300 + CELL / 2 || (Math.abs(x) < 224 && Math.abs(z) < 224))) return null;
  const up = Math.max(0, Math.min(1, (r - 400) / 190)), ridge = 1 - Math.abs(vnoise(x / 120 + 11, z / 120 + 4) * 2 - 1), near = 2 + 22 * vnoise(x / 70 + 3, z / 70 + 8) * Math.min(1, (r - 290) / 60);
  return 4 * Math.round((near + up * up * (3 - 2 * up) * (22 + 92 * ridge ** 1.6 * (0.7 + 0.5 * vnoise(x / 40, z / 40)))) / 4) + 0.4;
}
function beyond() {
  const parts = Array.from({ length: 8 }, () => new Vox()), H = new Map(), at = (i, j) => { const k = i * 1000 + j; let h = H.get(k); if (h === undefined) H.set(k, (h = land(i * CELL + CELL / 2, j * CELL + CELL / 2))); return h; }, N = Math.ceil(FAR / CELL);
  natOn("rock");
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
    const h = at(i, j); if (h === null) continue; const x = i * CELL, z = j * CELL, v = parts[Math.floor(((Math.atan2(z + 8, x + 8) + Math.PI) / (2 * Math.PI)) * 8) % 8], n = h2(i * 0.37, j * 0.61);
    const c = h > 78 + n * 16 ? "#e9e9ee" : h > 38 + n * 12 ? HIGH[Math.floor(n * 3)] : GREENS[Math.floor(n * 4)];
    v.top(x, h, z, CELL, CELL, c);
    [[1, 0, 1], [-1, 0, 2], [0, 1, 16], [0, -1, 32]].forEach(([a, b, bit]) => { const o = at(i + a, j + b) ?? 0; for (let y = Math.max(0, o); y < h; y += 8) v.box(x, y, z, CELL, Math.min(8, h - y), CELL, y > 80 ? "#cfd4de" : y + 8 > h && h < 40 ? sh(c, 0.92) : sh(ROCK[(Math.floor(y / 8) + Math.floor(n * 2)) % 6], 0.95 + n * 0.15), false, bit); });
    if (h > 40 || Math.hypot(x, z) > 470) continue; // crowns, three to a block, where the trees are thick
    for (let k = 0; k < 3; k++) { const u = h2(i * 1.3 + k, j * 0.7), w = h2(j * 1.1 + k * 3, i * 0.9), s = 4 + u * 3; if (vnoise(x / 45 + 1, z / 45 + 2) + u * 0.4 < 0.55) continue; v.box(x + u * 10, h, z + w * 10, s, 4 + w * 6, s, ["#2f5a34", "#376b3a", "#2a5030", "#447a3e"][Math.floor(w * 4)], false, 55); }
  }
  natOff();
  return parts.map((v) => { const g = v.build(false); g.userData.bx = null; g.traverse((m) => { if (m.isMesh) { m.receiveShadow = false; m.geometry.computeBoundingSphere(); m.raycast = () => { /* the pointer goes through */ }; } }); return g; });
}
export const EDGE = { face: FACE };
