import * as T from "three";
import { R, S, cam, scene } from "../engine/three-setup.js";
import { FALL_U } from "../world/weather-fall.js";
import { WXS } from "../world/weather.js";
import { U, on } from "./state.js";
import { cameraUniforms } from "./view.js";

/* ---------- the kingdom upside down, for the water to hold (full tier) ----------
   The scene drawn a second time from under the surface, half the size, only when there is water before you. One plane at a time: the lakes' and the
   moat's (-0.5), or under the rain the paving's, where the puddles are. What is on the other plane reads the same picture, half a metre off: seen from
   where you stand it does not show. A lake behind the houses is not worth a second kingdom: the graphics card is asked, picture after picture, whether
   any of the water shows (the answer comes a picture or two late). Without this family the water walks a ray over the heights instead (above.js), which costs less and shows less. */
const LAKE = -0.5, PAVE = 0.08, CELL = 8, FAR = 150; // FAR: beyond it a surface is a few pixels high
let rt = null, spots = null; const eye = new T.PerspectiveCamera(), FR = new T.Frustum(), M = new T.Matrix4(), BOX = new T.Box3(), A = new T.Vector3(), B = new T.Vector3(), N = new T.Vector4(), Q = new T.Vector4(), PL = new T.Plane(), UP = new T.Vector3(0, 1, 0);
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
// where there is water: the middles of squares of eight metres that hold some
function wet() {
  const { data, width: n } = FALL_U.uTop.value.image, seen = new Set(), s = 512 / n; spots = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (data[(j * n + i) * 2 + 1] === 1) seen.add(Math.floor((i * s) / CELL) * 1000 + Math.floor((j * s) / CELL));
  for (const k of seen) spots.push([Math.floor(k / 1000) * CELL - 256, (k % 1000) * CELL - 256]);
}
function inSight() {
  if (sheet) sheet.visible = false; if (S.room || !FALL_U.uTop.value) return false; if (WXS.wet > 0.05) return true; if (!spots) wet();
  FR.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const near = spots.some(([x, z]) => (x - U.lkO.value.x) ** 2 + (z - U.lkO.value.z) ** 2 < FAR * FAR && FR.intersectsBox(BOX.set(A.set(x, LAKE - 0.1, z), B.set(x + CELL, LAKE + 0.1, z + CELL)))); return near && shows();
}
export function drop() { if (sheet) sheet.visible = false; rt?.dispose(); rt = null; U.lkMir.value = none; U.lkMirOn.value = 0; }
export function mirrorFrame(w, h) {
  U.lkMirOn.value = 0; if (!on("reflets") || !inSight()) return; const y = WXS.wet > 0.05 ? PAVE : LAKE, o = U.lkO.value; if (o.y < y + 0.2) return;
  if (!rt || rt.width !== w >> 1 || rt.height !== h >> 1) { rt?.dispose(); rt = new T.WebGLRenderTarget(w >> 1, h >> 1, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); }
  // the eye put as far under the plane as it is over it, looking up the same way
  A.copy(o); A.y = 2 * y - A.y; const f = B.copy(U.lkZ.value); f.y = -f.y; eye.position.copy(A); eye.up.set(0, 1, 0).applyQuaternion(cam.quaternion); eye.up.y = -eye.up.y; eye.up.negate(); eye.lookAt(A.x + f.x, A.y + f.y, A.z + f.z); eye.updateMatrixWorld(); eye.projectionMatrix.copy(cam.projectionMatrix);
  U.lkMirM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
  // nothing under the surface may show: the near plane is laid on it (Lengyel's oblique clipping)
  PL.setFromNormalAndCoplanarPoint(UP, B.set(0, y + 0.02, 0)).applyMatrix4(eye.matrixWorldInverse); N.set(PL.normal.x, PL.normal.y, PL.normal.z, PL.constant); const p = eye.projectionMatrix.elements;
  Q.set((Math.sign(N.x) + p[8]) / p[0], (Math.sign(N.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); N.multiplyScalar(2 / N.dot(Q)); p[2] = N.x; p[6] = N.y; p[10] = N.z + 1; p[14] = N.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
  const back = [...mirrorHide, sheet].filter((m) => m?.visible); for (const m of back) m.visible = false; const auto = R.shadowMap.autoUpdate, need = R.shadowMap.needsUpdate; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = false;
  U.lkMir.value = none; cameraUniforms(eye, rt.width, rt.height); R.setRenderTarget(rt); R.render(scene, eye); R.setRenderTarget(null); cameraUniforms(cam, w, h); R.shadowMap.autoUpdate = auto; R.shadowMap.needsUpdate = need;
  for (const m of back) m.visible = true; U.lkMir.value = rt.texture; U.lkMirOn.value = 1;
}
// what a wet place at p shows, its surface tilted by n: rgb, and in a 1 when there is a picture to read
export const MIRROR = `uniform sampler2D lkMir; uniform mat4 lkMirM; uniform float lkMirOn;
vec4 lkMirAt(vec3 p, vec3 n, float k) { if (lkMirOn < 0.5) return vec4(0.0); vec4 q = lkMirM * vec4(p, 1.0); vec2 uv = q.xy / q.w; uv += n.xz * k * vec2(1.0, 0.6) * (1.0 - 0.6 * smoothstep(15.0, 80.0, q.w)); if (uv.y < 0.001 || uv.y > 0.999) return vec4(0.0); uv.x = clamp(uv.x, 0.001, 0.999); return vec4(textureLod(lkMir, uv, 0.0).rgb, 1.0); }
`;
