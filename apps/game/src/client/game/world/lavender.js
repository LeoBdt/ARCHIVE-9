import { REDUCED, T, pick, rng } from "../engine/boot.js";
import { S, Vox, add, afterYou, cam, h2, simT, solid } from "../engine/three-setup.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { snd } from "../sound/sound.js";
import { caller } from "../sound/animals.js";
import { reliefAt } from "./relief.js";
import { CROP_U, cropMat, deco, flora } from "./land.js";
import { player } from "../actors/people.js";
import { WXS } from "./weather.js";

/* ---------- the lavender field by the windmill ----------
   Rows of earth with rounded bushes on them, a grassy path between two rows. A bush: a grey-green cushion, then a dome of thin stalks, each with its
   spike (a dark foot, a gap, the flower, a pale tip). They lean away from you and sway like the crops (cropMat, 25-land.js).
   Far away the stalks are left out (LAV.far): the dome keeps its colours. */
const LAV = { far: 75, x0: -132.4, x1: -120.4, z0: 51.2, rows: 7, row: 1.9, step: 0.86, crop: { kind: "cereal", bend: 0.75, squash: 0.2 }, bees: null };
const LAV_PAL = [["#4b3690", "#6f52bd", "#a58be6"], ["#573a9e", "#7f5fd0", "#bda4f2"], ["#5f3a94", "#8a58c0", "#c79be8"]];
const LAV_LEAF = ["#4f6b4c", "#5f7d59", "#7a9670", "#8fa883"];
// one bush, 0.9 wide and about 0.95 high, around (0, 0). full: with its stalks, else the shape seen from afar
function lavBush(seed, full) {
  const v = new Vox(), r = rng(900 + seed * 37), [dk, md, lt] = LAV_PAL[seed % 3], NB = 55, SIDE = 51, u = 1 / 32;
  const q = (n) => Math.round(n / u) * u, B = (x, y, z, w, h, d, c, f = NB) => v.box(q(x), q(y), q(z), q(w), q(h), q(d), c, false, f);
  B(-0.34, 0, -0.3, 0.68, 0.16, 0.6, LAV_LEAF[0]); B(-0.28, 0.02, -0.36, 0.56, 0.12, 0.72, LAV_LEAF[0]);
  B(-0.27, 0.16, -0.25, 0.54, 0.13, 0.5, LAV_LEAF[1]); B(-0.17, 0.29, -0.16, 0.34, 0.09, 0.32, LAV_LEAF[2]);
  if (!full) {
    B(-0.4, 0.4, -0.36, 0.8, 0.16, 0.72, dk, 63); B(-0.34, 0.56, -0.3, 0.68, 0.16, 0.6, md); B(-0.2, 0.72, -0.18, 0.4, 0.14, 0.36, lt);
    return v.build(false).children[0].geometry;
  }
  // blades that stick out of the cushion
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + r() * 0.4, d = 0.24 + r() * 0.1; B(Math.cos(a) * d - 0.03, 0.1 + r() * 0.08, Math.sin(a) * d - 0.03, 0.0625, 0.14 + r() * 0.12, 0.0625, LAV_LEAF[1 + (i % 3)]); }
  // the stalks: three rings, the outer ones shorter and leaning out (a stalk in two pieces, the upper one further out)
  for (const [n, d, h, out] of [[11, 0.33, 0.4, 0.1], [7, 0.19, 0.53, 0.05], [3, 0.06, 0.62, 0.02]]) for (let i = 0; i < n; i++) {
    const a = (i + r() * 0.5) / n * 6.283 + d * 9, x = Math.cos(a) * d, z = Math.sin(a) * d, X = x + Math.cos(a) * out, Z = z + Math.sin(a) * out, y = h + (r() - 0.5) * 0.12, p = LAV_PAL[(seed + (r() < 0.25 ? 1 : 0)) % 3];
    B(x - 0.0156, 0.14, z - 0.0156, u, y * 0.5, u, LAV_LEAF[2], SIDE); B(X - 0.0156, 0.1 + y * 0.5, Z - 0.0156, u, y * 0.5 - 0.06, u, LAV_LEAF[3], SIDE);
    // the spike: a dark ring at its foot, a sliver of stalk, the flower with two buds that stick out, its pale tip
    B(X - 0.047, y, Z - 0.047, 0.094, 0.0625, 0.094, p[0], 63); B(X - 0.0625, y + 0.094, Z - 0.0625, 0.125, 0.125, 0.125, p[1], 63);
    B(X - 0.047, y + 0.219, Z - 0.047, 0.094, 0.0625 + r() * 0.05, 0.094, r() < 0.5 ? p[1] : p[2]); B(X - 0.0156, y + 0.27, Z - 0.0156, u, 0.0625, u, p[2]);
    const s = i % 2 ? 1 : -1; B(X + (s > 0 ? 0.0625 : -0.094), y + 0.125, Z - 0.0156, u, u, u, p[2], 63); B(X - 0.0156, y + 0.17, Z + (s > 0 ? 0.0625 : -0.094), u, u, u, p[2], 63);
  }
  return v.build(false).children[0].geometry;
}
export function lavField() {
  const L = LAV, W = L.x1 - L.x0, r = rng(4242), kinds = Array.from({ length: 6 }, () => []);
  // the earth: a low ridge under each row, broken at its edges, clods and fallen flowers
  natOn("earth");
  for (let k = 0; k < L.rows; k++) {
    const z = L.z0 + k * L.row;
    for (let x = L.x0 - 0.5; x < L.x1 - 0.3; x += 0.75) { const a = 0.42 + h2(x * 3, k) * 0.16, b = 0.42 + h2(k, x * 5) * 0.16; flora.box(x, 0, z - a, 0.75, 0.05, a + b, "#5a3d25", false, 55).box(x + 0.06, 0.05, z - a * 0.6, 0.65, 0.05, (a + b) * 0.6, "#6e4c2e", false, 55); }
  }
  natOff();
  for (let i = 0; i < 90; i++) { const k = Math.floor(r() * L.rows), x = L.x0 + r() * W, z = L.z0 + k * L.row + (r() < 0.5 ? -1 : 1) * (0.36 + r() * 0.3), s = 0.0625 * (1 + Math.floor(r() * 2)); flora.box(x, 0, z, s, i % 3 ? 0.07 : 0.03, 0.0625, i % 3 ? "#7a5636" : LAV_PAL[i % 2][2], false, 55); }
  // the bushes: never two the same side by side, some smaller, one missing here and there
  for (let k = 0; k < L.rows; k++) for (let x = L.x0 + 0.4 + (k % 2) * 0.2; x < L.x1; x += L.step) {
    const n = h2(x * 7, k * 3); if (n < 0.03) continue;
    kinds[Math.floor(h2(k * 11, x * 13) * 6)].push([x + (r() - 0.5) * 0.12, L.z0 + k * L.row + (r() - 0.5) * 0.12, n < 0.12 ? 0.72 : 0.92 + r() * 0.24, r() * 6.283, 0.9 + r() * 0.2]);
  }
  const lod = new T.LOD(), near = new T.Group(), far_ = new T.Group(), cx = (L.x0 + L.x1) / 2, cz = L.z0 + (L.rows - 1) * L.row / 2;
  const M = new T.Matrix4(), I = new T.Matrix4().makeTranslation(-cx, 0, -cz), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), p = new T.Vector3(), s = new T.Vector3(), tint = new T.Color(), mat = cropMat(L.crop, false), dep = cropMat(L.crop, true);
  kinds.forEach((list, k) => { for (const full of [true, false]) {
    const m = new T.InstancedMesh(lavBush(k, full), mat, list.length);
    list.forEach(([x, z, g, a, c], i) => { m.setMatrixAt(i, M.compose(p.set(x, 0.06 + Math.max(0, reliefAt(x, z)), z), q.setFromAxisAngle(up, Math.round(a / 0.7854) * 0.7854), s.setScalar(g)).premultiply(I)); m.setColorAt(i, tint.setScalar(c)); });
    m.customDepthMaterial = dep; m.castShadow = m.receiveShadow = true; m.onBeforeRender = lavTick; (full ? near : far_).add(m);
  } });
  lod.position.set(cx, 0, cz); lod.addLevel(near, 0); lod.addLevel(far_, L.far); add(afterYou(lod));
  lavAround(); lavBees();
}
// where you are and the wind, for the bend; walking in it rustles, like the crops
let LAV_AT;
function lavTick() {
  CROP_U.uP.value.copy(player.position); CROP_U.uT.value = REDUCED ? 0 : simT; if (LAV_AT.t === simT) return; LAV_AT.t = simT;
  const p = player.position, L = LAV, moved = LAV_AT.last.distanceTo(p); LAV_AT.last.copy(p);
  if (p.x > L.x0 - 0.4 && p.x < L.x1 + 0.4 && Math.abs((p.z - L.z0) - Math.round((p.z - L.z0) / L.row) * L.row) < 0.6 && p.z > L.z0 - 0.6 && p.z < L.z0 + (L.rows - 1) * L.row + 0.6 && moved > 0.02 && simT - LAV_AT.at > 0.36) { LAV_AT.at = simT; snd(pick(["cloth1", "cloth2", "cloth3"]), null, 0.12, 1.4 + Math.random() * 0.3); }
}
// at the end of the rows, by the mill: two straw hives on their bench, a basket of cut lavender, bundles tied and left to dry
function lavAround() {
  const v = deco, x = -118.6, z = 60.4;
  v.box(x - 0.15, 0.34, z - 0.2, 0.9, 0.08, 2.3, "#6b4527"); for (const [a, b] of [[-0.05, -0.05], [0.53, -0.05], [-0.05, 1.83], [0.53, 1.83]]) v.box(x + a, 0, z + b, 0.12, 0.34, 0.12, "#4a2f18");
  for (const o of [0, 1.05]) {
    for (const [i, w] of [0.72, 0.76, 0.74, 0.66, 0.52, 0.32].entries()) { const c = x + 0.3, d = z + 0.42 + o; v.box(c - w / 2, 0.42 + i * 0.125, d - w / 2 + 0.06, w, 0.125, w - 0.12, i % 2 ? "#c9a63a" : "#dcbc52").box(c - w / 2 + 0.06, 0.42 + i * 0.125, d - w / 2, w - 0.12, 0.125, w, i % 2 ? "#bf9c34" : "#d2b148"); }
    v.box(x + 0.3 - 0.395, 0.46, z + 0.42 + o - 0.0625, 0.03, 0.09, 0.125, "#1d140c"); // the way in, towards the flowers
  }
  solid(x - 0.15, 0, z - 0.2, 0.9, 1.15, 2.3);
  const bunch = (bx, y, bz, n, seed) => { for (let i = 0; i < n; i++) { const a = h2(i, seed) * 0.26 - 0.13, b = h2(seed, i) * 0.26 - 0.13, h = 0.3 + h2(i * 3, seed) * 0.12, p = LAV_PAL[i % 3]; v.box(bx + a * 0.5, y, bz + b * 0.5, 0.0313, h, 0.0313, LAV_LEAF[2]).box(bx + a - 0.03, y + h, bz + b - 0.03, 0.094, 0.14, 0.094, p[1]).box(bx + a - 0.0156, y + h + 0.14, bz + b - 0.0156, 0.0625, 0.0625, 0.0625, p[2]); } };
  // the basket: woven bands, a rim, a handle
  const bx = -119.1, bz = 58.6; for (let i = 0; i < 4; i++) v.box(bx - 0.3 - i * 0.02, i * 0.09, bz - 0.22 - i * 0.02, 0.6 + i * 0.04, 0.09, 0.44 + i * 0.04, i % 2 ? "#8a6236" : "#a57a45");
  v.box(bx - 0.4, 0.36, bz - 0.3, 0.8, 0.06, 0.6, "#6b4527").box(bx - 0.4, 0.42, bz - 0.03, 0.06, 0.42, 0.06, "#6b4527").box(bx + 0.34, 0.42, bz - 0.03, 0.06, 0.42, 0.06, "#6b4527").box(bx - 0.4, 0.84, bz - 0.03, 0.8, 0.06, 0.06, "#6b4527");
  for (const [i, [a, b]] of [[-0.2, -0.12], [0, -0.13], [0.2, -0.1], [-0.18, 0.13], [0.03, 0.13], [0.21, 0.12]].entries()) bunch(bx + a, 0.4, bz + b, 7, i + 5);
}
// bees over the rows by day, in fair weather: they hang over a flower, then go to another; from time to time one goes home to the hive
function lavBees() {
  caller("bee", BUZZ, () => !!LAV.bees?.m.visible);
  const n = 14, B = (LAV.bees = { n, q: [], m: null, y: Math.max(0, reliefAt(-126, 57)) }), g = new Vox();
  g.box(-0.05, 0, -0.03, 0.034, 0.06, 0.06, "#2a1c10").box(-0.016, 0, -0.03, 0.033, 0.06, 0.06, "#f0b429").box(0.017, 0, -0.03, 0.033, 0.06, 0.06, "#2a1c10").box(0.05, 0.005, -0.025, 0.03, 0.05, 0.05, "#f0b429").box(-0.02, 0.06, -0.085, 0.045, 0.012, 0.06, "#eef4ff").box(-0.02, 0.06, 0.025, 0.045, 0.012, 0.06, "#eef4ff");
  B.m = new T.InstancedMesh(g.build(false).children[0].geometry, new T.MeshLambertMaterial({ vertexColors: true }), n); B.m.frustumCulled = false; B.m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for (let i = 0; i < n; i++) B.q.push({ p: lavSpot(new T.Vector3()), to: lavSpot(new T.Vector3()), wait: h2(i, 3) * 3, a: 0, s: h2(i, 8) * 9 });
  add(B.m);
}
function lavSpot(v) { const L = LAV; if (Math.random() < 0.12) return v.set(-118.85, 0.62, 60.82 + (Math.random() < 0.5 ? 0 : 1.05)); return v.set(L.x0 + Math.random() * (L.x1 - L.x0), 0.95 + Math.random() * 0.2, L.z0 + Math.floor(Math.random() * L.rows) * L.row + (Math.random() - 0.5) * 0.5); }
let LAV_M;
let LAV_Q;
let LAV_UP;
let LAV_ONE;
let LAV_P;
// heard at one of them, which goes from flower to flower
let BUZZ;
export function lavTickBees(dt) {
  const B = LAV.bees; if (!B) return;
  B.m.visible = !S.isNight && !REDUCED && !(WXS.wet > 0.05) && Math.hypot(cam.position.x + 126, cam.position.z - 57) < 40; if (!B.m.visible) return;
  BUZZ.copy(B.q[0].p); BUZZ.y += B.y;
  B.q.forEach((b, i) => {
    if (b.wait > 0) { b.wait -= dt; if (b.wait <= 0) lavSpot(b.to); }
    else { const dx = b.to.x - b.p.x, dy = b.to.y - b.p.y, dz = b.to.z - b.p.z, d = Math.hypot(dx, dy, dz), k = Math.min(1, (dt * 1.9) / Math.max(d, 1e-3)); b.p.x += dx * k; b.p.y += dy * k; b.p.z += dz * k; b.a = Math.atan2(-dz, dx); if (d < 0.05) b.wait = 0.8 + Math.random() * 2.6; }
    const t = simT * 3 + b.s; LAV_P.set(b.p.x + Math.sin(t) * 0.05, B.y + b.p.y + Math.sin(t * 1.7) * 0.05 + (b.wait > 0 ? 0 : 0.12), b.p.z + Math.cos(t * 1.3) * 0.05);
    B.m.setMatrixAt(i, LAV_M.compose(LAV_P, LAV_Q.setFromAxisAngle(LAV_UP, b.a), LAV_ONE));
  });
  B.m.instanceMatrix.needsUpdate = true;
}

export function init() {
// where you are and the wind, for the bend; walking in it rustles, like the crops
LAV_AT = { t: -1, at: 0, last: new T.Vector3() };
LAV_M = new T.Matrix4();
LAV_Q = new T.Quaternion();
LAV_UP = new T.Vector3(0, 1, 0);
LAV_ONE = new T.Vector3(0.7, 0.7, 0.7);
BUZZ = new T.Vector3(1e4, 0, 0); LAV_P = new T.Vector3();
}
