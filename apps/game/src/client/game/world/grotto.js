import * as T from "three";
import { REDUCED, V, rng } from "../engine/boot.js";
import { S, Vox, add, h2, sh, simT, solid, vnoise } from "../engine/three-setup.js";
import { g4Crystal } from "./built-details.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { camVolume } from "../camera/camera.js";
import { BLOSSOM, CAVE, KEEP, MH, mIdx, water } from "./land.js";
import { LUM, LUM0, L_, src } from "./lights.js";
import { MORE } from "./more-hook.js";
import { RL } from "./relief.js";
import { bench } from "./square-paving.js";
import { critters } from "./surroundings.js";
import { treeLeafy } from "./trees.js";

/* ---------- the garden behind the waterfall (a trial: trial/trials/grotte.ts) ----------
   The cave was a corridor with a chest at its end. It now turns north into a hall whose vault has fallen in: under the hole a cherry tree has
   grown on an islet, alone, in a ring of still water. The old corridor, its crystals and its chest have not moved.
   Scenery only: it says nothing and counts nothing. */
const SKY = [-192, -96, -184, -88], TREE = [-188, -92], R1 = 3.7; // the hole in the vault; the tree; how far the water goes
// the cells of the hall, 4 m each, and how high their vault is
const HALL = [[-192, -100, 8], [-188, -100, 9], [-184, -100, 6], [-196, -96, 8], [-184, -96, 7], [-196, -92, 9], [-184, -92, 8], [-180, -92, 5], [-196, -88, 7], [-192, -88, 9]];
const LOW = [[-188, -88, 7.4], [-184, -88, 7]]; // the corridor's last cells, opened upwards
MORE.cave = () => {
  for (const [x, z, h] of [...HALL, ...LOW]) { const k = mIdx(x + 2, z + 2); CAVE.set(k, [h, Math.max(26, MH[k], CAVE.get(k)?.[1] ?? 0)]); MH[k] = 0; }
  for (let x = SKY[0]; x < SKY[2]; x += 4) for (let z = SKY[1]; z < SKY[3]; z += 4) MH[mIdx(x + 2, z + 2)] = 0;
  KEEP.push([-196, -100, -180, -84]); // nothing wild grows there but what is put
};
const open = (x, z) => x > SKY[0] && x < SKY[2] && z > SKY[1] && z < SKY[3];
const inHall = (x, z) => open(x, z) || HALL.some(([a, b]) => x >= a && x < a + 4 && z >= b && z < b + 4);
const G = { k: 0, map: null, fall: null, rays: null, petals: null, root: null };
const mute = (m, o = 6) => { m.renderOrder = o; m.raycast = () => { /* the pointer goes through */ }; return m; };

export function init() {
  RL.scope = 0; G.root = new T.Group();
  try { const v = new Vox(), far = new Vox(); vault(v, far); garden(v, far); add(v.build()); add(far.build(false)); G.root.add(pool(), stream(), rays(), petals()); } finally { RL.scope = null; }
  camVolume({ name: "garden", in: (p) => open(p.x, p.z) && p.y < 5, dist: 9, pitch: [0.1, 1.2], closed: true }); // as the cave around it
  add(G.root); light(); critters.push({ tick });
}

/* --- the rock: what closes the steps of the vault, blocks that break its corners, stones hanging from it and standing on the ground --- */
const ST = ["#4a505c", "#434955", "#525966", "#575248", "#3f4550"];
function vault(v, far) {
  const at = (x, z) => CAVE.get(mIdx(x + 2, z + 2))?.[0] ?? (open(x + 2, z + 2) ? 26 : 0); natOn("rock");
  const cells = [...HALL, ...LOW];
  for (const [x, z, h] of cells) for (const [a, b, bit] of [[4, 0, 2], [-4, 0, 1], [0, 4, 32], [0, -4, 16]]) { const o = at(x + a, z + b); if (o && o < h) v.box(x + a, o, z + b, 4, h - o, 4, "#454b57", false, bit); }
  for (const [x, z, h] of cells) for (let i = 0; i < 9; i++) { // the vault, in lumps
    const a = h2(x + i, z), b = h2(z - i, x + 3), s = 0.9 + h2(i, x + z) * 1.5, d = 0.3 + h2(x * 2 + i, z) * 1.1; v.box(x + a * (4 - s), h - d, z + b * (4 - s), s, d + 0.1, s * (0.7 + b * 0.5), ST[i % 5]);
  }
  // the walls: where a cell of the hall meets rock, a skirt of blocks, wider at the foot; thin where one walks in
  const wall = (x, z, dx, dz, h) => { for (let i = 0; i < 4; i += 2) for (let y = 0, k = 0; y < h; k++) {
    const t = 1.3 + h2(x + i, y + z) * 1.2, d = 0.15 + h2(z + i, y + x) * (y ? 0.35 : 0.6), w = 2.02, px = dx ? (dx > 0 ? x + 4 - d : x) : x + i, pz = dz ? (dz > 0 ? z + 4 - d : z) : z + i;
    v.box(px, y, pz, dx ? d : w, Math.min(t, h - y) + 0.02, dz ? d : w, sh(ST[(i + k) % 5], 0.92 + h2(i, k + x) * 0.2)); if (!y) solid(px, 0, pz, dx ? d : w, 2.6, dz ? d : w); y += t; } };
  for (const [x, z, h] of HALL) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!at(x + dx * 4, z + dz * 4)) wall(x, z, dx, dz, h);
  // the lip of the hole: blocks that hang over the light, with what grows at its edge
  for (let i = 0; i < 40; i++) { const u = h2(i, 5) * 8, s = i % 4, w = 0.7 + h2(i, 8) * 1.3, d = 0.3 + h2(i, 11) * 0.9, y = 7.4 + h2(i, 3) * 8, x = s < 2 ? SKY[0] + Math.min(u, 8 - w) : s === 2 ? SKY[0] : SKY[2] - d, z = s < 2 ? (s ? SKY[1] : SKY[3] - d) : SKY[1] + Math.min(u, 8 - w); v.box(x, y, z, s < 2 ? w : d, 0.7 + h2(i, 9) * 1.4, s < 2 ? d : w, ST[i % 5]); }
  natOff(); natOn("bush");
  for (let i = 0; i < 44; i++) { const u = h2(i, 25) * 7.4, s = i % 4, l = 0.8 + h2(i, 21) * 3.4, x = s < 2 ? SKY[0] + u : s === 2 ? SKY[0] + 0.25 : SKY[2] - 0.6, z = s < 2 ? (s ? SKY[1] + 0.25 : SKY[3] - 0.6) : SKY[1] + u, top = 9.4 + h2(i, 23) * 5; for (let k = 0; k < l * 2; k++) far.box(x + (h2(i, k) - 0.5) * 0.14, top - (k + 1) * 0.5, z + (h2(k, i) - 0.5) * 0.14, 0.34 - k * 0.025, 0.5, 0.34 - k * 0.025, k % 2 ? "#3f7a3e" : "#336a38"); }
  natOff(); natOn("rock");
  // hanging and standing stones, out of the way that goes round the water
  const spike = (x, z, h, y0) => { for (let k = 0, w = 0.5 + h * 0.14; k < 4; k++, w *= 0.68) { const t = h / 4; v.box(x - w / 2, y0 ? y0 - (k + 1) * t : k * t, z - w / 2, w, t + 0.02, w, ST[k % 3]); } if (!y0) solid(x - 0.3, 0, z - 0.3, 0.6, h, 0.6); };
  for (let i = 0; i < 26; i++) { const c = cells[i % cells.length]; spike(c[0] + 0.7 + h2(i, 31) * 2.6, c[1] + 0.7 + h2(i, 33) * 2.6, 0.8 + h2(i, 35) * 2.2, c[2] - 0.2); }
  for (const [x, z, h] of [[-194.6, -86.4, 1.8], [-193.7, -85.6, 1], [-177.6, -89.4, 1.5], [-190.8, -98.9, 1.3], [-181.6, -98.4, 0.9]]) spike(x, z, h, 0);
  natOff();
  for (const [x, z, h, c] of [[-194.8, -94.6, 2.2, "#7fe0ff"], [-194.1, -93.7, 1.3, "#9fd0ff"], [-181.6, -95.4, 1.9, "#c4a0ff"], [-181.1, -94.5, 1.1, "#7fe0ff"], [-186.4, -98.9, 1.5, "#c4a0ff"], [-185.6, -99.2, 2.1, "#7fe0ff"], [-191.4, -85.2, 1.2, "#7fe0ff"]]) { v.box(x - 0.2, 0, z - 0.2, 1, 0.26, 1, "#454a55"); g4Crystal(far, x, 0.24, z, 0.6, h, 0.6, c); solid(x, 0, z, 0.6, h, 0.6); }
}

/* --- the garden: the islet and its tree, the stones to cross by, moss, ferns, small mushrooms that glow, the bench --- */
const wet = (x, z) => { const d = Math.hypot(x - TREE[0], z - TREE[1]); return d < R1 + (vnoise(x / 1.7 + 3, z / 1.7) - 0.5) * 0.9 && d > 2.05; };
const CROSS = [[-187.5, -88.9], [-187.9, -90.1]];
function garden(v, far) {
  const [tx, tz] = TREE, r = rng(907);
  natOn("rock"); for (let x = -192; x < -184; x += 0.5) for (let z = -96; z < -88; z += 0.5) { const cx = x + 0.25, cz = z + 0.25; if (!wet(cx, cz) && [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, b]) => wet(cx + a, cz + b))) v.box(x, 0, z, 0.5, 0.17 + h2(x, z) * 0.12, 0.5, ST[Math.floor(h2(z, x) * 3)]); }
  for (const [x, z] of CROSS) { v.box(x - 0.5, 0, z - 0.45, 1, 0.24, 0.9, "#6a707c").box(x - 0.4, 0.24, z - 0.35, 0.8, 0.04, 0.7, "#767c88"); solid(x - 0.5, 0, z - 0.45, 1, 0.26, 0.9); } natOff();
  v.auto = false; for (let x = -192; x < -184; x += 0.5) for (let z = -96; z < -88; z += 0.5) if (wet(x + 0.25, z + 0.25)) v.top(x, 0.03, z, 0.5, 0.5, Math.hypot(x - tx, z - tz) > 3 ? "#1d4a5c" : "#12333f"); v.auto = true;
  natOn("bush"); for (let x = -2.25; x < 2.2; x += 0.5) for (let z = -2.25; z < 2.2; z += 0.5) { const d = Math.hypot(x + 0.25, z + 0.25); if (d > 2.2) continue; const h = d > 1.75 ? 0.2 : 0.32; v.box(tx + x, 0, tz + z, 0.5, h + h2(x, z) * 0.07, 0.5, d > 1.75 ? "#4f8a48" : "#5a9a50"); } natOff();
  solid(tx - 1.7, 0, tz - 1.7, 3.4, 0.33, 3.4);
  const tree = new Vox(); treeLeafy(tx, tz, rng(5), tree, BLOSSOM); add(tree.build());
  // moss on the ground of the hall, thicker near the light
  natOn("bush"); for (let i = 0; i < 230; i++) { const x = -196 + r() * 19, z = -100 + r() * 15, s = 0.2 + r() * 0.34; if (!inHall(x, z) || wet(x, z) || Math.hypot(x - tx, z - tz) < 2.6 || r() > 1.5 - Math.hypot(x - tx, z - tz) / 9) continue; far.box(x, 0, z, s, 0.03 + r() * 0.06, s * (0.6 + r() * 0.6), i % 3 ? "#2c5232" : "#386840"); }
  for (let i = 0; i < 30; i++) { const a = r() * 6.28, d = 4.2 + r() * 1.5, x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d; if (!inHall(x, z)) continue; for (let k = 0; k < 5; k++) { const b = k * 1.257 + a; for (let q = 0; q < 3; q++) far.box(x + Math.cos(b) * q * 0.17, 0.12 + q * 0.13 - (q === 2 ? 0.1 : 0), z + Math.sin(b) * q * 0.17, 0.17, 0.07, 0.17, q % 2 ? "#5fa352" : "#4a8a44"); } } natOff();
  for (let i = 0; i < 46; i++) { const c = HALL[i % HALL.length], a = r(), b = r(), x = c[0] + 0.7 + a * 2.6, z = c[1] + 0.7 + b * 2.6, h = 0.12 + r() * 0.24; if (Math.hypot(x - tx, z - tz) < 4.4) continue; v.box(x - 0.03, 0, z - 0.03, 0.07, h, 0.07, "#dfe8e4"); far.box(x - 0.1, h, z - 0.1, 0.21, 0.08, 0.21, i % 4 ? "#5fe8d8" : "#ff9ad0", true); }
  // petals on the water and on the grass
  for (let i = 0; i < 90; i++) { const a = r() * 6.28, d = 0.8 + r() * 3.3, x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d, y = wet(x, z) ? 0.125 : d < 2.2 ? 0.41 : 0.02; far.box(x, y, z, 0.11, 0.012, 0.08, i % 3 ? "#ffc4dc" : "#ff9ec4"); }
  bench(-182.4, -92, -Math.PI / 2, 1.9, v); // it faces the tree
}

/* --- the water, still; the thread that feeds it from the west wall; the light that falls; petals in it --- */
function flat(cells, y) { const p = [], u = [], n = []; for (const [x, z, s] of cells) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { p.push(x + a * s, y, z + b * s); u.push((x + a * s) / 4, (z + b * s) / 4); n.push(0, 1, 0); } const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(n, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); return g; }
function pool() {
  const c = []; for (let x = -192; x < -184; x += 0.5) for (let z = -96; z < -88; z += 0.5) if (wet(x + 0.25, z + 0.25)) c.push([x, z, 0.5]);
  for (let x = -195; x < -191.4; x += 0.5) for (const z of [-91.5, -91]) c.push([x, z, 0.5]); // the run from the wall
  G.map = water.clone(); G.map.needsUpdate = true; return mute(new T.Mesh(flat(c, 0.11), new T.MeshLambertMaterial({ map: G.map, transparent: true, opacity: 0.6, depthWrite: false, color: "#4fb4c8" })), 4);
}
function stream() {
  const o = new T.Group(); G.fall = water.clone(); G.fall.needsUpdate = true; G.fall.wrapS = G.fall.wrapT = T.RepeatWrapping;
  for (const [x, w, k] of [[-194.62, 0.9, 0.85], [-194.55, 0.45, 1.3]]) { const g = new T.PlaneGeometry(w, 7.6), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w * 0.5 + k, u.getY(i) * 1.1); g.rotateY(Math.PI / 2); const m = mute(new T.Mesh(g, new T.MeshLambertMaterial({ map: G.fall, transparent: true, opacity: 0.72, color: k > 1 ? "#e4f8ff" : "#8fd4ea", emissive: "#2a5a6a", depthWrite: false })), 5); m.position.set(x, 3.85, -90.95); o.add(m); }
  return o;
}
function rays() {
  const p = [], c = []; for (let i = 0; i < 7; i++) for (const ax of [0, 1]) { const t = -2.9 + i * 0.95, k0 = 0.05 + h2(i, ax) * 0.05, w = 0.7 + h2(ax + 2, i) * 1.6;
    for (const [u, y] of [[-1, 1], [-1, 0], [1, 0], [-1, 1], [1, 0], [1, 1]]) { const lean = y ? 0 : -1.5, a = t * (y ? 0.95 : 1.1), b = u * w + (h2(i, 7 + ax) - 0.5) * 3, k = y ? k0 : 0; p.push(TREE[0] + (ax ? a : b) + lean, y ? 15 : 0.2, TREE[1] + (ax ? b : a) - lean * 0.4); c.push(k, k * 0.94, k * 0.76); } }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("color", new T.Float32BufferAttribute(c, 3));
  G.rays = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, blending: T.AdditiveBlending }); return mute(new T.Mesh(g, G.rays), 6);
}
const N = 26, M4 = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), ONE = new T.Vector3(1, 1, 1);
function petals() { const m = new T.InstancedMesh(new T.BoxGeometry(0.12, 0.02, 0.09), new T.MeshLambertMaterial({ color: "#ffb8d6", emissive: "#ff8fbc", emissiveIntensity: 0.18 }), N); m.frustumCulled = false; G.petals = m; return mute(m, 0); }

/* --- its light: the hour's own at the hole, blue at night; the crystals; darker rock than the old cave --- */
function light() {
  const day = () => 1 - 0.72 * L_.lamp, on = () => G.k, lamp = (x, y, z, c, i, d, o) => src(V(x, y, z), c, i, d, "cave", o);
  lamp(-188.6, 8.6, -91.4, "#ffe9c4", 60, 15, () => G.k * day()); lamp(-188, 6.4, -92, "#8fb4ff", 26, 13, () => G.k * L_.lamp);
  lamp(-193.6, 2, -94, "#5fd0ff", 16, 9, on); lamp(-182, 2, -95.2, "#b08aff", 14, 9, on); lamp(-185.9, 2, -97.9, "#6fd8ff", 14, 9, on); lamp(-193.6, 1.4, -90.6, "#7fd8e8", 7, 6, on);
  const own = { name: "Le jardin de la grotte", col: "#8fd0e8", dose: 0.35, int: 1, warm: 0, min: 0.55, hem: 0.4 }; LUM.garden = own; LUM0.garden = { ...own };
}
function tick(dt) {
  const p = S.follow ? null : player.position, d = p ? Math.hypot(p.x + 184, p.z + 90) : 99, near = d < 26 && p.y < 6; G.root.visible = d < 70; if (!G.root.visible) return;
  const here = near && inHall(p.x, p.z); G.k += ((near ? 1 : 0) - G.k) * (1 - Math.exp(-dt * 3)); if (G.k < 0.01) G.k = 0;
  if (here) L_.force = "garden"; else if (L_.force === "garden") L_.force = null;
  G.rays.color.setRGB(1 - 0.75 * L_.lamp, 1 - 0.66 * L_.lamp, 1.1 - 0.4 * L_.lamp); const t = REDUCED ? 0 : simT;
  G.map.offset.set(t * 0.006, t * 0.004); G.fall.offset.y = (t * 0.7) % 1;
  if (near) { for (let i = 0; i < N; i++) { const s = 0.35 + h2(i, 2) * 0.3, q = (t * s * 0.16 + h2(i, 1)) % 1, a = h2(i, 4) * 6.28 + q * 2, r = 0.8 + h2(i, 6) * 2.6; E.set(t * s * 2 + i, i, t * s * 1.6); G.petals.setMatrixAt(i, M4.compose(P.set(TREE[0] + Math.cos(a) * r + Math.sin(q * 9 + i) * 0.3, 5 - q * 4.9, TREE[1] + Math.sin(a) * r), Q.setFromEuler(E), ONE)); } G.petals.instanceMatrix.needsUpdate = true; }
}
