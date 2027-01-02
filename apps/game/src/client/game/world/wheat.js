import * as T from "three";
import { REDUCED, rng } from "../engine/boot.js";
import { Vox, add, afterYou, h2, sh, simT, solid, vnoise } from "../engine/three-setup.js";
import { call, caller } from "../sound/animals.js";
import { snd } from "../sound/sound.js";
import { g4In } from "../engine/grain-named.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { CROP_U, FIELDS, cropFrame, cropMat } from "./land.js";
import { RL, reliefAt } from "./relief.js";
import { critters } from "./surroundings.js";

/* ---------- the two cereal fields, in harvest time ----------
   Ears on thin stalks, riper here and greener there, gusts that cross them at the pace of those of the meadow (look/wind.js).
   The wheat (west): half cut by the gate, stubble, sheaves stood up to dry, the tools of whoever did it, poppies and cornflowers along the edges,
   a scarecrow in a clearing, and a crow that does not believe in it.
   The barley (east): lower and paler, its long beards all leaning one way; cut along the gate's side and left in windrows, a cart being loaded,
   ox-eye daisies and mallows along the edges, a small tin wheel on a pole that turns with the wind and keeps the birds away. */
const box = ([x, z, w, d]) => ({ X0: x, Z0: z, W: w, D: d, X1: x + w, Z1: z + d });
const F = box(FIELDS[0]), { X0, Z0, D, X1, Z1 } = F, GATE = 84; // the gate is on the east side (CROPS, land.js)
const B = box(FIELDS[2]), B_GATE = 70; // on the west side
const CROP = { kind: "cereal", bend: 0.9, squash: 0.35 }, TALL = 1.1;
const CROW = { at: null, home: null, away: null, t: 0, to: 0, o: null, wings: [] };
// a tuft in full is drawn nearer than that, a lighter one further: at 24 m a stalk is under two pixels
const NEAR = 24, CELL = 7;
const MAN = [X0 + 13.5, Z0 + 15.5], WHEEL = [B.X1 - 8.5, B.Z0 + 8.5], CART = [B.X0 + 4.2, B.Z0 + 5.4];
// cut so far: an edge with teeth, as rows are mown one after the other
const mown = (x, z) => x > X1 - 9.5 - 3.2 * vnoise(z / 5 + 4, 2) + (Math.abs(z - GATE) < 1.3 ? -6 : 0) && z < Z1 - 7;
const clear = (x, z) => Math.hypot(x - MAN[0], z - MAN[1]) < 1.5 || (Math.abs(z - (MAN[1] + (GATE - MAN[1]) * Math.min(1, Math.max(0, (x - MAN[0]) / (X1 - 12 - MAN[0]))))) < 0.5 && x > MAN[0]); // the path one treads to it
const reaped = (x, z) => x < B.X0 + 7.2 + 1.2 * Math.floor(3 * vnoise(z / 4 + 7, 5)) || Math.hypot(x - WHEEL[0], z - WHEEL[1]) < 1.1;
let tin = null;

export function* init() {
  RL.scope = 0;
  try {
    const v = new Vox(), far = new Vox();
    yield* sow(F, { seed: 707, full: [tuft(0, true), tuft(1, true)], light: tuft(0, false), mat: wheatMat(false), dark: wheatMat(true), skip: (x, z) => mown(x, z) || clear(x, z) });
    yield; edges(F, [808, POPPY, CORNFLOWER], (s, z) => s === 3 && Math.abs(z - GATE) < 2.2, 3, 14); yield; stubble(far); yield; sheaves(v, far); tools(v); yield; stack(F, v, far); man(v, far); crow();
    yield; yield* sow(B, { seed: 717, full: [beard(0, true), beard(1, true)], light: beard(0, false), mat: wheatMat(false), dark: wheatMat(true), skip: reaped, pale: true });
    yield; edges(B, [818, DAISY, MALLOW], (s, z) => s === 2 && Math.abs(z - B_GATE) < 2.2, 2, 4); yield; windrows(far); yield; cart(v, far); stack(B, v, far); tinWheel(v);
    yield; add(v.build()); yield; add(far.build());
  } finally { RL.scope = null; }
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
// a tuft of barley: lower, the ear lies over to one side and its beards run on past it, longer than the ear
function beard(k, full) {
  const v = new Vox(), q = (i, j) => h2(k * 13 + i * 4.1 + 50, j * 6.1), n = full ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = i * 2.5 + k * 0.8, r = 0.05 + q(i, 1) * 0.14, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.5 + q(i, 3) * 0.2, w = full ? 0.026 : 0.05, ear = ["#e6cf96", "#dcc080", "#eed9a6"][i % 3];
    if (!full) { v.box(x - w / 2, 0, z - w / 2, w, h, w, "#c9b274", false, 51).box(x - 0.04, h, z - 0.035, 0.24, 0.08, 0.07, ear, false, 55).box(x + 0.16, h + 0.04, z - 0.01, 0.2, 0.03, 0.03, "#f1e2b6", false, 55); continue; }
    v.box(x - w / 2, 0, z - w / 2, w, h * 0.6, w, "#a9a35a", false, 51).box(x - w / 2 + 0.015, h * 0.58, z - w / 2, w, h * 0.42, w, "#cdb673", false, 51);
    for (let j = 0; j < 4; j++) { const e = [0.06, 0.07, 0.066, 0.05][j], up = [0, 0.035, 0.045, 0.03][j]; v.box(x + j * 0.06, h - 0.01 + up, z - e / 2 + (j % 2 ? 0.006 : -0.006), 0.062, e, e, sh(ear, 0.92 + j * 0.05), false, 63); }
    for (let j = 0; j < 4; j++) v.box(x + 0.12 + j * 0.04, h + 0.055 + j * 0.012, z - 0.045 + j * 0.026, 0.24, 0.012, 0.012, "#f4e7c0", false, 63);
    if (i < 2) v.box(x + Math.cos(a + 1) * 0.05 - 0.06, h * (0.4 + i * 0.16), z + Math.sin(a + 1) * 0.05 - 0.012, 0.13, 0.018, 0.022, "#b0a358", false, 63);
  }
  return v.build(false).children[0].geometry;
}
const cells = [];
/** A crop over field `f`: a mesh near and a lighter one far for every CELL metres. o: seed, full (two tufts), light, mat, dark (its shadow), skip(x, z), pale: straw-coloured throughout, every tuft turned the same way. */
// (drawn after you, as land.js's crops are: what stands before your legs hides them)
export function* sow(f, o) {
  const { X0, Z0, X1, Z1 } = f, r = rng(o.seed), by = new Map(), { full, light, mat, dark } = o, [row, step] = o.row ?? [0.62, 0.44];
  for (let z = Z0 + (o.from ?? 0.45); z < (o.to ?? Z1); z += row, yield) for (let x = X0 + (o.in ?? 0.25); x < (o.end ?? X1) - 0.1; x += step) { const px = x + (r() - 0.5) * 0.2, pz = z + (r() - 0.5) * 0.16, g = r(), t = r(), turn = Math.floor(r() * 4); if (o.skip(px, pz)) continue; const k = `${Math.floor((px - X0) / CELL)},${Math.floor((pz - Z0) / CELL)}`; (by.get(k) ?? by.set(k, []).get(k)).push([px, pz, g, t, o.pale ? 0 : turn]); }
  const M = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0), C = new T.Color();
  let n = 0; for (const list of by.values()) {
    const c = { x: 0, z: 0, near: null, far: null }; for (const e of list) { c.x += e[0] / list.length; c.z += e[1] / list.length; }
    for (const [key, geo] of [["near", full[n++ % 2]], ["far", light]]) {
      const m = new T.InstancedMesh(geo, mat, list.length);
      yield; list.forEach(([x, z, g, t, turn], i) => { const ripe = vnoise(x / 7 + 9, z / 6 + 1), y = 0.02 + reliefAt(x, z); m.setMatrixAt(i, M.compose(p.set(x, y, z), q.setFromAxisAngle(up, (turn * Math.PI) / 2), o.even ? s.setScalar(0.85 + g * 0.3) : s.set(1, 0.88 + g * 0.2 + ripe * 0.1, 1))); if (o.even) C.setScalar(0.9 + ripe * 0.1); else if (o.pale) C.setRGB(0.94 + ripe * 0.1, 0.96 + t * 0.05, 0.9 + ripe * 0.12); else C.setRGB(0.92 + ripe * 0.16, 0.98 + t * 0.08, 0.78 + ripe * 0.14); m.setColorAt(i, C.multiplyScalar(1 + t * 0.14 + ripe * 0.1)); });
      m.customDepthMaterial = dark; m.castShadow = m.receiveShadow = true; m.visible = key === "far"; m.onBeforeRender = cropFrame; m.computeBoundingSphere(); add(afterYou(m)); c[key] = m;
    }
    cells.push(c);
  }
}

const POPPY = (v) => v.box(-0.014, 0, -0.014, 0.028, 0.66, 0.028, "#5d8a3c", false, 51).box(-0.06, 0.2, -0.012, 0.1, 0.02, 0.024, "#5d8a3c").box(0.0, 0.34, -0.012, 0.09, 0.02, 0.024, "#4f7a34").box(-0.085, 0.66, -0.045, 0.17, 0.075, 0.09, "#d8352a", false, 55).box(-0.045, 0.66, -0.085, 0.09, 0.085, 0.17, "#e5463a", false, 55).box(-0.022, 0.74, -0.022, 0.044, 0.03, 0.044, "#2a2030", false, 55), CORNFLOWER = (v) => v.box(-0.012, 0, -0.012, 0.024, 0.6, 0.024, "#6d9052", false, 51).box(-0.028, 0.58, -0.028, 0.056, 0.06, 0.056, "#55713f", false, 51).box(-0.07, 0.63, -0.025, 0.14, 0.05, 0.05, "#4467d8", false, 55).box(-0.025, 0.63, -0.07, 0.05, 0.05, 0.14, "#3f5ccb", false, 55).box(-0.028, 0.67, -0.028, 0.056, 0.035, 0.056, "#7b4fc4", false, 55);
const DAISY = (v) => v.box(-0.013, 0, -0.013, 0.026, 0.52, 0.026, "#5d8a3c", false, 51).box(-0.07, 0.14, -0.012, 0.12, 0.02, 0.024, "#4f7a34").box(-0.11, 0.52, -0.04, 0.22, 0.035, 0.08, "#f6f3ea", false, 55).box(-0.04, 0.52, -0.11, 0.08, 0.036, 0.22, "#fffdf6", false, 55).box(-0.075, 0.515, -0.075, 0.15, 0.03, 0.15, "#e6e2ee", false, 55).box(-0.038, 0.55, -0.038, 0.076, 0.035, 0.076, "#f0b63a", false, 55);
const MALLOW = (v) => { v.box(-0.015, 0, -0.015, 0.03, 0.62, 0.03, "#5d7a3c", false, 51).box(-0.09, 0.12, -0.05, 0.12, 0.02, 0.1, "#4f7a34"); for (const [x, y, z, c] of [[0.05, 0.3, 0, "#c86aa8"], [-0.05, 0.43, 0.02, "#d680b8"], [0, 0.6, 0, "#e29acb"]]) v.box(x - 0.065, y, z - 0.03, 0.13, 0.05, 0.06, c, false, 55).box(x - 0.03, y, z - 0.065, 0.06, 0.051, 0.13, c, false, 55).box(x - 0.018, y + 0.04, z - 0.018, 0.036, 0.03, 0.036, "#f7e3ef", false, 55); return v; };
/* --- along the edges: tall grasses gone to seed and two flowers of its own; they bend and sway with the rest --- */
function edges(f, [seed, ...kinds], gate, open, within) {
  const { X0, Z0, X1, Z1, W, D } = f, r = rng(seed), spots = [[], [], []], along = (k) => { const s = Math.floor(r() * 4), u = r(), o = (r() - 0.35) * 1.5; if (s === open && k) return null; const [x, z] = s === 0 ? [X0 + u * W, Z0 + o] : s === 1 ? [X0 + u * W, Z1 - o] : s === 2 ? [X0 + o, Z0 + u * D] : [X1 - o * 0.6, Z0 + u * D]; return gate(s, z) ? null : [x, z]; };
  for (let i = 0; i < 420; i++) { const p = along(0); if (p) spots[0].push(p); }
  // flowers come by patches, and a few have gone in among the wheat
  for (let i = 0; i < 46; i++) { const p = i % 4 ? along(1) : [X0 + 16 - within + r() * (W - 14), Z0 + 2 + r() * (D - 4)]; if (p) for (let k = 0; k < 5; k++) spots[1 + (i % 3 === 0)].push([p[0] + (r() - 0.5) * 1.7, p[1] + (r() - 0.5) * 1.1]); }
  const grass = new Vox(); for (let i = 0; i < 5; i++) { const a = i * 1.3, x = Math.cos(a) * 0.09, z = Math.sin(a) * 0.09, h = 0.42 + h2(i, 3) * 0.4; grass.box(x - 0.014, 0, z - 0.014, 0.028, h, 0.028, i % 2 ? "#8d9a45" : "#6f8f3e", false, 51).box(x * 1.35 - 0.022, h * 0.94, z * 1.35 - 0.022, 0.044, 0.15, 0.044, "#c9b26a", false, 55); }
  const mat = wheatMat(false), M = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3(0, 1, 0), C = new T.Color();
  [grass, ...kinds.map((k) => k(new Vox()))].forEach((v, i) => { const at = spots[i].filter(([x, z]) => i === 0 || f !== F || !clear(x, z)), m = new T.InstancedMesh(v.build(false).children[0].geometry, mat, at.length); at.forEach(([x, z], k) => { const g = 0.8 + h2(x, z) * 0.4; m.setMatrixAt(k, M.compose(p.set(x, reliefAt(x, z), z), q.setFromAxisAngle(up, Math.floor(h2(z, x) * 4) * 1.571), s.set(1, g, 1))); m.setColorAt(k, C.setScalar(0.9 + h2(x, k) * 0.16)); }); m.receiveShadow = true; m.onBeforeRender = cropFrame; m.computeBoundingSphere(); add(afterYou(m)); });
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
/** The round haystack outside field `f`, at its north-east corner. */
export function stack({ X1, Z0 }, v, far) {
  const cx = X1 + 4.3, cz = Z0 + 4.3, y = reliefAt(cx, cz);
  g4In("paille", () => "thatch3", () => { [[0, 0.55, 1.62], [0.55, 0.6, 1.72], [1.15, 0.5, 1.64], [1.65, 0.42, 1.44], [2.07, 0.36, 1.16], [2.43, 0.3, 0.84], [2.73, 0.26, 0.5]].forEach(([b, h, r], i) => { const c = i % 2 ? "#cfaa48" : "#dab955"; for (const [a, k] of [[1, 0.62], [0.62, 1], [0.86, 0.86]]) v.box(cx - r * a, y + b, cz - r * k, 2 * r * a, h, 2 * r * k, sh(c, a === 0.86 ? 0.94 : 1)); }); });
  v.box(cx - 0.05, y + 2.9, cz - 0.05, 0.1, 0.75, 0.1, "#6b4527");
  natOn("straw"); for (let i = 0; i < 46; i++) { const a = h2(i, 5) * 6.28, r = 1.7 + h2(i, 6) * 1.1, w = h2(i, 7) < 0.5; far.box(cx + Math.cos(a) * r, reliefAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r), cz + Math.sin(a) * r, w ? 0.4 : 0.05, 0.03, w ? 0.05 : 0.4, i % 2 ? "#e0c26a" : "#c2a04a"); } natOff();
}
/* --- the barley, cut: short straw, and what was cut lying in long low rows, heaped here and there --- */
function windrows(v) {
  natOn("straw"); for (let z = B.Z0 + 0.45; z < B.Z1; z += 0.62) for (let x = B.X0 + 0.2; x < B.X0 + 11; x += 0.22) { if (!reaped(x, z)) continue; const n = h2(x * 7, z * 3), m = h2(z * 5, x); if (n > 0.1) v.box(x + n * 0.1, reliefAt(x, z), z + (m - 0.5) * 0.22, 0.03, 0.06 + n * 0.09, 0.03, m < 0.5 ? "#e2cf96" : "#cdb673", false, 55); }
  for (const x of [B.X0 + 2, B.X0 + 6.1]) for (let z = B.Z0 + 1; z < B.Z1 - 0.8; z += 0.5) {
    if (Math.abs(z - B_GATE) < 2 || (Math.hypot(x - CART[0], z - CART[1]) < 3.4) || !reaped(x + 0.5, z)) continue; const a = h2(x, z), w = 0.5 + a * 0.24, h = 0.12 + h2(z, x) * 0.1, y = reliefAt(x, z), dx = (vnoise(z / 2, x) - 0.5) * 0.5;
    v.box(x + dx - w / 2, y, z, w, h, 0.52, a < 0.5 ? "#dcc686" : "#d2b974").box(x + dx - w * 0.3, y + h, z + 0.03, w * 0.6, h * 0.55, 0.46, "#ead8a4"); for (let i = 0; i < 3; i++) v.box(x + dx - w * 0.6 + i * w * 0.4, y + h * 0.5, z + h2(i, z) * 0.4, 0.3, 0.02, 0.025, "#f0e2b4", false, 55);
  } natOff();
}
/* --- the cart: two wheels, its shafts on the ground, sheaves piled in it and one waiting beside it --- */
function cart(v, far) {
  const [x, z] = CART, y = reliefAt(x, z), wood = "#7a5230", dark = "#5a3a1e"; solid(x - 0.85, y, z - 1.3, 1.7, 1.3, 2.6);
  for (let i = 0; i < 5; i++) v.box(x - 0.7 + i * 0.28, y + 0.62, z - 1.25, 0.27, 0.07, 2.5, i % 2 ? wood : "#84592f"); v.box(x - 0.74, y + 0.54, z - 0.9, 1.48, 0.08, 0.12, dark).box(x - 0.74, y + 0.54, z + 0.8, 1.48, 0.08, 0.12, dark).box(x - 0.95, y + 0.48, z - 0.06, 1.9, 0.1, 0.12, "#3a3a44");
  for (const s of [-1, 1]) { const a = x + s * 0.72 - 0.03; for (const zz of [-1.25, -0.42, 0.4, 1.19]) v.box(a, y + 0.69, z + zz, 0.06, 0.5, 0.06, dark); for (const yy of [0.8, 1.05]) v.box(a + s * 0.02, y + yy, z - 1.27, 0.05, 0.1, 2.54, wood);
    // a wheel: its rim in sixteen pieces, four spokes crossed, the hub
    for (let k = 0; k < 16; k++) { const t = (k * Math.PI) / 8; v.box(x + s * 0.88 - 0.045, y + 0.53 + Math.sin(t) * 0.46 - 0.065, z + Math.cos(t) * 0.46 - 0.09, 0.09, 0.13, 0.18, k % 2 ? dark : "#6b4527"); } v.box(x + s * 0.88 - 0.03, y + 0.1, z - 0.03, 0.06, 0.86, 0.06, wood).box(x + s * 0.88 - 0.029, y + 0.5, z - 0.43, 0.058, 0.06, 0.86, wood).box(x + s * 0.9 - 0.06, y + 0.45, z - 0.08, 0.12, 0.16, 0.16, "#3a3a44");
    for (let k = 0; k < 8; k++) v.box(x + s * 0.5 - 0.04, y + 0.6 - k * 0.072, z + 1.25 + k * 0.2, 0.08, 0.08, 0.22, wood); }
  for (const [a, b, c] of [[-0.35, 0, -0.95], [0.3, 0, -0.9], [-0.3, 0, -0.1], [0.33, 0, 0], [-0.1, 0.34, -0.6], [0.1, 0.36, 0.2]]) lying(v, x + a, y + 0.7 + b, z + c);
  lying(v, x + 1.9, y, z - 0.5); natOn("straw"); for (let i = 0; i < 22; i++) far.box(x - 1.6 + h2(i, 31) * 3.4, y, z - 1.8 + h2(i, 32) * 3.6, i % 2 ? 0.34 : 0.03, 0.02, i % 2 ? 0.03 : 0.34, i % 3 ? "#e2cf96" : "#cdb673"); natOff();
}
// a sheaf of barley on its side, ears to the south
function lying(v, x, y, z) { natOn("straw"); v.box(x - 0.2, y, z, 0.4, 0.3, 0.66, "#d2b974").box(x - 0.15, y + 0.3, z + 0.03, 0.3, 0.05, 0.6, "#dcc686").box(x - 0.22, y + 0.02, z + 0.36, 0.44, 0.31, 0.06, "#8a6a34").box(x - 0.25, y + 0.02, z + 0.66, 0.5, 0.3, 0.24, "#ead8a4").box(x - 0.18, y + 0.06, z + 0.9, 0.36, 0.2, 0.14, "#f4e7c0"); natOff(); }
/* --- the tin wheel: a pole, a tail that holds it in the wind, six blades --- */
function tinWheel(v) {
  const [x, z] = WHEEL, y = reliefAt(x, z), head = new Vox(), fan = new Vox(); solid(x - 0.12, y, z - 0.12, 0.24, 2.4, 0.24);
  v.box(x - 0.06, y, z - 0.06, 0.12, 2.3, 0.12, "#6b4527").box(x - 0.1, y, z - 0.1, 0.2, 0.3, 0.2, "#5a3a1e").box(x - 0.08, y + 2.3, z - 0.08, 0.16, 0.05, 0.16, "#3a3a44");
  head.box(-0.5, -0.02, -0.02, 0.72, 0.04, 0.04, "#8d939e").box(-0.84, -0.16, -0.012, 0.36, 0.32, 0.024, "#b3402a").box(-0.78, -0.05, -0.016, 0.24, 0.1, 0.032, "#f3ead2").box(-0.05, -0.08, -0.05, 0.1, 0.1, 0.1, "#55555f");
  fan.box(-0.03, -0.05, -0.05, 0.08, 0.1, 0.1, "#55555f"); const blade = fan.build(), group = new T.Group(); group.add(blade);
  for (let k = 0; k < 6; k++) { const b = new Vox(), g = new T.Group(); b.box(-0.008, 0.04, -0.03, 0.016, 0.16, 0.06, "#9aa0ac").box(-0.01, 0.18, -0.07, 0.02, 0.24, 0.14, k % 2 ? "#c9ced8" : "#aab0bc"); g.add(b.build()); g.rotation.x = (k * Math.PI) / 3; group.add(g); }
  group.position.x = 0.24; const top = new T.Group(); top.add(head.build(), group); top.position.set(x, y + 2.43, z); top.rotation.y = Math.PI - 0.35; add(top); tin = { top, fan: group };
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
  CROW.home = new T.Vector3(x + 0.72, reliefAt(x, z) + 1.56, z); CROW.away = new T.Vector3(X1 + 4.3, reliefAt(X1 + 4.3, Z0 + 4.3) + 3.7, Z0 + 4.3); CROW.o = g; g.position.copy(CROW.home); add(g); caller("crow", g.position);
}
function tick(dt) {
  const P = player.position, dx = Math.max(X0 - P.x, 0, P.x - X1), dz = Math.max(Z0 - P.z, 0, P.z - Z1);
  for (const c of cells) { const near = Math.hypot(P.x - c.x, P.z - c.z) < NEAR; if (c.near.visible !== near) { c.near.visible = near; c.far.visible = !near; } }
  // the wind comes from the south-west (look/wind.js): the wheel faces it and turns faster in a gust
  if (tin && !REDUCED && Math.hypot(P.x - WHEEL[0], P.z - WHEEL[1]) < 70) { const g = 0.5 + 0.5 * Math.sin(simT * 0.9 - WHEEL[0] * 0.11 - WHEEL[1] * 0.04); tin.fan.rotation.x += dt * (1.6 + 5 * g * g) * CROP_U.uW.value; tin.top.rotation.y = Math.PI - 0.35 + Math.sin(simT * 0.5) * 0.12; }
  if (Math.hypot(dx, dz) > 90) return; const C = CROW, d = Math.hypot(P.x - MAN[0], P.z - MAN[1]); if (d < 5) { if (!C.to) { snd("cloth2", C.o.position, 1); call("crow", C.o.position); } C.to = 1; } else if (d > 14) C.to = 0;
  const was = C.t; C.t = Math.min(1, Math.max(0, C.t + Math.sign(C.to - C.t) * dt * 0.34)); const k = C.t * C.t * (3 - 2 * C.t), fly = C.t > 0.001 && C.t < 0.999;
  C.o.position.lerpVectors(C.home, C.away, k); C.o.position.y += Math.sin(k * Math.PI) * 2.6; if (fly) C.o.rotation.y = Math.atan2((C.away.x - C.home.x) * (C.t - was), (C.away.z - C.home.z) * (C.t - was));
  const beat = fly ? Math.sin(simT * 15) * 0.9 : 0; for (const [p, s] of C.wings) p.rotation.z = fly ? beat * s : -1.35 * s; if (!fly && !REDUCED) C.o.rotation.x = Math.max(0, Math.sin(simT * 0.9) - 0.9) * 4;
}
