import * as T from "three";
import { REDUCED, rng } from "../engine/boot.js";
import { Vox, add, afterYou, h2, scene, sh, simT, solid, vnoise } from "../engine/three-setup.js";
import { g4In } from "../engine/grain-named.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { FIELDS, cropMat } from "./land.js";
import { RL, reliefAt } from "./relief.js";
import { critters } from "./surroundings.js";

/* ---------- the wheat field, in harvest time ----------
   The field of land.js, drawn again: ears on thin stalks instead of blocks, riper here and greener there, gusts that cross it at the pace of those of the
   meadow (look/wind.js). By the gate it is half cut: stubble, sheaves stood up to dry, the tools of whoever did it. Poppies and cornflowers
   along the edges, a scarecrow in a clearing, and a crow that does not believe in it. */
const [X0, Z0, W, D] = FIELDS[0], X1 = X0 + W, Z1 = Z0 + D, GATE = 84; // the gate is on the east side (CROPS, land.js)
const CROP = { kind: "cereal", bend: 0.9, squash: 0.35 }, TALL = 1.1;
const CROW = { at: null, home: null, away: null, t: 0, to: 0, o: null, wings: [] };
// a tuft in full is drawn nearer than that, a lighter one further: at 24 m a stalk is under two pixels
const NEAR = 24, CELL = 7;
const MAN = [X0 + 13.5, Z0 + 15.5];
// cut so far: an edge with teeth, as rows are mown one after the other
const mown = (x, z) => x > X1 - 9.5 - 3.2 * vnoise(z / 5 + 4, 2) + (Math.abs(z - GATE) < 1.3 ? -6 : 0) && z < Z1 - 7;
const clear = (x, z) => Math.hypot(x - MAN[0], z - MAN[1]) < 1.5 || (Math.abs(z - (MAN[1] + (GATE - MAN[1]) * Math.min(1, Math.max(0, (x - MAN[0]) / (X1 - 12 - MAN[0]))))) < 0.5 && x > MAN[0]); // the path one treads to it

export function init() {
  const was = scene.children.find((o) => { if (!o.isInstancedMesh || !o.customDepthMaterial) return false; const e = o.instanceMatrix.array; return e[12] > X0 && e[12] < X1 && e[14] > Z0 && e[14] < Z1; });
  const seen = was?.onBeforeRender; was?.removeFromParent(); RL.scope = 0;
  try { wheat(seen); edges(); const v = new Vox(), far = new Vox(); stubble(far); sheaves(v, far); tools(v); stack(v, far); man(v, far); add(v.build()); add(far.build()); crow(); } finally { RL.scope = null; }
  critters.push({ tick });
}

/* --- the wind: cropMat's own bend, and on top of it the meadow's gust, which also turns the ears to the light as it goes by --- */
function wheatMat(depth) {
  const m = cropMat(CROP, depth), own = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { own(s);
    s.vertexShader = "varying float vGust;\n" + s.vertexShader.replace("transformed.y *= 1.0 - uS * k;", `float g = 0.5 + 0.5 * sin(uT * 0.9 - dot(bw.xz, vec2(0.11, 0.04)) + 0.6 * sin(bw.z * 0.13)); g *= g; vGust = g * hy;
        transformed.xz += vec2(0.94, 0.34) * hy * hy * uW * (0.16 * g + 0.03 * sin(uT * 3.1 + bw.x * 1.7 + bw.z)); transformed.y *= 1.0 - uS * k - 0.05 * g * uW;`);
    if (!depth) s.fragmentShader = "varying float vGust;\n" + s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 0.93 + 0.2 * vGust;"); };
  return m;
}
// a tuft: stalks that part a little as they rise, each with its ear (kernels in two rows, beards over them) and a dry blade
function tuft(k, full) {
  const v = new Vox(), q = (i, j) => h2(k * 11 + i * 3.7, j * 5.3), n = full ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + k, r = 0.05 + q(i, 1) * 0.13, lean = 0.04 + q(i, 2) * 0.07, x = Math.cos(a) * r, z = Math.sin(a) * r, h = TALL * (0.66 + q(i, 3) * 0.16), tx = x + Math.cos(a) * lean, tz = z + Math.sin(a) * lean, w = full ? 0.028 : 0.05, ear = ["#f2d06a", "#e8c155", "#f8de86"][i % 3];
    if (full) { v.box(x - w / 2, 0, z - w / 2, w, h * 0.55, w, "#b3a24a", false, 51).box((x + tx) / 2 - w / 2, h * 0.53, (z + tz) / 2 - w / 2, w, h * 0.49, w, "#dcbc58", false, 51);
      for (let j = 0; j < 3; j++) { const e = [0.075, 0.085, 0.06][j], o = (j % 2 ? 1 : -1) * 0.008; v.box(tx - e / 2 + o, h + j * 0.075, tz - e / 2 - o, e, 0.07, e, sh(ear, 0.92 + j * 0.08), false, 55); }
      v.box(tx - 0.03, h + 0.2, tz - 0.01, 0.015, 0.16, 0.015, "#f3dd92", false, 51).box(tx + 0.014, h + 0.2, tz + 0.006, 0.015, 0.12, 0.015, "#f3dd92", false, 51);
      if (i < 3) v.box(x + Math.cos(a + 1) * 0.05 - 0.07, h * (0.34 + i * 0.12), z + Math.sin(a + 1) * 0.05 - 0.012, 0.14, 0.02, 0.024, "#b9a04a", false, 63); }
    else v.box(tx - w / 2, 0, tz - w / 2, w, h, w, "#cfb150", false, 51).box(tx - 0.045, h, tz - 0.045, 0.09, 0.27, 0.09, ear, false, 55);
  }
  return v.build(false).children[0].geometry;
}
const cells = [];
// (drawn after you, as land.js's crops are: what stands before your legs hides them)
function wheat(seen) {
  const r = rng(707), by = new Map(), full = [0, 1].map((k) => tuft(k, true)), light = tuft(0, false), mat = wheatMat(false), dark = wheatMat(true);
  for (let z = Z0 + 0.45; z < Z1; z += 0.62) for (let x = X0 + 0.25; x < X1 - 0.1; x += 0.44) { const px = x + (r() - 0.5) * 0.2, pz = z + (r() - 0.5) * 0.16, g = r(), t = r(), turn = Math.floor(r() * 4); if (mown(px, pz) || clear(px, pz)) continue; const k = `${Math.floor((px - X0) / CELL)},${Math.floor((pz - Z0) / CELL)}`; (by.get(k) ?? by.set(k, []).get(k)).push([px, pz, g, t, turn]); }
  const M = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0), C = new T.Color();
  let n = 0; for (const list of by.values()) {
    const c = { x: 0, z: 0, near: null, far: null }; for (const e of list) { c.x += e[0] / list.length; c.z += e[1] / list.length; }
    for (const [key, geo] of [["near", full[n++ % 2]], ["far", light]]) {
      const m = new T.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z, g, t, turn], i) => { const ripe = vnoise(x / 7 + 9, z / 6 + 1), y = 0.02 + reliefAt(x, z); m.setMatrixAt(i, M.compose(p.set(x, y, z), q.setFromAxisAngle(up, (turn * Math.PI) / 2), s.set(1, 0.88 + g * 0.2 + ripe * 0.1, 1))); C.setRGB(0.92 + ripe * 0.16, 0.98 + t * 0.08, 0.78 + ripe * 0.14); m.setColorAt(i, C.multiplyScalar(1 + t * 0.14 + ripe * 0.1)); });
      m.customDepthMaterial = dark; m.castShadow = m.receiveShadow = true; m.visible = key === "far"; if (seen) m.onBeforeRender = seen; m.computeBoundingSphere(); add(afterYou(m)); c[key] = m;
    }
    cells.push(c);
  }
}

/* --- along the edges: tall grasses gone to seed, poppies, cornflowers; they bend and sway with the rest --- */
function edges() {
  const r = rng(808), spots = [[], [], []], along = (k) => { const s = Math.floor(r() * 4), u = r(), o = (r() - 0.35) * 1.5; if (s === 3 && k) return null; const [x, z] = s === 0 ? [X0 + u * W, Z0 + o] : s === 1 ? [X0 + u * W, Z1 - o] : s === 2 ? [X0 + o, Z0 + u * D] : [X1 - o * 0.6, Z0 + u * D]; return s === 3 && Math.abs(z - GATE) < 2.2 ? null : [x, z]; };
  for (let i = 0; i < 420; i++) { const p = along(0); if (p) spots[0].push(p); }
  // flowers come by patches, and a few have gone in among the wheat
  for (let i = 0; i < 46; i++) { const p = i % 4 ? along(1) : [X0 + 2 + r() * (W - 14), Z0 + 2 + r() * (D - 4)]; if (p) for (let k = 0; k < 5; k++) spots[1 + (i % 3 === 0)].push([p[0] + (r() - 0.5) * 1.7, p[1] + (r() - 0.5) * 1.1]); }
  const grass = new Vox(); for (let i = 0; i < 5; i++) { const a = i * 1.3, x = Math.cos(a) * 0.09, z = Math.sin(a) * 0.09, h = 0.42 + h2(i, 3) * 0.4; grass.box(x - 0.014, 0, z - 0.014, 0.028, h, 0.028, i % 2 ? "#8d9a45" : "#6f8f3e", false, 51).box(x * 1.35 - 0.022, h * 0.94, z * 1.35 - 0.022, 0.044, 0.15, 0.044, "#c9b26a", false, 55); }
  const poppy = new Vox(); poppy.box(-0.014, 0, -0.014, 0.028, 0.66, 0.028, "#5d8a3c", false, 51).box(-0.06, 0.2, -0.012, 0.1, 0.02, 0.024, "#5d8a3c").box(0.0, 0.34, -0.012, 0.09, 0.02, 0.024, "#4f7a34").box(-0.085, 0.66, -0.045, 0.17, 0.075, 0.09, "#d8352a", false, 55).box(-0.045, 0.66, -0.085, 0.09, 0.085, 0.17, "#e5463a", false, 55).box(-0.022, 0.74, -0.022, 0.044, 0.03, 0.044, "#2a2030", false, 55);
  const blue = new Vox(); blue.box(-0.012, 0, -0.012, 0.024, 0.6, 0.024, "#6d9052", false, 51).box(-0.028, 0.58, -0.028, 0.056, 0.06, 0.056, "#55713f", false, 51).box(-0.07, 0.63, -0.025, 0.14, 0.05, 0.05, "#4467d8", false, 55).box(-0.025, 0.63, -0.07, 0.05, 0.05, 0.14, "#3f5ccb", false, 55).box(-0.028, 0.67, -0.028, 0.056, 0.035, 0.056, "#7b4fc4", false, 55);
  const mat = wheatMat(false), M = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0), C = new T.Color();
  [grass, poppy, blue].forEach((v, i) => { const at = spots[i].filter(([x, z]) => i === 0 || !clear(x, z)), m = new T.InstancedMesh(v.build(false).children[0].geometry, mat, at.length); at.forEach(([x, z], k) => { const g = 0.8 + h2(x, z) * 0.4; m.setMatrixAt(k, M.compose(p.set(x, reliefAt(x, z), z), q.setFromAxisAngle(up, Math.floor(h2(z, x) * 4) * 1.571), s.set(1, g, 1))); m.setColorAt(k, C.setScalar(0.9 + h2(x, k) * 0.16)); }); m.receiveShadow = true; m.computeBoundingSphere(); add(afterYou(m)); });
}

/* --- where it is cut: short straw in rows, some left lying --- */
function stubble(v) {
  natOn("straw"); for (let z = Z0 + 0.45; z < Z1 - 6.5; z += 0.62) for (let x = X1 - 17; x < X1 - 0.3; x += 0.2) { if (!mown(x, z)) continue; const n = h2(x * 7, z * 3), m = h2(z * 5, x); if (n < 0.1) continue; v.box(x + n * 0.1, reliefAt(x, z), z + (m - 0.5) * 0.22, 0.03, 0.08 + n * 0.1, 0.03, m < 0.5 ? "#dcbd62" : "#c4a24a", false, 55); }
  for (let i = 0; i < 260; i++) { const x = X1 - 15 + h2(i, 1) * 14.5, z = Z0 + 0.6 + h2(i, 2) * (D - 8), a = h2(i, 3) < 0.5; if (mown(x, z)) v.box(x, reliefAt(x, z) + 0.03, z, a ? 0.25 + h2(i, 4) * 0.3 : 0.03, 0.02, a ? 0.03 : 0.25 + h2(i, 4) * 0.3, i % 2 ? "#dcbd62" : "#c8a64c"); } natOff();
}
// a sheaf: a bundle tied at two thirds, its ears in a tuft over the tie, thinner and thinner. dx, dz: which way it leans
function sheaf(v, x, y, z, dx, dz, h = 1.3) {
  for (const [t, hh, w, c] of [[0, 0.16, 0.5, "#b3923f"], [0.15, 0.16, 0.44, "#c4a24a"], [0.3, 0.16, 0.37, "#cfae54"], [0.45, 0.13, 0.3, "#d6b65a"], [0.57, 0.05, 0.31, "#7d5d2c"], [0.61, 0.13, 0.37, "#dcbe62"], [0.73, 0.11, 0.33, "#e6c96e"], [0.83, 0.09, 0.24, "#efd47c"], [0.91, 0.08, 0.13, "#f5df92"]]) {
    const a = x + dx * t * h, b = z + dz * t * h; v.box(a - w / 2, y + t * h, b - w * 0.36, w, hh * h, w * 0.72, c).box(a - w * 0.36, y + t * h, b - w / 2, w * 0.72, hh * h, w, c);
  }
  for (let i = 0; i < 10; i++) { const a = h2(i, x + z) * 6.28, r = 0.06 + h2(i, z) * 0.12, t = 0.72 + h2(i, 9) * 0.12; v.box(x + dx * t * h + Math.cos(a) * r - 0.02, y + t * h, z + dz * t * h + Math.sin(a) * r - 0.02, 0.04, 0.2 + h2(x, i) * 0.12, 0.04, i % 2 ? "#f2d988" : "#e2c260", false, 55); }
}
function sheaves(v, far) {
  natOn("straw");
  // stood up in the cut part, four against one another
  for (const [x, z] of [[X1 - 3.4, Z0 + 3.2], [X1 - 7, Z0 + 5.4], [X1 - 3.2, Z0 + 7.4], [X1 - 5.2, Z0 + 16.6], [X1 - 2.6, Z0 + 20], [X1 - 7.6, Z0 + 19.6]]) { const y = reliefAt(x, z); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) sheaf(far, x + a * 0.5, y, z + b * 0.5, -a * 0.3, -b * 0.3); solid(x - 0.55, y, z - 0.55, 1.1, 1.1, 1.1); }
  // two not raised yet
  for (const [x, z] of [[X1 - 9.2, Z0 + 2.2], [X1 - 9, Z0 + 9]]) { const y = reliefAt(x, z); v.box(x, y, z, 0.9, 0.3, 0.34, "#c4a24a").box(x + 0.5, y + 0.02, z - 0.02, 0.06, 0.3, 0.38, "#8a6a34").box(x + 0.9, y + 0.02, z - 0.06, 0.3, 0.26, 0.46, "#e6c96e"); } natOff();
}
/* --- against the fence by the gate: a scythe, a wooden rake, a jug in the shade --- */
function tools(v) {
  const x = X1 + 0.78, y = reliefAt(x, GATE - 3), wood = "#8a6a3a";
  for (let i = 0; i < 9; i++) v.box(x - i * 0.03, y + i * 0.2, GATE - 3.2 + i * 0.015, 0.06, 0.21, 0.06, wood); v.box(x - 0.3, y + 1.05, GATE - 3.2, 0.18, 0.05, 0.05, "#6b4527");
  for (let i = 0; i < 8; i++) v.box(x - 0.27, y + 1.74 - i * i * 0.008, GATE - 3.06 + i * 0.1, 0.03, 0.09 - i * 0.008, 0.11, i < 1 ? "#4a4a55" : "#b9c0cc");
  for (let i = 0; i < 9; i++) v.box(x - i * 0.025, y + i * 0.19, GATE - 4.4, 0.05, 0.2, 0.05, "#9a7a44"); v.box(x - 0.25, y + 1.7, GATE - 4.7, 0.07, 0.07, 0.66, wood); for (let i = 0; i < 7; i++) v.box(x - 0.24, y + 1.58, GATE - 4.67 + i * 0.1, 0.03, 0.13, 0.03, "#c2a468");
  v.box(x - 0.5, y, GATE - 5.5, 0.3, 0.3, 0.3, "#a8623c").box(x - 0.46, y + 0.3, GATE - 5.46, 0.22, 0.08, 0.22, "#8f5232").box(x - 0.42, y + 0.38, GATE - 5.42, 0.14, 0.1, 0.14, "#a8623c").box(x - 0.2, y + 0.12, GATE - 5.38, 0.05, 0.16, 0.06, "#8f5232");
}
/* --- the haystack outside: the block that was there (it stays, and stops you as before) goes under a round one, held by its pole --- */
function stack(v, far) {
  const cx = X1 + 4.3, cz = Z0 + 4.3, y = reliefAt(cx, cz);
  g4In("paille", () => "thatch3", () => { [[0, 0.55, 1.62], [0.55, 0.6, 1.72], [1.15, 0.5, 1.64], [1.65, 0.42, 1.44], [2.07, 0.36, 1.16], [2.43, 0.3, 0.84], [2.73, 0.26, 0.5]].forEach(([b, h, r], i) => { const c = i % 2 ? "#cfaa48" : "#dab955"; for (const [a, k] of [[1, 0.62], [0.62, 1], [0.86, 0.86]]) v.box(cx - r * a, y + b, cz - r * k, 2 * r * a, h, 2 * r * k, sh(c, a === 0.86 ? 0.94 : 1)); }); });
  v.box(cx - 0.05, y + 2.9, cz - 0.05, 0.1, 0.75, 0.1, "#6b4527");
  natOn("straw"); for (let i = 0; i < 46; i++) { const a = h2(i, 5) * 6.28, r = 1.7 + h2(i, 6) * 1.1, w = h2(i, 7) < 0.5; far.box(cx + Math.cos(a) * r, reliefAt(cx, cz), cz + Math.sin(a) * r, w ? 0.4 : 0.05, 0.03, w ? 0.05 : 0.4, i % 2 ? "#e0c26a" : "#c2a04a"); } natOff();
}
/* --- the scarecrow --- */
function man(v, far) {
  const [x, z] = MAN, y = reliefAt(x, z), straw = "#dcbd62"; solid(x - 0.15, y, z - 0.15, 0.3, 2.2, 0.3);
  v.box(x - 0.05, y, z - 0.05, 0.1, 2.05, 0.1, "#6b4527").box(x - 0.85, y + 1.42, z - 0.04, 1.7, 0.09, 0.09, "#7a5230");
  v.box(x - 0.27, y + 0.85, z - 0.15, 0.54, 0.66, 0.3, "#4f6a86").box(x - 0.3, y + 0.78, z - 0.17, 0.26, 0.1, 0.34, "#456079").box(x + 0.06, y + 0.74, z - 0.17, 0.22, 0.12, 0.34, "#456079").box(x - 0.68, y + 1.3, z - 0.11, 0.42, 0.24, 0.23, "#4f6a86").box(x + 0.26, y + 1.3, z - 0.11, 0.42, 0.24, 0.23, "#4f6a86");
  v.box(x - 0.14, y + 0.98, z + 0.15, 0.18, 0.18, 0.012, "#b3804a").box(x + 0.1, y + 1.24, z + 0.15, 0.12, 0.14, 0.012, "#8f3a33").box(x - 0.24, y + 0.9, z - 0.17, 0.48, 0.05, 0.35, "#8a6a34");
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) far.box(x + s * (0.68 + i * 0.03) - 0.02, y + 1.26 + i * 0.06, z - 0.08 + i * 0.04, 0.16, 0.03, 0.03, straw); for (let i = 0; i < 6; i++) far.box(x - 0.2 + i * 0.075, y + 0.62 + h2(i, 2) * 0.08, z - 0.06 + (i % 3) * 0.05, 0.03, 0.2, 0.03, straw);
  v.box(x - 0.19, y + 1.58, z - 0.18, 0.38, 0.36, 0.36, "#d8c7a0").box(x - 0.2, y + 1.54, z - 0.19, 0.4, 0.06, 0.38, "#8a6a34").box(x - 0.11, y + 1.76, z + 0.18, 0.06, 0.06, 0.012, "#2b2b35").box(x + 0.05, y + 1.76, z + 0.18, 0.06, 0.06, 0.012, "#2b2b35").box(x - 0.1, y + 1.66, z + 0.18, 0.2, 0.025, 0.012, "#5a3a1e");
  v.box(x - 0.36, y + 1.93, z - 0.35, 0.72, 0.05, 0.7, "#b8923e").box(x - 0.2, y + 1.98, z - 0.19, 0.4, 0.07, 0.38, "#8f3a33").box(x - 0.19, y + 2.05, z - 0.18, 0.38, 0.14, 0.36, "#c9a24a").box(x - 0.13, y + 2.19, z - 0.14, 0.24, 0.08, 0.24, "#b8923e");
}
// it sits on the scarecrow's arm; come near and it goes to the top of the haystack, and back once you have left
function crow() {
  const [x, z] = MAN, g = new T.Group(), v = new Vox(), k = "#23232c"; v.box(-0.07, 0, -0.16, 0.14, 0.15, 0.3, k).box(-0.06, 0.12, 0.08, 0.12, 0.12, 0.13, "#2b2b36").box(-0.02, 0.15, 0.21, 0.04, 0.04, 0.09, "#55555f").box(-0.05, 0.05, -0.3, 0.1, 0.04, 0.16, "#1c1c24").box(0.055, 0.19, 0.14, 0.012, 0.025, 0.025, "#e9e9ee").box(-0.067, 0.19, 0.14, 0.012, 0.025, 0.025, "#e9e9ee").box(-0.04, -0.05, 0, 0.02, 0.05, 0.02, "#55555f").box(0.02, -0.05, 0, 0.02, 0.05, 0.02, "#55555f");
  g.add(v.build()); for (const s of [-1, 1]) { const w = new Vox(), p = new T.Group(); w.box(s > 0 ? 0 : -0.3, -0.015, -0.12, 0.3, 0.03, 0.2, "#1c1c24"); p.add(w.build()); p.position.set(s * 0.06, 0.12, 0); g.add(p); CROW.wings.push([p, s]); }
  CROW.home = new T.Vector3(x + 0.72, reliefAt(x, z) + 1.56, z); CROW.away = new T.Vector3(X1 + 4.3, reliefAt(X1 + 4.3, Z0 + 4.3) + 3.7, Z0 + 4.3); CROW.o = g; g.position.copy(CROW.home); add(g);
}
function tick(dt) {
  const P = player.position, dx = Math.max(X0 - P.x, 0, P.x - X1), dz = Math.max(Z0 - P.z, 0, P.z - Z1);
  for (const c of cells) { const near = dx + dz < NEAR && Math.hypot(P.x - c.x, P.z - c.z) < NEAR; if (c.near.visible !== near) { c.near.visible = near; c.far.visible = !near; } }
  if (Math.hypot(dx, dz) > 90) return; const C = CROW, d = Math.hypot(P.x - MAN[0], P.z - MAN[1]); if (d < 5) C.to = 1; else if (d > 14) C.to = 0;
  const was = C.t; C.t = Math.min(1, Math.max(0, C.t + Math.sign(C.to - C.t) * dt * 0.34)); const k = C.t * C.t * (3 - 2 * C.t), fly = C.t > 0.001 && C.t < 0.999;
  C.o.position.lerpVectors(C.home, C.away, k); C.o.position.y += Math.sin(k * Math.PI) * 2.6; if (fly) C.o.rotation.y = Math.atan2((C.away.x - C.home.x) * (C.t - was), (C.away.z - C.home.z) * (C.t - was));
  const beat = fly ? Math.sin(simT * 15) * 0.9 : 0; for (const [p, s] of C.wings) p.rotation.z = fly ? beat * s : -1.35 * s; if (!fly && !REDUCED) C.o.rotation.x = Math.max(0, Math.sin(simT * 0.9) - 0.9) * 4;
}
