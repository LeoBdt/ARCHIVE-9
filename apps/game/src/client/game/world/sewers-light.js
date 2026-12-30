import * as T from "three";
import { V } from "../engine/boot.js";
import { pixTex, simT, sun } from "../engine/three-setup.js";
import { L_, LUM, LUM0, src } from "./lights.js";
import { WXS } from "./weather.js";
import { ST } from "../look/families.js";
import { SEW } from "./sewers-hook.js";
import { LAMPS_AT } from "./sewers-build.js";
import { FL, HEAP, HOLE, ROOMS, WL, wet } from "./sewers-plan.js";
import { current, drawn, floats, scum } from "./sewers-current.js";

/* ---------- the light of the new sewers, and their water ----------
   Three lights and no more: the day (or the moon) that falls through the grate on the heap, the amber of the lanterns, and the mushrooms, where no
   lantern hangs. The water gives none: it is thick, and only takes. Every lamp belongs to the place (b), so none is ever lit, nor counted, while you are in the town: the game's twelve real lights stay there. */
export function sewerLights(b) {
  const own = { col: "#86b8e8", dose: 0.5, int: 1, warm: 0, haze: 0.7, min: 0.22, hem: 0.13 }; Object.assign(LUM.sewers, own); Object.assign(LUM0.sewers, own);
  const amber = (x, y, z, i = 24, d = 15) => { const s = src(V(x, y, z), "#ff9a4a", i, d, "sewers", "always", b); s.fl = 0.5; return s; }, teal = (x, y, z, i, d) => src(V(x, y, z), "#2fe0b4", i, d, "sewers", "always", b);
  for (const [k, list] of Object.entries(LAMPS_AT)) for (const [x, y, z, ox, oz] of list) amber(x + ox * 0.95, y, z + oz * 0.95, k === "well" ? 16 : 26, k === "hall" ? 17 : 12);
  for (const [x, y, z, i, d] of [[62.9, -12.9, -7.6, 9, 8], [101, -12.9, -7.6, 9, 8], [57.5, -12.6, 2.6, 10, 8], [59.6, -12.6, -5, 8, 7], [91.8, -12.8, -19, 8, 7], [87.8, -12.8, -28.4, 8, 7], [90, -12.6, -44, 14, 10], [84.4, -12.6, -44.6, 7, 6], [100.6, -12.9, 21, 7, 7]]) teal(x, y, z, i, d);
  amber(64.6, -9.4, 3.4, 14, 9); // (a lantern's worth on the side of the waterfall)
  // the shaft: a pale light under the grate, the sky's by day and the moon's at night
  src(V(HEAP[0], -8.5, HEAP[1]), "#e8f0dc", 60, 16, "sewers", () => (1 - L_.lamp) * (0.45 + 0.55 * WXS.cur.dk), b); src(V(HEAP[0], -9.5, HEAP[1]), "#7fa6ff", 26, 15, "sewers", () => L_.lamp, b);
}

/* --- the shaft one sees: four sheets that lean with the sun, cut in quarters of a metre, where dust drifts --- */
const beamU = { t: { value: 0 }, lean: { value: new T.Vector2() }, col: { value: new T.Color() }, k: { value: 0 }, lin: { value: 0 } };
export function beam() {
  const p = [], n = 9, [x0, z0, x1, z1] = HOLE; for (let i = 0; i < n; i++) for (const ax of [0, 1]) { const t = (i + 0.5) / n, a = ax ? [x0 + (x1 - x0) * t, z0] : [x0, z0 + (z1 - z0) * t], b = ax ? [a[0], z1] : [x1, a[1]]; for (const [q, y] of [[a, 1], [a, 0], [b, 0], [a, 1], [b, 0], [b, 1]]) p.push(q[0], y, q[1]); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  const m = new T.ShaderMaterial({ uniforms: beamU, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: `uniform vec2 lean; varying vec3 vP; varying float vH; void main() { vH = position.y; vec3 p = vec3(position.x, mix(${(FL + 0.1).toFixed(1)}, 0.0, position.y), position.z); p.xz += lean * (1.0 - position.y); vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float t, k, lin; uniform vec2 lean; uniform vec3 col; varying vec3 vP; varying float vH; float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
      void main() { vec2 q = floor((vP.xz - lean * (1.0 - vH)) * 4.0) / 4.0; float y = floor(vP.y * 4.0) / 4.0; float bars = 0.55 + 0.45 * step(0.3, fract((q.x + q.y * 0.0) * 2.0 + 0.25)), d = n(vec2(q.x * 0.9 + q.y * 0.7, y * 0.35 + t * 0.12)) * 0.7 + 0.45;
        float a = k * bars * d * smoothstep(0.0, 0.16, vH) * (0.35 + 0.65 * vH); vec3 c = col * a; if (lin > 0.5) c = pow(c, vec3(1.5)); gl_FragColor = vec4(c, 1.0); }` });
  m.userData.own = true; const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; o.raycast = () => { /* the pointer goes through */ }; return o;
}
const D = new T.Vector3();
export function beamTick() {
  D.copy(sun.position).sub(sun.target.position).normalize(); const full = ST.tier === "complet", up = Math.max(0.35, D.y); beamU.t.value = simT; beamU.lin.value = full ? 1 : 0;
  beamU.lean.value.set(-D.x, -D.z).multiplyScalar(-FL / up).clampLength(0, 9); const day = 1 - L_.lamp; beamU.col.value.set("#8fb4ff").lerp(D_.copy(sun.color), day); beamU.k.value = (full ? 0.085 : 0.075) * (0.55 + 0.45 * WXS.cur.dk) * (0.5 + 0.5 * day);
}
const D_ = new T.Color();

/* --- the water: thick, the colour of strong tea and silt, with its streaks, its scum and a little ink. The game's own way first; the look draws it finer --- */
// how far the bank is, corner by corner (0 on it, 1 at two metres), so that silt and scum can gather there; the current and the scum, corner by corner too
function sheet() {
  const p = [], n = [], uv = [], sh = [], cu = [], [x0, , x1, z1] = ROOMS.hall, near = new Map(), runs = new Map();
  const run = (x, z) => { const k = x * 1e4 + z; let r = runs.get(k); if (r) return r; let a = 0, b = 0, c = 0; for (const [i, j] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) if (floats(x + i, z + j)) { const q = current(x + i, z + j); a += q[0]; b += q[1]; c++; } c = c || 1; runs.set(k, (r = [a / c, b / c, scum(x, z, far(x, z))])); return r; };
  const far = (x, z) => { const k = x * 1e4 + z; let d = near.get(k); if (d !== undefined) return d; d = 2; for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) if (!wet(x + i * 0.5 + 0.25, z + j * 0.5 + 0.25)) d = Math.min(d, Math.hypot(Math.max(i, -i - 1) * 0.5, Math.max(j, -j - 1) * 0.5)); near.set(k, (d /= 2)); return d; };
  for (let z = -46; z < z1; z += 0.5) for (let x = x0 - 1; x < x1; x += 0.5) if (drawn(x + 0.25, z + 0.25)) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { const X = x + a / 2, Z = z + b / 2; p.push(X, WL, Z); n.push(0, 1, 0); uv.push(X / 8, Z / 8); sh.push(z < -38 ? 0.5 : far(X, Z)); cu.push(...run(X, Z)); }
  const g = new T.BufferGeometry(); for (const [k, a, s] of [["position", p, 3], ["normal", n, 3], ["uv", uv, 2], ["shore", sh, 1], ["cur", cu, 3]]) g.setAttribute(k, new T.Float32BufferAttribute(a, s)); return g;
}
let flow = null;
function waterMat() {
  // a drawing of streaks, mostly silt, carried by the current: two copies that take turns, so that it can follow any bend
  flow = pixTex(64, 64, (c) => { c.fillStyle = "#5f6138"; c.fillRect(0, 0, 64, 64); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 150; i++) { c.fillStyle = ["#525430", "#6c6d40", "#484a2e", "#5b5d37", "#7a7a4c"][i % 5]; const x = Math.floor(r() * 64), y = Math.floor(r() * 64), l = 3 + Math.floor(r() * 6); c.fillRect(x, y, l, 2); c.fillRect(x - 64, y, l, 2); } }); flow.wrapS = flow.wrapT = T.RepeatWrapping;
  const m = new T.MeshLambertMaterial({ map: flow, emissive: "#ffffff", emissiveMap: flow, emissiveIntensity: 0.05 }), time = { value: 0 }; m.userData.time = time;
  m.onBeforeCompile = (s) => { s.uniforms.sewT = time; s.vertexShader = "attribute float shore; attribute vec3 cur; varying float vShore; varying vec3 vCur;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vShore = shore; vCur = cur;");
    s.fragmentShader = "varying float vShore; varying vec3 vCur; uniform float sewT; float swH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n" + s.fragmentShader.replace("#include <map_fragment>", `/*sewer*/ { float a = fract(sewT * 0.2), b = fract(sewT * 0.2 + 0.5); vec2 go = vCur.xy * 0.6; vec3 one = texture2D(map, vMapUv - go * (a - 0.5)).rgb, two = texture2D(map, vMapUv + 0.37 - go * (b - 0.5)).rgb; diffuseColor.rgb *= mix(one, two, abs(1.0 - 2.0 * a));
      vec2 q = floor(vMapUv * 48.0); float h = swH(q) * 0.5 + swH(floor(q / 3.0) + floor(sewT * 0.5)) * 0.5; if (h < vCur.z * 0.9 - 0.12 || vShore < 0.05 + 0.05 * swH(floor(q / 2.0))) diffuseColor.rgb = vec3(0.50, 0.44, 0.29); } /*sewer*/`); };
  return m;
}
export function water() {
  const o = new T.Mesh(sheet(), SEW.water); o.receiveShadow = true; o.raycast = () => { /* the pointer goes through */ }; return o;
}

/* --- falling water: the great fall from the moat, the trickle of the Tri's pipe. Strands of a drawing that slides down --- */
let fall = null;
function fallMat() {
  fall = pixTex(64, 128, (c) => { c.fillStyle = "#6b6038"; c.fillRect(0, 0, 64, 128); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 190; i++) { c.fillStyle = ["#544b2c", "#8a7d4e", "#b8ab7c", "#e4dab6"][i % 7 > 3 ? i % 3 : i % 4]; const x = Math.floor(r() * 64), y = Math.floor(r() * 128), l = 8 + Math.floor(r() * 40); c.fillRect(x, y, 1 + (i % 5 === 0), l); c.fillRect(x, y - 128, 1 + (i % 5 === 0), l); } }); fall.wrapS = fall.wrapT = T.RepeatWrapping;
  const m = new T.MeshLambertMaterial({ map: fall, emissive: "#ffffff", emissiveMap: fall, emissiveIntensity: 0.08, side: T.DoubleSide }); return m;
}
export function falls() {
  const p = [], n = [], u = [];
  const quad = (a, b, top, low) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = a[0] * 0.37 + a[1] * 0.21, N = [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L]; for (const [q, y, s] of [[a, low, 0], [b, low, L], [b, top, L], [a, low, 0], [b, top, L], [a, top, 0]]) { p.push(q[0], y, q[1]); n.push(...N); u.push(k + s / 4, y / 8 + k); } };
  for (let z = -3.75, i = 0; z < 1.7; i++) { const w = 0.35 + ((i * 7) % 5) * 0.12, e = Math.min(1.75, z + w), x = 62.75 + ((i * 3) % 4) * 0.12; quad([x, e], [x, z], -4.6, WL); quad([x - 0.25, z], [x, z], -4.6, WL); quad([62.3, e], [62.3, z], -4.6, WL); z = e; } // the great fall
  for (const x of [63.2, 63.32]) quad([x, 22.5], [x, 21.4], -5.6, WL);
  const g = new T.BufferGeometry(); for (const [k, a, s] of [["position", p, 3], ["normal", n, 3], ["uv", u, 2]]) g.setAttribute(k, new T.Float32BufferAttribute(a, s)); const o = new T.Mesh(g, SEW.fall); o.receiveShadow = true; o.raycast = () => { /* the pointer goes through */ }; return o;
}
// their materials exist from the start, on two empty meshes: the look dresses what it finds in the kingdom (look/deep.js)
export function waters() { SEW.water = waterMat(); SEW.fall = fallMat(); const g = new T.Group(); for (const m of [SEW.water, SEW.fall]) { const o = new T.Mesh(new T.BufferGeometry(), m); o.visible = false; g.add(o); } return g; }
export function waterTick(o) { fall.offset.y = (simT * 0.9) % 1; o.material.userData.time.value = simT; }
