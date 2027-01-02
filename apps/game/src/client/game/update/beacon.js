import { T } from "../engine/boot.js";
import { UNIT, Vox, add } from "../engine/three-setup.js";
import { keep } from "../world/castle.js";
import { borrow, calm, glows, shaft, shaftSet, showMat, through } from "../world/show-light.js";
import { FAR } from "../world/show-voxels.js";
import { KEEP } from "./picture.js";

/* ---------- over the keep: a shaft of light you find from the whole country, and nine great lanterns round it, one for each ARCHIVE ----------
   Each carries its number, and burns while its ARCHIVE is awake: they go out one by one as they fall asleep in their rooms, ARCHIVE-9's last and largest,
   and light up the other way round. */
const RING = 19, HIGH = 47, TALL = 260; // metres: outside the keep's walls (22 x 26), above its crown (41), past the top of any window
const TIME = { value: 0 };
const DIGITS = [["##", ".#", ".#", ".#", ".#"], ["###", "..#", "###", "#..", "###"], ["###", "..#", ".##", "..#", "###"], ["#.#", "#.#", "###", "..#", "..#"], ["###", "#..", "###", "..#", "###"], ["###", "#..", "###", "#.#", "###"], ["###", "..#", ".#.", ".#.", ".#."], ["###", "#.#", "###", "#.#", "###"], ["###", "#.#", "###", "..#", "###"]];
let LIT, HIS, OUT, INK, DIM, HALO, GOLD, M, N, Q, P, Z, E, C, A, B_, SUN, B = null;
// what shines by itself, each in its own colour. uGlass: a pane, grained at 16 texels a metre, white-hot where the flame is and dark along its leads
const pane = (glass) => showMat({ uniforms: { uT: TIME, uGlass: { value: glass } }, vertexShader: "varying vec3 c, q, n; varying float vD, s; void main() { c = instanceColor; q = position; n = normal; s = float(gl_InstanceID); vec4 v = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); vD = length(v.xyz); gl_Position = projectionMatrix * v; }",
  fragmentShader: `uniform float uT, uGlass; varying vec3 c, q, n; varying float vD, s; float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() { vec3 o = c; if (uGlass > 0.5) { vec2 u = abs(n.x) > 0.5 ? q.zy : q.xy, g = floor(u * vec2(40.0, 48.0)), e = (g + 0.5) / vec2(40.0, 48.0); float k = max(c.r, c.g), sway = sin(uT * 5.0 + s * 2.1) * 0.03, d = length(vec2((e.x - sway * (e.y + 0.5)) * 1.5, e.y + 0.14)), lead = step(0.47, abs(e.x)) + step(0.475, abs(e.y));
    o = c * (0.42 + 0.9 * exp(-d * d * 9.0)) * (0.86 + 0.28 * h(g + s)) + vec3(1.3, 0.8, 0.35) * exp(-d * d * 34.0) * smoothstep(0.3, 1.2, k); o = mix(o, c * 0.1, min(1.0, lead)); }
  gl_FragColor = vec4(o, 1.0); ${FAR} }` });
// the iron of one, 4 m across its roof, on a grid of an eighth; its middle is its light's
function cage() {
  const v = new Vox(), iron = "#2b2b36", edge = "#454554", gold = "#e0a63c", pale = "#f7dd86", sq = (w, y, h, c) => v.box(-w / 2, y, -w / 2, w, h, w, c); v.auto = false;
  sq(1, -2.5, 0.25, gold); sq(0.5, -2.875, 0.375, gold); sq(0.25, -3.25, 0.375, pale); sq(2, -2.25, 0.25, iron); sq(3.25, -2, 0.25, gold); sq(3, -1.75, 0.25, iron);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    v.box(x * 1.3125 - 0.1875, -1.5, z * 1.3125 - 0.1875, 0.375, 3, 0.375, iron); for (const y of [-1.5, 1.125]) v.box(x * 1.3125 - 0.25, y, z * 1.3125 - 0.25, 0.5, 0.375, 0.5, gold);
    v.box(x * 1.875 - 0.1875, 1.625, z * 1.875 - 0.1875, 0.375, 0.5, 0.375, gold).box(x * 1.875 - 0.125, 2.125, z * 1.875 - 0.125, 0.25, 0.25, 0.25, pale);
  }
  // the bars that hold the panes, top and bottom
  for (const y of [-1.5, 1.25]) for (const s of [-1, 1]) v.box(-1.125, y, s * 1.3125 - 0.0625, 2.25, 0.25, 0.125, edge).box(s * 1.3125 - 0.0625, y, -1.125, 0.125, 0.25, 2.25, edge);
  sq(3.25, 1.5, 0.125, gold); sq(4, 1.625, 0.25, iron); sq(3.25, 1.875, 0.375, edge); sq(3.375, 2.25, 0.125, gold); sq(2.25, 2.25, 0.5, iron); sq(1.25, 2.75, 0.5, edge); sq(1.375, 3.25, 0.125, gold); sq(0.5, 3.375, 0.25, iron);
  // the ring on top
  for (const s of [-1, 1]) v.box(s * 0.4375 - 0.0625, 3.75, -0.0625, 0.125, 0.5, 0.125, pale); for (const y of [3.625, 4.25]) v.box(-0.375, y, -0.0625, 0.75, 0.125, 0.125, pale);
  return v.build(false);
}
function build() {
  LIT = new T.Color(1.6, 0.13, 0.19); HIS = new T.Color(2.1, 0.95, 0.2); OUT = new T.Color("#1b1b26"); INK = new T.Color(3.4, 3.1, 2.6); DIM = new T.Color("#3c3c4a"); HALO = new T.Color("#ff3b4e"); GOLD = new T.Color("#ffb648");
  M = new T.Matrix4(); N = new T.Matrix4(); Q = new T.Quaternion(); P = new T.Vector3(); Z = new T.Vector3(); E = new T.Euler(); C = new T.Color(); A = new T.Vector3(); B_ = new T.Vector3(); SUN = new T.Color();
  const g = new T.Group(), many = (geo, mat, n) => { const m = through(new T.InstancedMesh(geo, mat, n)); g.add(m); return m; }, model = cage(), iron = [], solid = pane(0), glass = pane(1); model.updateMatrixWorld(true);
  model.traverse((m) => { if (m.isMesh) iron.push(many(m.geometry, m.material, 9)); });
  // its light, then its number on the four panes, a cube for each of its points
  const core = many(UNIT, glass, 9), dots = [];
  DIGITS.forEach((rows, n) => { for (let s = 0; s < 4; s++) rows.forEach((l, j) => [...l].forEach((c, i) => c === "#" && dots.push([n, s, (i + 0.5 - l.length / 2) * 0.375, (2 - j) * 0.375]))); });
  B = { g, iron, core, dots, glyph: many(UNIT, solid, dots.length), halo: glows(9), shaft: shaft() }; add(g);
}
const box = (m, i, base, x, y, z, w, h, d) => m.setMatrixAt(i, N.copy(base).multiply(M.makeScale(w, h, d).setPosition(x, y, z)));
// grown: how much of it stands (0 to 1); beam: its strength; col: the shaft's colour; lit(n): is ARCHIVE-n awake, 0 to 1
export function beacon(t, { grown, beam, col, lit }) {
  if (grown <= 0.001) { if (B?.g.visible) { B.g.visible = B.halo.m.visible = B.shaft.visible = false; B.light.back(); B.light = null; } return; }
  if (!B) build(); B.g.visible = B.halo.m.visible = true; B.light ??= borrow(2); TIME.value = calm() ? 0 : t % 1000; let on = 0; for (let n = 1; n <= 9; n++) on += lit(n) / 9;
  // what they shed on the keep's roofs and the court, half in front, half behind; the shaft's own colour when it is strong
  for (const s of [0, 1]) B.light.set(s, KEEP[0], HIGH - 3, KEEP[1] + (s ? -16 : 16), C.copy(HALO).lerp(GOLD, 0.45 + 0.3 * lit(9)), on * grown * 150, 75, 1.1);
  B.shaft.userData.u.col.value.copy(SUN.setRGB(...col)); shaftSet(B.shaft, A.set(KEEP[0], keep.h + 0.3, KEEP[1]), B_.set(KEEP[0], keep.h + (TALL - keep.h) * grown, KEEP[1]), 4.2, beam * 0.8, t, 90);
  const stands = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + t * 0.12, n = i + 1, k = lit(n), big = (n === 9 ? 1.5 : 1.05) * grown, y = HIGH + (1 - grown) * 26 + Math.sin(t * 0.9 + i * 0.7) * 0.8 - (1 - k) * 3;
    P.set(KEEP[0] + Math.cos(a) * RING, y, KEEP[1] + Math.sin(a) * RING); Q.setFromEuler(E.set(0, Math.PI / 2 - a, 0)); const at = (stands[i] = new T.Matrix4().compose(P, Q, Z.setScalar(Math.max(0.01, big))));
    for (const m of B.iron) m.setMatrixAt(i, at); const his = n === 9, beat = calm() ? 1 : 1 + Math.sin(t * 2.3 + i * 1.9) * 0.08;
    box(B.core, i, at, 0, 0, 0, 2.5, 3, 2.5); B.core.setColorAt(i, C.copy(OUT).lerp(his ? HIS : LIT, k * beat)); B.halo.set(i, P.x, y, P.z, 13 * big, his ? GOLD : HALO, k * 0.42 * beat);
  }
  B.dots.forEach(([n, s, x, y], i) => { const o = 1.28, [px, pz, w, d] = s === 0 ? [x, o, 0.375, 0.1] : s === 1 ? [-x, -o, 0.375, 0.1] : s === 2 ? [o, -x, 0.1, 0.375] : [-o, x, 0.1, 0.375]; box(B.glyph, i, stands[n], px, y, pz, w, 0.375, d); B.glyph.setColorAt(i, C.copy(DIM).lerp(INK, lit(n + 1))); });
  for (const m of [...B.iron, B.core, B.glyph]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } B.halo.done();
}
