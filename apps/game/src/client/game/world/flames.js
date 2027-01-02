import { T } from "../engine/boot.js";
import { add, cam, sh, simT } from "../engine/three-setup.js";
import { tmp2 } from "../engine/labels.js";

/* ---------- fire: Léo's pick of 25/12 (« Flamme et étincelles »). Every flame of the game is drawn here ----------
   A flame is a heap of cubes on the grid of 16 a metre, redrawn FLAME_FPS times a second (the pixel-art way: it jumps, it does not stretch): columns
   tall in the middle, four tones from the heart to the tip, tongues torn off, and sparks of one texel that climb and die. One instanced mesh per
   flame, no light of its own (82-lights.js gives the light, 82-zz-halos.js the halo, both on the flame's middle: `boundingBox`).
   flameAt: the flame alone (fireAt, 40-castle.js, is this). brazierAt: an iron basket on four legs, its coals, two logs, embers at its foot.
   torchAt: a torch on a wall (bracket, shaft, tow head, soot above). All three are used all over the world: the keep, the gates, the pass. */
const FLAME_FPS = 10; // the choice app's « Flamme vive » and « Flamme et étincelles »: ten drawings a second
const FLAME_FAR = 140; // a flame further than this from the camera keeps its last drawing: its cubes (6 to 19 cm) are under a pixel there at 1200 px high (a beacon's, bigger, is drawn from as much further)
let FLAME_GEO;
let FLAME_MAT;
let FLAME_C;
let FLAME_M;
const FLAMES = [];
const fhash = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.3) * 43758.5453; return s - Math.floor(s); };
const q16 = (v) => Math.round(v * 16) / 16;
// s: the size (1 = a flame 0.9 m wide), n: columns across (6 near you, 4 for the beacons of a finale seen from far)
export function flameAt(x, y, z, s = 1, n = 6) {
  const c = Math.max(1, Math.round(((0.9 * s) / n) * 16)) / 16, max = n * n * 14 + 24, im = new T.InstancedMesh(FLAME_GEO, FLAME_MAT, max);
  im.position.set(x, y, z); im.count = 0; im.raycast = () => { /* the pointer goes through */ }; im.userData.flame = { n, c, s, salt: x * 1.7 + z * 0.3, sparks: [], last: -1, max };
  // the flame's own body (not its sparks): where its light's halo sits, and what is tested against the camera's view
  const w = (n * c) / 2; im.boundingBox = new T.Box3(new T.Vector3(-w, 0, -w), new T.Vector3(w, 5 * c, w)); im.boundingSphere = new T.Sphere(new T.Vector3(0, 6 * c, 0), 14 * c);
  FLAMES.push(im); flameDraw(im, 0); return add(im);
}
function flameDraw(im, fr) {
  const F = im.userData.flame, { n, c, s, salt, sparks, max } = F; let i = 0;
  const put = (px, py, pz, cc, sz = c) => { if (i >= max) return; FLAME_M.makeScale(sz, sz, sz).setPosition(px, py, pz); im.setMatrixAt(i, FLAME_M); im.setColorAt(i, cc); i++; };
  // a column's height: tall in the middle, another at every drawing; the tongue leans with a slow sway
  const tops = F.tops ??= new Int8Array(n * n);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const rr = Math.hypot((a + 0.5) / n - 0.5, (b + 0.5) / n - 0.5) * 2; tops[a * n + b] = rr > 1.05 ? 0 : Math.max(1, Math.round((1 - rr * 0.85) * 9 * (0.55 + 0.75 * fhash(a + salt, b, fr)) * (1 + 0.25 * Math.sin(fr * 0.9 + a)))); }
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const top = tops[a * n + b]; if (!top) continue; const rr = Math.hypot((a + 0.5) / n - 0.5, (b + 0.5) / n - 0.5) * 2;
    // only the cubes you can see: from two under the lowest of its four neighbours up (the heart of the heap is never drawn)
    const low = Math.max(0, Math.min(a ? tops[(a - 1) * n + b] : 0, a < n - 1 ? tops[(a + 1) * n + b] : 0, b ? tops[a * n + b - 1] : 0, b < n - 1 ? tops[a * n + b + 1] : 0) - 2);
    for (let h = low; h < top; h++) { const u = h / top, lean = Math.round(Math.sin(fr * 0.6 + salt) * u * 1.2); put((a - n / 2 + 0.5 + lean) * c, (h + 0.5) * c, (b - n / 2 + 0.5) * c, FLAME_C[Math.min(4, Math.floor(u * 2.6 + rr * 1.8))]); }
    if (fhash(a, b + salt, fr + 3) < 0.07) put((a - n / 2 + 0.5) * c, (top + 2 + Math.floor(fhash(fr, a, b) * 3)) * c, (b - n / 2 + 0.5) * c, FLAME_C[2]); // a tongue torn off
  }
  // sparks of one texel: about six a second, they climb 1 to 2 m/s for 0.9 s
  if (fhash(fr, salt, 5) < 0.6) sparks.push([(fhash(fr, 1) - 0.5) * 0.5 * s, 0.8 * s, (fhash(fr, 2) - 0.5) * 0.5 * s, (fhash(fr, 3) - 0.5) * 0.5, 1.2 + fhash(fr, 4), 0.9]);
  for (let q = sparks.length - 1; q >= 0; q--) { const sp = sparks[q]; if (sp[5] <= 0) { sparks.splice(q, 1); continue; } put(q16(sp[0]), q16(sp[1]), q16(sp[2]), FLAME_C[sp[5] > 0.5 ? 1 : 3], 0.0625); }
  im.count = i; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
}
// every frame (90-loop.js): the flames you can see are redrawn when their turn comes
export function flamesTick() {
  const fr = Math.floor(simT * FLAME_FPS);
  for (const im of FLAMES) {
    const F = im.userData.flame; if (F.last === fr || !im.parent) continue;
    let o = im, seen = true; while (o) { if (!o.visible) { seen = false; break; } o = o.parent; } if (!seen) continue;
    if (im.getWorldPosition(tmp2).distanceToSquared(cam.position) > (FLAME_FAR * Math.max(1, F.c / 0.19)) ** 2) continue;
    const gap = Math.min(0.3, (fr - F.last) / FLAME_FPS); for (const q of F.sparks) { q[1] += q[4] * gap; q[0] += q[3] * gap; q[5] -= gap; }
    F.last = fr; flameDraw(im, fr);
  }
}
// an iron basket on four legs over a flagstone: (x, z) its middle, y its foot, s its size (1 = 1.5 m wide, 2 m to the rim). Returns the height
// the flame starts at: fireAt(x, brazierAt(v, x, y, z), z, 1.15 * s)
export function brazierAt(v, x, y, z, s = 1) {
  const IRON = "#2b2b35", b = (ax, ay, az, w, h, d, c, glow = false) => v.box(x + ax * s, y + ay * s, z + az * s, w * s, h * s, d * s, c, glow);
  b(-0.625, 0, -0.625, 1.25, 0.25, 1.25, "#77777f");
  for (const [a, c] of [[-0.5, -0.5], [0.375, -0.5], [-0.5, 0.375], [0.375, 0.375]]) b(a, 0.25, c, 0.125, 1.125, 0.125, IRON);
  b(-0.5625, 0.75, -0.5625, 1.125, 0.0625, 1.125, "#3a3a44"); b(-0.75, 1.375, -0.75, 1.5, 0.125, 1.5, "#3a3a44");
  // the basket's bars: the coals show between them
  for (let a = -0.6875; a < 0.7; a += 0.25) { b(a, 1.5, -0.75, 0.0625, 0.4375, 0.0625, IRON); b(a, 1.5, 0.6875, 0.0625, 0.4375, 0.0625, IRON); b(-0.75, 1.5, a, 0.0625, 0.4375, 0.0625, IRON); b(0.6875, 1.5, a, 0.0625, 0.4375, 0.0625, IRON); }
  b(-0.75, 1.9375, -0.75, 1.5, 0.0625, 0.0625, "#55555f"); b(-0.75, 1.9375, 0.6875, 1.5, 0.0625, 0.0625, "#55555f"); b(-0.75, 1.9375, -0.75, 0.0625, 0.0625, 1.5, "#55555f"); b(0.6875, 1.9375, -0.75, 0.0625, 0.0625, 1.5, "#55555f");
  b(-0.6875, 1.5, -0.6875, 1.375, 0.25, 1.375, "#3a1a12");
  for (let i = 0; i < 14; i++) b(-0.625 + Math.round(fhash(i, 1) * 1.1 * 8) / 8, 1.75, -0.625 + Math.round(fhash(i, 2) * 1.1 * 8) / 8, 0.125, 0.0625, 0.125, i % 3 ? "#e8622a" : "#ffc46b", true);
  b(-0.496, 1.75, -0.121, 0.992, 0.1875, 0.1875, "#3a2416"); b(-0.0625, 1.8125, -0.5, 0.1875, 0.1875, 1, "#3a2416"); // two logs (the first 4 mm off the coals' grid of eighths: its ends and its side lay in the coals' sides)
  for (let i = 0; i < 5; i++) b(-1 + Math.round(fhash(i, 7 + x) * 2 * 8) / 8, 0, 0.7 + Math.round(fhash(i, 8 + z) * 0.5 * 8) / 8, 0.0625, 0.03, 0.0625, "#e8622a", true); // embers fallen at its foot
  return y + 1.8125 * s;
}
// a torch on a wall. (x, y, z): the bracket's middle on the wall's face; out: the way the wall looks ("+z", "-z", "+x", "-x").
// Returns its flame; a small glowing heart sits in the flame's middle (what the halo of its light looks for)
export function torchAt(v, x, y, z, out = "+z", soot = "#55555f") {
  const IRON = "#2b2b35", sx = out === "-z" || out === "-x" ? -1 : 1, alongX = out[1] === "z";
  // l: across the wall, o: out of it
  const b = (l, h, o, w, hh, d, c, glow = false) => { const o0 = sx > 0 ? o : -o - d; return alongX ? v.box(x + l, y + h, z + o0, w, hh, d, c, glow) : v.box(x + o0, y + h, z + l, d, hh, w, c, glow); };
  b(-0.125, -0.25, 0, 0.25, 0.75, 0.0625, IRON); b(-0.0625, 0, 0.0625, 0.125, 0.125, 0.3125, IRON); b(-0.1875, 0.0625, 0.25, 0.375, 0.125, 0.375, "#3a3a44");
  b(-0.0625, -0.5, 0.375, 0.125, 0.5625, 0.125, "#6b4527"); b(-0.125, 0.1875, 0.3125, 0.25, 0.1875, 0.25, "#c9b98a"); b(-0.135, 0.25, 0.3025, 0.27, 0.0625, 0.27, "#8f8262");
  for (const yy of [-0.1875, 0.375]) b(-0.03, yy, 0.0625, 0.0625, 0.0625, 0.02, "#6b6b78");
  for (let i = 0; i < 4; i++) b(-0.25 + i * 0.0625, 1 + i * 0.25, 0, 0.5 - i * 0.125, 0.25, 0.012, sh(soot, 0.7 + i * 0.08)); // soot on the wall above
  b(-0.0625, 0.5, 0.375, 0.125, 0.125, 0.125, "#ffc46b", true);
  const o = 0.4375 * sx; return flameAt(alongX ? x : x + o, y + 0.375, alongX ? z + o : z, 0.42);
}

export function init() {
 // a flame further than this from the camera keeps its last drawing: its cubes (6 to 19 cm) are under a pixel there at 1200 px high (a beacon's, bigger, is drawn from as much further)
FLAME_GEO = new T.BoxGeometry(1, 1, 1);
FLAME_MAT = new T.MeshBasicMaterial();
FLAME_C = ["#fff6d8", "#f5d76e", "#ff9b3d", "#e8622a", "#b3402a"].map((c) => new T.Color(c));
FLAME_M = new T.Matrix4();
}
