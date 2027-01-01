import { T } from "../engine/boot.js";
import { UNIT, add } from "../engine/three-setup.js";
import { KEEP } from "./picture.js";

/* ---------- over the keep: a column of light you find from the whole country, and nine great blocks round it, one for each ARCHIVE ----------
   A block burns while its ARCHIVE is awake: they go out one by one as they fall asleep in their rooms, ARCHIVE-9's last, and light up the other way round. */
const RING = 19, HIGH = 47, TALL = 260; // metres: outside the keep's walls (22 x 26), above its crown (41), past the top of any window
const LIT = new T.Color("#ff4757").multiplyScalar(1.7), HIS = new T.Color("#fff3c4").multiplyScalar(1.6), OUT = new T.Color("#1d1d27");
const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), Z = new T.Vector3(), E = new T.Euler(), C = new T.Color();
let B = null;
function build() {
  const light = (w, o) => { const m = new T.Mesh(UNIT, new T.MeshBasicMaterial({ transparent: true, opacity: o, blending: T.AdditiveBlending, depthWrite: false, fog: false })); m.scale.set(w, TALL, w); m.position.set(KEEP[0], TALL / 2, KEEP[1]); m.raycast = () => { /* the pointer goes through */ }; m.userData.o = o; return m; };
  const blocks = new T.InstancedMesh(UNIT, new T.MeshBasicMaterial({ fog: false }), 9); blocks.frustumCulled = false; blocks.raycast = () => { /* the pointer goes through */ };
  const g = new T.Group(); B = { g, blocks, beams: [light(1.6, 0.85), light(4.4, 0.28)], mat: null }; g.add(blocks, ...B.beams); add(g);
}
// grown: how much of it stands (0 to 1); beam: its strength; col: the column's colour; lit(n): is ARCHIVE-n awake, 0 to 1
export function beacon(t, { grown, beam, col, lit }) {
  if (grown <= 0.001) { if (B) B.g.visible = false; return; }
  if (!B) build(); B.g.visible = true;
  for (const m of B.beams) { m.material.opacity = m.userData.o * beam; m.material.color.setRGB(...col); m.visible = beam > 0.01; m.scale.y = TALL * grown; m.position.y = (TALL * grown) / 2; }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + t * 0.12, n = i + 1, k = lit(n), big = (n === 9 ? 5 : 3.6) * grown;
    P.set(KEEP[0] + Math.cos(a) * RING, HIGH + (1 - grown) * 26 + Math.sin(t * 0.9 + i * 0.7) * 0.8 - (1 - k) * 3, KEEP[1] + Math.sin(a) * RING); Q.setFromEuler(E.set(0, -a, 0)); Z.setScalar(Math.max(0.01, big));
    B.blocks.setMatrixAt(i, M.compose(P, Q, Z)); B.blocks.setColorAt(i, C.copy(OUT).lerp(n === 9 ? HIS : LIT, k));
  }
  B.blocks.instanceMatrix.needsUpdate = true; B.blocks.instanceColor.needsUpdate = true;
}
