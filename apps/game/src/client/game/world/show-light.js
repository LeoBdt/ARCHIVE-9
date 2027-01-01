import { REDUCED, T } from "../engine/boot.js";
import { add, cam, simT } from "../engine/three-setup.js";
import { LPOOL, lampPick } from "./lights.js";
import { ear } from "../sound/sound.js";
import { OPT } from "../ui/options.js";

/* ---------- light for the kingdom's great moments: the three finales, a secret found, an update ----------
   Light here goes over white on purpose (the picture is kept without a ceiling, look/post.js): what is over it glows by itself. All of it is ADDED to
   the picture and leaves its fourth channel alone, where the distances are kept. Nothing is built before it is first needed.
   shaft: a beam with a body · glows: soft haloes, all in one draw · borrow: real lights, lent by the street's lamps. */
export const calm = () => REDUCED || OPT.emoFlash === false; // « Flashs et secousses »: no flash, no beat in the light
export const clamp01 = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => { u = clamp01(u); return u * u * (3 - 2 * u); }, easeOut = (u) => 1 - (1 - clamp01(u)) ** 3;
export const through = (m) => { m.raycast = () => { /* the pointer goes through */ }; m.frustumCulled = false; return m; };
// a shader of our own: the look leaves it as it is (look/wear.js)
export const showMat = (o) => { const m = new T.ShaderMaterial(o); m.userData.own = true; return m; };
const ADDED = { transparent: true, depthWrite: false, blending: 5, blendSrc: 201, blendDst: 201, blendSrcAlpha: 200, blendDstAlpha: 201 }; // (CustomBlending; One, One; the alpha: Zero, One)
const NOISE = `float hh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float nn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }`;

/* --- a shaft of light between two points: a white heart, a sheath that thins out to nothing, veins that climb it, a pool where it stands, and cubes
   of light going up around it. Drawn on texels (a 24th of its width): the grain of the world, at its own size --- */
const MOTES = 36;
let G_SHAFT, G_POOL, G_MOTE;
function geos() {
  if (G_SHAFT) return;
  G_SHAFT = new T.BufferGeometry(); G_SHAFT.setAttribute("position", new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); G_SHAFT.setIndex([0, 1, 2, 0, 2, 3]);
  G_POOL = new T.PlaneGeometry(2, 2); G_POOL.rotateX(-Math.PI / 2);
  const b = new T.BoxGeometry(1, 1, 1), h = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
  G_MOTE = new T.InstancedBufferGeometry(); G_MOTE.index = b.index; G_MOTE.setAttribute("position", b.attributes.position); G_MOTE.instanceCount = MOTES;
  G_MOTE.setAttribute("iS", new T.InstancedBufferAttribute(Float32Array.from({ length: MOTES * 4 }, (_, i) => h(i >> 2, i & 3)), 4));
}
export function shaft(o = {}) {
  geos(); const g = new T.Group(), v3 = () => ({ value: new T.Vector3() }), n = (v) => ({ value: v });
  const u = { a: v3(), b: v3(), w: n(1), k: n(1), t: n(0), len: n(1), top: n(0), col: { value: new T.Color(o.col ?? "#ffc64a") }, heart: { value: new T.Color(o.heart ?? "#fff2c8") } };
  const body = new T.Mesh(G_SHAFT, showMat({ ...ADDED, side: T.DoubleSide, uniforms: u,
    vertexShader: `uniform vec3 a, b; uniform float w, len; varying vec2 q; void main() { vec3 d = (b - a) / len, p = mix(a, b, position.y), s = cross(d, cameraPosition - p); s /= max(length(s), 1e-3); q = vec2(position.x, position.y * len); gl_Position = projectionMatrix * viewMatrix * vec4(p + s * position.x * w, 1.0); }`,
    fragmentShader: `uniform float w, k, t, len, top; uniform vec3 col, heart; varying vec2 q; ${NOISE}
void main() {
  float tx = w / 12.0, px = fwidth(q.x) * w, sharp = 1.0 - smoothstep(0.5, 1.2, px / tx); vec2 c = mix(vec2(q.x * w, q.y), (floor(vec2(q.x * w, q.y) / tx) + 0.5) * tx, sharp); float r = min(1.0, abs(c.x) / w), y = max(0.0, c.y);
  float round_ = sqrt(max(0.0, 1.0 - r * r)), vein = nn(vec2(c.x / w * 5.0 + 9.0, y / w * 0.42 - t * 2.4)) * 0.65 + nn(vec2(c.x / w * 11.0, y / w * 0.9 - t * 4.1)) * 0.35;
  float wave = pow(0.5 + 0.5 * sin(y / w * 0.55 - t * 5.0), 6.0);
  float sheath = round_ * round_ * round_ * (0.16 + 0.5 * vein * vein + 0.16 * wave), hot = exp(-r * r * 26.0) * (1.15 + 0.5 * vein) + exp(-r * r * 90.0) * 1.3;
  float ends = smoothstep(0.0, w * 0.35, q.y) * (top > 0.0 ? 1.0 - smoothstep(len - top, len, q.y) : 1.0), foot = exp(-q.y / (w * 1.6));
  gl_FragColor = vec4((col * sheath * (1.5 + foot * 2.0) + heart * hot * (1.0 + foot)) * ends * k, 0.0);
}` }));
  const pool = new T.Mesh(G_POOL, showMat({ ...ADDED, uniforms: u, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: "uniform vec3 a; uniform float w; varying vec2 q; void main() { q = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(a + vec3(position.x * w * 4.0, 0.14, position.z * w * 4.0), 1.0); }",
    fragmentShader: `uniform float k, t, w; uniform vec3 col, heart; varying vec2 q; void main() { vec2 c = (floor(q * 48.0) + 0.5) / 48.0; float r = length(c); if (r > 1.0) discard; float f = (1.0 - r) * (1.0 - r), ring = exp(-pow((r - fract(t * 0.7)) * 14.0, 2.0)) * (1.0 - r); gl_FragColor = vec4((col * (f * 0.9 + ring * 0.5) + heart * exp(-r * r * 60.0) * 1.6) * k, 0.0); }` }));
  const motes = new T.Mesh(G_MOTE, showMat({ ...ADDED, uniforms: u,
    vertexShader: `uniform vec3 a, b; uniform float w, k, t, len; attribute vec4 iS; varying float vK; void main() { vec3 d = (b - a) / len, s = normalize(abs(d.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : cross(d, vec3(0.0, 1.0, 0.0))), o = cross(d, s);
  float span = min(len, w * 26.0), u = fract(iS.x + t * (0.1 + 0.12 * iS.y)), an = iS.z * 6.283 + t * (1.2 + iS.w) + u * 7.0, rr = w * (0.5 + 0.55 * iS.y) * (1.0 - 0.45 * u), sz = w * (0.05 + 0.07 * iS.w) * smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.55, 1.0, u)) * min(1.0, k * 3.0);
  vK = (0.8 + 1.8 * iS.y) * k; gl_Position = projectionMatrix * viewMatrix * vec4(a + d * u * span + (s * cos(an) + o * sin(an)) * rr + position * sz, 1.0); }`,
    fragmentShader: "uniform vec3 col, heart; varying float vK; void main() { gl_FragColor = vec4(mix(col, heart, 0.45) * vK, 0.0); }" }));
  for (const [m, r] of [[pool, 19], [body, 20], [motes, 21]]) { through(m).renderOrder = r; g.add(m); }
  if (o.pool === false) pool.visible = false; if (REDUCED) motes.visible = false;
  g.userData = { u }; g.visible = false; return add(g);
}
// a: its foot, b: its head, w: how wide, k: how bright (0 hides it), t: its own clock in seconds, top: the metres its head takes to thin out
export function shaftSet(g, a, b, w, k = 1, t = simT, top = 0) {
  const u = g.userData.u, len = a.distanceTo(b); g.visible = k > 0.01 && len > 0.05; if (!g.visible) return;
  u.a.value.copy(a); u.b.value.copy(b); u.w.value = w; u.k.value = k; u.t.value = REDUCED ? 0 : t % 1000; u.len.value = len; u.top.value = top;
}

/* --- haloes: n soft discs that face you, in one draw. set(i, x, y, z, metres across, colour, strength), then done() --- */
export function glows(n) {
  const geo = new T.InstancedBufferGeometry(), P = new Float32Array(n * 4), C = new Float32Array(n * 3); geo.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const p = new T.InstancedBufferAttribute(P, 4), c = new T.InstancedBufferAttribute(C, 3); p.setUsage(T.DynamicDrawUsage); c.setUsage(T.DynamicDrawUsage); geo.setAttribute("iP", p); geo.setAttribute("iC", c); geo.instanceCount = n;
  // (drawn a little nearer than it is: it lies over the thing it comes from)
  const m = through(new T.Mesh(geo, showMat({ ...ADDED, vertexShader: "attribute vec4 iP; attribute vec3 iC; varying vec2 q; varying vec3 c; void main() { q = position.xy; c = iC; vec4 v = viewMatrix * vec4(iP.xyz, 1.0); float d = length(v.xyz); v.xyz *= max(0.3, 1.0 - iP.w * 0.3 / d); v.xy += position.xy * iP.w * 0.5; gl_Position = iP.w > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0); }",
    fragmentShader: "varying vec2 q; varying vec3 c; void main() { float k = max(0.0, 1.0 - length(q)); gl_FragColor = vec4(c * k * k * (0.55 + 1.3 * k * k), 0.0); }" })));
  m.renderOrder = 22; m.visible = false; add(m);
  return { m, set(i, x, y, z, size, col, k = 1) { P[i * 4] = x; P[i * 4 + 1] = y; P[i * 4 + 2] = z; P[i * 4 + 3] = k > 0.005 ? size : 0; C[i * 3] = col.r * k; C[i * 3 + 1] = col.g * k; C[i * 3 + 2] = col.b * k; }, done() { p.needsUpdate = c.needsUpdate = true; } };
}

/* --- real lights: a new one in the scene would compile every material again (a long frame), so the lamps lend theirs, the furthest first --- */
export function borrow(n) {
  const far = (l) => (l.userData.s ? -l.userData.s.p.distanceTo(ear) : -1e9), got = LPOOL.slice(1).filter((l) => !l.userData.prem).sort((a, b) => far(a) - far(b)).slice(0, n), who = {};
  for (const l of got) { Object.assign(l.userData, { s: null, k: 0, off: false, prem: who }); l.intensity = 0; }
  return { set(i, x, y, z, col, strength, reach, decay = 1.1) { const l = got[i]; if (!l) return; l.position.set(x, y, z); l.color.copy(col); l.distance = reach; l.decay = decay; l.intensity = strength; }, back() { for (const l of got.splice(0)) { l.userData.prem = null; l.intensity = 0; l.decay = 1.5; } lampPick(); } };
}
// every shader of a show is made ready at its start, while the picture is black
export const ready = (R_, scene, list) => { const was = list.map((o) => o.visible); list.forEach((o) => (o.visible = true)); R_.compile(scene, cam); list.forEach((o, i) => (o.visible = was[i])); };
