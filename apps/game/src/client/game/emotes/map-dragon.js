import { T } from "../engine/boot.js";
import { SUN_DIR } from "../engine/three-setup.js";
import { ZM_T } from "../sound/audio.js";
import { pC, pK } from "./premium.js";
import { zmGy } from "./zone.js";
import { DRG_GAP, DRG_N, DRG_R, DRG_SHADE, MAP_V, drgAt, drgBuild, drgDraw, mapInst, mapMat, set_drgBuild, set_drgDraw } from "./map.js";

/* ---------- the Dragon's body, redrawn (Léo, 28/12: « gros blocs ») ----------
   It was 68 blocks of 6 to 9 m. Same length (165 m), same lap, same mouth for the fire (drgAt, drgFire: 85-emotes4-map.js), now in blocks of
   0.5 to 3 m, which is 4 to 20 points of the wide shot at the 100 to 200 m it is seen from:
   - the body: a ring every 2.5 m (66 of them), thin at the neck, deep at the chest, down to the tail; each ring a core, a darker back plate, a pale
     belly scale, a flank scale on one side then the other, a spike on one ring in two (taller over the shoulders);
   - the head: a skull, a snout in two steps, nostrils, brows, eyes with a slit, two horns in three lengths and two short ones, cheek frills, teeth
     on both jaws, a tongue; the lower jaw drops when it breathes (s.jaw, as before);
   - each wing: nine panels from the shoulder to the tip, each bent a little more and a little later than the one before (the wing curls as it
     beats), a bone along the leading edge, four fingers that run past the skin's edge with a claw, a claw at the wrist;
   - four legs folded under it with their claws, a tail that ends in a spade.
   One instanced mesh, as before: one draw call. */
const DRG2 = { gap: 2.5, rings: 66, n: 0 };

export function init() {
{
  const LEN = DRG_N * DRG_GAP, st = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  // how wide it is u of the way from head to tail
  const wide = (u) => (u < 0.17 ? 4.2 + 4.8 * st(0.05, 0.17, u) : 0.9 + 8.1 * ((1 - u) / 0.83) ** 0.9);
  const RED = ["#c8283a", "#b52235", "#9a1a2a"], DARK = "#7a1222", SKIN = ["#8a1626", "#7a1222"], BELLY = ["#f5b46e", "#e89f5c"], GOLD = "#f5d76e", BONE = "#d6303f", HOT = "#ff4757", CREAM = "#fff1c9", INK = "#16161c";
  const WING = [[7, 16], [7, 17], [7, 17], [7, 16], [7, 15], [7, 13.5], [6.5, 11.5], [6, 9], [5, 6]]; // each panel: its length along the wing, its depth
  // every block, in one fixed order: at the build it gives its colour, at each frame its place. F: the frame it is laid in ([x, y, z, heading], sizes × big)
  function parts(s, t, T_, emit) {
    const big = 1 - pK(t, T_.away + 2, T_.dur - 0.3); let F = null, c = 1, n = 0;
    const at = (back) => { F = drgAt(t, back, T_); c = Math.cos(F[3]); n = Math.sin(F[3]); };
    // lx to its right, ly up, lz ahead; rz: tilted about its length (a wing's panel)
    const B = (lx, ly, lz, sx, sy, sz, col, rz = 0) => emit(F[0] + (c * lx + n * lz) * big, F[1] + ly * big, F[2] + (-n * lx + c * lz) * big, F[3], rz, sx * big, sy * big, sz * big, col);
    // the head
    at(0); s.head[0] = F[0]; s.head[1] = F[1]; s.head[2] = F[2]; s.head[3] = F[3]; const d = 2.6 * s.jaw;
    B(0, 0.4, -1, 8, 6, 8, HOT); B(0, 3.6, -1.5, 5, 0.8, 6, BONE); B(0, -0.2, 5.5, 6.4, 4.2, 5, HOT); B(0, -0.5, 9.2, 5, 3.2, 3, BONE); B(0, 1.3, 10, 3.2, 0.8, 1.6, RED[0]);
    B(0, -3.4 - d, 4.2, 5.6, 1.5, 9.6, RED[1]); B(0, -3.3 - d * 0.6, -1.6, 6.2, 2.2, 3.4, RED[2]); B(0, -2.5 - d, 5.5, 2, 0.4, 7, "#ff7a1a");
    for (const sg of [-1, 1]) {
      B(sg * 1.1, 1.5, 10.6, 0.7, 0.5, 0.7, INK); B(sg * 3.1, 2.6, 1.6, 2.4, 1.2, 4, RED[2]); B(sg * 4.05, 1.5, 1.8, 0.5, 1.4, 2.2, CREAM); B(sg * 4.25, 1.5, 1.8, 0.4, 1.4, 0.6, INK);
      B(sg * 2.6, 4.4, -3.5, 1.6, 1.6, 4, GOLD); B(sg * 3, 5.6, -6.8, 1.3, 1.3, 3.6, GOLD); B(sg * 3.3, 6.6, -9.6, 0.9, 0.9, 2.6, CREAM); B(sg * 3.9, 2.2, -4.6, 1, 1, 3.4, GOLD);
      B(sg * 4.3, -0.4, -2.6, 0.6, 3.4, 3.4, DARK); B(sg * 1.6, -2.6, 10.3, 0.6, 1.3, 0.6, CREAM);
      for (let i = 0; i < 5; i++) B(sg * 2.6, -2.7, 4 + i * 1.3, 0.5, 0.9, 0.6, CREAM);
      for (let i = 0; i < 4; i++) B(sg * 2.3, -2.4 - d, 4.6 + i * 1.3, 0.45, 0.8, 0.55, CREAM);
    }
    // the body's rings
    for (let j = 0; j < DRG2.rings; j++) {
      const back = 6 + j * DRG2.gap, u = back / LEN, w = wide(u), h = w * 0.8, side = j % 2 ? 1 : -1; at(back);
      B(0, 0, 0, w, h, 2.7, RED[j % 3]); B(0, h * 0.5, 0, w * 0.62, w * 0.16, 2.3, RED[2]); B(0, -h * 0.5, 0, w * 0.66, w * 0.14, 2.5, BELLY[j % 2]);
      B(side * w * 0.5, h * 0.08, 0, 0.5, h * 0.42, 1.7, DARK);
      if (j % 2 === 0) B(0, h * 0.58 + w * 0.16, -0.3, 0.55, (0.24 + 0.2 * st(0.3, 0.14, Math.abs(u - 0.17))) * w + 0.6, 1.3, GOLD);
    }
    // the legs, folded: a thigh, a shin drawn back, three claws
    for (const back of [34, 82]) { const w = wide(back / LEN); at(back); for (const sg of [-1, 1]) { B(sg * w * 0.5, -w * 0.26, 0, 2.2, 3.2, 4.6, RED[1]); B(sg * (w * 0.5 + 0.3), -w * 0.26 - 2.3, -2.4, 1.5, 1.8, 3.6, RED[2]); for (let i = -1; i < 2; i++) B(sg * (w * 0.5 + 0.3) + i * 0.6, -w * 0.26 - 3.2, -4.6, 0.4, 0.5, 1.5, GOLD); } }
    // the tail's spade
    at(LEN); B(0, 0, -1.5, 4.5, 0.7, 3, RED[1]); B(0, 0, -4.5, 7.5, 0.7, 3, RED[0]); B(0, 0, -7.5, 4.5, 0.7, 3, RED[1]); B(0, 0, -10, 1.6, 0.7, 2.2, GOLD);
    // the wings, hinged over the shoulders
    at(28); const w0 = wide(28 / LEN);
    for (const sg of [-1, 1]) {
      let ox = w0 * 0.5 - 0.5, oy = 2;
      WING.forEach(([len, deep], k) => {
        const b = 0.1 + Math.sin(t * 4.8 - 0.26 * k) * (0.3 + 0.085 * k), cb = Math.cos(b), sb = Math.sin(b), cx = ox + (cb * len) / 2, cy = oy + (sb * len) / 2, lead = 4 - k * 0.9, rz = sg * b, fin = k === 2 || k === 4 || k === 6 || k === 8;
        B(sg * cx, cy, lead - deep / 2 + 1, len + 0.1, 0.45, deep - 2, SKIN[k % 2], rz); B(sg * cx, cy + 0.3, lead, len + 0.1, k < 3 ? 2 : 1.3, k < 3 ? 2.2 : 1.5, BONE, rz);
        if (fin) { const ex = ox + cb * len, ey = oy + sb * len; B(sg * ex, ey + 0.2, lead - deep / 2 - 0.6, 0.9, 0.9, deep + 1.2, RED[0], rz); B(sg * ex, ey + 0.2, lead - deep - 1.9, 0.6, 0.6, 1.6, GOLD, rz); }
        if (k === 2) B(sg * (ox + cb * len), oy + sb * len + 0.6, lead + 2.2, 1, 1, 2.8, GOLD, rz);
        ox += cb * len; oy += sb * len;
      });
    }
  }
  set_drgBuild(function (s) {
    s.head = [0, 200, -DRG_R, 0]; s.jaw = 0; s.fa = 0; const cols = [], T_ = ZM_T.dragon;
    parts(s, 0, T_, (x, y, z, a, b, sx, sy, sz, col) => cols.push(col));
    DRG2.n = cols.length; s.body = mapInst(s, cols.length, new T.MeshBasicMaterial({ fog: false })); cols.forEach((col, i) => s.body.setColorAt(i, pC(col)));
    s.shade = new T.InstancedMesh(DRG_SHADE, new T.MeshBasicMaterial({ color: "#05060c", transparent: true, opacity: 0.32, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }), 9); s.shade.frustumCulled = false; s.shade.raycast = () => {}; s.g.add(s.shade);
  });
  set_drgDraw(function (s, t, T_) {
    const M = s.body.instanceMatrix.array, H = s.shade.instanceMatrix.array, big = 1 - pK(t, T_.away + 2, T_.dur - 0.3), sd = MAP_V.copy(SUN_DIR).normalize(); let i = 0, nh = 0;
    parts(s, t, T_, (x, y, z, a, b, sx, sy, sz) => mapMat(M, i++ * 16, x, y, z, a, b, sx, sy, sz));
    // its shadow, as before: where the sun's ray through it meets the ground, eight along the body and a wide one under the wings
    for (let k = 0; k < 9; k++) { const back = k === 8 ? 28 : 6 + k * 21, p = drgAt(t, back, T_), q = sd.y > 0.05 ? p[1] / sd.y : 0, x = p[0] - sd.x * q, z = p[2] - sd.z * q, r = (k === 8 ? 17 : wide(back / LEN) * 1.1) * big, o = nh * 16; H[o] = r; H[o + 5] = 1; H[o + 10] = r; H[o + 12] = x; H[o + 13] = zmGy(x, z) + 0.2; H[o + 14] = z; H[o + 15] = 1; nh++; }
    s.body.instanceMatrix.needsUpdate = true; s.shade.count = nh; s.shade.instanceMatrix.needsUpdate = true; s.body.visible = s.shade.visible = t >= T_.come - 1;
  });
}
}
