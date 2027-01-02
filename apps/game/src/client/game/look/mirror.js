import * as T from "three";
import { R, S, cam, scene, simT } from "../engine/three-setup.js";
import { FALL_U } from "../world/weather-fall.js";
import { WXS } from "../world/weather.js";
import { atOnce } from "../engine/slices.js";
import { U } from "./state.js";
import { cameraUniforms } from "./view.js";

/* ---------- the kingdom upside down, for the water to hold ----------
   The scene drawn a second time from under the surface, half the size, only when there is water before you. One plane at a time: the lakes' and the
   moat's (-0.5), or under the rain the paving's, where the puddles are. What is on the other plane reads the same picture, half a metre off: seen from
   where you stand it does not show. A lake behind the houses is not worth a second kingdom: the graphics card is asked, picture after picture, whether
   any of the water shows (the answer comes a picture or two late). Without this family the water walks a ray over the heights instead (above.js), which costs less and shows less. */
/** The pool of the room under the well (world/well-room.js says when one is there): another plane, the same mirror. */
export const WELL_MIRROR = { on: false, y: -12.22, cells: [[-4, 8]] };
const LAKE = -0.5, PAVE = 0.08, CELL = 8, FAR = 150; // FAR: beyond it a surface is a few pixels high
let rt = null, spots = null, paved = null; const eye = new T.PerspectiveCamera(), FR = new T.Frustum(), M = new T.Matrix4(), BOX = new T.Box3(), A = new T.Vector3(), B = new T.Vector3(), N = new T.Vector4(), Q = new T.Vector4(), PL = new T.Plane(), UP = new T.Vector3(0, 1, 0);
const none = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); none.needsUpdate = true;
export const mirrorHide = []; // what is not worth drawing twice (the water itself, the tall grass)
export const initMirror = () => { U.lkMir.value = none; };
// the sheet of water as seen squares, drawn last and into nothing: it only counts whether a pixel of it passes in front of the rest
let sheet = null, query = null, waiting = false, seen = true;
function layPlane() {
  const at = [], y = LAKE + 0.03; for (const [x, z] of spots) at.push(x, y, z, x, y, z + CELL, x + CELL, y, z, x + CELL, y, z, x, y, z + CELL, x + CELL, y, z + CELL);
  sheet = new T.Mesh(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(at, 3)), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, fog: false, side: T.DoubleSide }));
  sheet.frustumCulled = false; sheet.renderOrder = 1e4; const gl = R.getContext(); query = gl.createQuery(); let open = false;
  sheet.onBeforeRender = () => { if (!waiting) { gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query); open = true; } };
  sheet.onAfterRender = () => { if (open) { gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); open = false; waiting = true; } }; scene.add(sheet);
}
function shows() {
  if (!sheet) layPlane(); sheet.visible = true; const gl = R.getContext();
  if (waiting && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { seen = !!gl.getQueryParameter(query, gl.QUERY_RESULT); waiting = false; } return seen;
}
// where there is water, and where the rain can leave a puddle: the corners of squares of eight metres that hold some
export function* wet() {
  if (spots || !FALL_U.uTop.value) return;
  const { data, width: n } = FALL_U.uTop.value.image, seen = new Set(), dry = new Set(), s = 512 / n;
  for (let j = 0; j < n; j++, yield) for (let i = 0; i < n; i++) { const k = (j * n + i) * 2, id = Math.floor((i * s) / CELL) * 1000 + Math.floor((j * s) / CELL); if (data[k + 1] === 1) seen.add(id); else if (data[k + 1] < 0.2 && Math.abs(data[k] - 0.08) < 0.2) dry.add(id); }
  spots = []; paved = []; for (const [from, to] of [[seen, spots], [dry, paved]]) for (const k of from) to.push([Math.floor(k / 1000) * CELL - 256, (k % 1000) * CELL - 256]);
}
function inSight() {
  if (sheet) sheet.visible = false; if (S.room || !FALL_U.uTop.value) return false; atOnce(wet());
  FR.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  if (WELL_MIRROR.on) { const y = WELL_MIRROR.y, [x, z] = WELL_MIRROR.cells[0]; return FR.intersectsBox(BOX.set(A.set(x, y - 0.1, z), B.set(x + CELL, y + 0.1, z + CELL))); } if (WXS.wet > 0.05) return true;
  const near = spots.some(([x, z]) => (x - U.lkO.value.x) ** 2 + (z - U.lkO.value.z) ** 2 < FAR * FAR && FR.intersectsBox(BOX.set(A.set(x, LAKE - 0.1, z), B.set(x + CELL, LAKE + 0.1, z + CELL)))); return near && shows();
}
/* What it costs is the things drawn a second time, not their pixels (a mirror four times smaller saves next to nothing). So: only the part of the picture
   where there is water, nothing under forty pixels (measured: under one pixel in a thousand changes, where leaving out what is far would take the mountains
   off the lake), and one picture in two, in turns with the sun's shadows (index.js), which are the same kind of work: the pace stays even. The picture
   kept from the time before is read from where it was taken (lkMirM), so that turning the head does not drag it along; and when you walk, each thing in it
   is looked for where it went: how far it stands is in the picture's a, near things slide more than the mountains do. */
const SMALL = 40, EVERY = 2, WAS = { p: new T.Vector3(), d: new T.Vector3(), y: 0, on: false }; let things = [], round = null, listed = -1e9; const kept = [];
function list() {
  if (simT - listed < EVERY && simT >= listed) return; listed = simT; things = []; const S3 = new T.Sphere(), put = [];
  scene.traverse((o) => { if (!o.isMesh || !o.frustumCulled) return; const g = o.isInstancedMesh ? o : o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); S3.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); things.push(o); put.push(S3.center.x, S3.center.y, S3.center.z, S3.radius); }); round = Float32Array.from(put);
}
function thin(h) { // h: pixels a metre covers at one metre
  list(); kept.length = 0; const { x, y, z } = U.lkO.value; for (let i = 0, k = 0; i < things.length; i++, k += 4) { const r = (round[k + 3] * 2 * h) / (WELL_MIRROR.on ? SMALL / 4 : SMALL); /* (a room: its candles count) */ if ((round[k] - x) ** 2 + (round[k + 1] - y) ** 2 + (round[k + 2] - z) ** 2 > r * r) { kept.push(things[i], things[i].layers.mask); things[i].layers.mask = 0; } }
}
const thick = () => { for (let i = 0; i < kept.length; i += 2) kept[i].layers.mask = kept[i + 1]; };
// the rectangle of the picture that holds every square of water in sight (0..1), with room for the ripples' tilt
const C4 = new T.Vector4(), RECT = [0, 0, 1, 1], EDGE = 0.1;
function rect(cells, y, reach) {
  let a = 1, b = 1, c = 0, d = 0; const m = U.lkMirM.value, o = U.lkO.value;
  for (const [x, z] of cells) { if ((x + CELL / 2 - o.x) ** 2 + (z + CELL / 2 - o.z) ** 2 > reach * reach || !FR.intersectsBox(BOX.set(A.set(x, y - 0.1, z), B.set(x + CELL, y + 0.1, z + CELL)))) continue;
    for (let i = 0; i < 4; i++) { C4.set(x + (i & 1) * CELL, y, z + (i >> 1) * CELL, 1).applyMatrix4(m); if (C4.w < 0.3) return RECT.splice(0, 4, 0, 0, 1, 1); const u = C4.x / C4.w, v = C4.y / C4.w; a = Math.min(a, u); b = Math.min(b, v); c = Math.max(c, u); d = Math.max(d, v); } }
  RECT.splice(0, 4, Math.max(0, a - EDGE), Math.max(0, b - EDGE), Math.min(1, c + EDGE), Math.min(1, d + EDGE));
}
export function drop() { WAS.on = false; if (sheet) sheet.visible = false; rt?.dispose(); rt = null; U.lkMir.value = none; U.lkMirOn.value = 0; }
// turn: false when this picture is the shadows' one. Says whether it drew
export function mirrorFrame(w, h, turn) {
  U.lkMirOn.value = 0; const had = WAS.on; WAS.on = false; if (!inSight()) return false; const y = WELL_MIRROR.on ? WELL_MIRROR.y : WXS.wet > 0.05 ? PAVE : LAKE, o = U.lkO.value; if (o.y < y + 0.2) return false;
  if (!turn && had && rt?.width === w >> 1 && rt.height === h >> 1 && WAS.y === y && WAS.p.distanceToSquared(o) < 1 && WAS.d.dot(U.lkZ.value) > 0.995) { WAS.on = true; U.lkMirOn.value = 2; return false; } // (a camera that jumps cannot wait)
  if (!rt || rt.width !== w >> 1 || rt.height !== h >> 1) { rt?.dispose(); rt = new T.WebGLRenderTarget(w >> 1, h >> 1, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); }
  // the eye put as far under the plane as it is over it, looking up the same way
  A.copy(o); A.y = 2 * y - A.y; const f = B.copy(U.lkZ.value); f.y = -f.y; eye.position.copy(A); eye.up.set(0, 1, 0).applyQuaternion(cam.quaternion); eye.up.y = -eye.up.y; eye.up.negate(); eye.lookAt(A.x + f.x, A.y + f.y, A.z + f.z); eye.updateMatrixWorld(); eye.projectionMatrix.copy(cam.projectionMatrix);
  U.lkMirM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
  rect(WELL_MIRROR.on ? WELL_MIRROR.cells : y === LAKE ? spots : paved.concat(spots), y, FAR); const x0 = Math.floor(RECT[0] * rt.width), y0 = Math.floor(RECT[1] * rt.height), x1 = Math.ceil(RECT[2] * rt.width), y1 = Math.ceil(RECT[3] * rt.height); if (x1 - x0 < 2 || y1 - y0 < 2) return false;
  rt.viewport.set(x0, y0, x1 - x0, y1 - y0); rt.scissor.copy(rt.viewport); rt.scissorTest = true; U.lkMirR.value.set((x0 + 1) / rt.width, (y0 + 1) / rt.height, (x1 - 1) / rt.width, (y1 - 1) / rt.height);
  cameraUniforms(eye, rt.width, rt.height); // (the whole picture's: a pixel keeps its place)
  { const kx = rt.width / (x1 - x0), ky = rt.height / (y1 - y0), cx = 1 - (2 * x0) / rt.width, cy = 1 - (2 * y0) / rt.height; eye.projectionMatrix.premultiply(M.set(kx, 0, 0, kx * cx - 1, 0, ky, 0, ky * cy - 1, 0, 0, 1, 0, 0, 0, 0, 1)); }
  // nothing under the surface may show: the near plane is laid on it (Lengyel's oblique clipping)
  PL.setFromNormalAndCoplanarPoint(UP, B.set(0, y + 0.02, 0)).applyMatrix4(eye.matrixWorldInverse); N.set(PL.normal.x, PL.normal.y, PL.normal.z, PL.constant); const p = eye.projectionMatrix.elements;
  Q.set((Math.sign(N.x) + p[8]) / p[0], (Math.sign(N.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); N.multiplyScalar(2 / N.dot(Q)); p[2] = N.x; p[6] = N.y; p[10] = N.z + 1; p[14] = N.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
  const back = [...mirrorHide, sheet].filter((m) => m?.visible); for (const m of back) m.visible = false; const auto = R.shadowMap.autoUpdate, need = R.shadowMap.needsUpdate; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false;
  U.lkMir.value = none; thin(h / (2 * Math.tan((cam.fov * Math.PI) / 360))); R.setRenderTarget(rt); R.render(scene, eye); thick(); R.setRenderTarget(null); cameraUniforms(cam, w, h); R.shadowMap.autoUpdate = auto; R.shadowMap.needsUpdate = need;
  for (const m of back) m.visible = true; U.lkMir.value = rt.texture; U.lkMirOn.value = 1; WAS.p.copy(o); WAS.d.copy(U.lkZ.value); WAS.y = y; WAS.on = true; return true;
}
// what a wet place at p shows, its surface tilted by n: rgb, and in a 1 when there is a picture to read
export const MIRROR = `uniform sampler2D lkMir; uniform mat4 lkMirM; uniform float lkMirOn; uniform vec4 lkMirR;
vec4 lkMirAt(vec3 p, vec3 n, float k) { if (lkMirOn < 0.5) return vec4(0.0); vec4 q = lkMirM * vec4(p, 1.0); vec2 uv = q.xy / q.w;
  if (lkMirOn > 1.5) { vec3 v = p - lkO; float l = length(v); v.y = -v.y; v /= l; vec4 e = lkMirM * vec4(p + v * 30.0, 1.0); for (int i = 0; i < 2; i++) { float t = lkMetres(textureLod(lkMir, clamp(e.xy / e.w, lkMirR.xy, lkMirR.zw), 0.0).a) - l; e = lkMirM * vec4(p + v * max(t, 0.0), 1.0); } uv = e.xy / e.w; }
  uv += n.xz * k * vec2(1.0, 0.6) * (1.0 - 0.6 * smoothstep(15.0, 80.0, q.w)); if (uv.y < 0.001 || uv.y > 0.999) return vec4(0.0); uv = clamp(uv, lkMirR.xy, lkMirR.zw); return vec4(textureLod(lkMir, uv, 0.0).rgb, 1.0); }
`;
