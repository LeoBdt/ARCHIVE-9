import { T, rng } from "../engine/boot.js";
import { S, add, scene } from "../engine/three-setup.js";
import { biome } from "../world/land.js";
import { player } from "../actors/people.js";
import { WXS } from "../world/weather.js";
import { ABOVE } from "./above.js";
import { PARS } from "./glsl.js";
import { ST, U, full, on } from "./state.js";

/* ---------- what lives and drifts ----------
   Each kind is one draw of small squares, moved by the card alone: pollen by day and fireflies by night (the same squares), petals and leaves that
   fall in the woods of their colour, butterflies over the meadows, flights of birds, sparks over every flame. They live in a box that follows you, each
   at a place of the world, so nothing slides when you walk. Rain chases butterflies, birds and pollen away. */
const COMMON = `uniform vec3 lkMe; uniform float lkDry, lkWind; uniform sampler2D lkBiome; attribute vec4 seed; attribute vec2 q; varying vec4 vC; varying vec2 vQ;
${ABOVE}
vec3 lkBox(vec3 p, vec3 s) { vec3 lo = lkMe - vec3(s.x, 0.0, s.z) * 0.5; lo.y = 0.0; p.xz = lo.xz + mod(p.xz - lo.xz, s.xz); return p; }
void lkQuad(vec3 p, vec2 o, float size) { vec4 v = viewMatrix * vec4(p, 1.0); v.xy += o * size; gl_Position = projectionMatrix * v; vQ = o; }
void none() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
float lkEdge(vec3 p, float r) { return 1.0 - smoothstep(r * 0.72, r, distance(p.xz, lkMe.xz)); }
`;
const FRAG = `varying vec4 vC; varying vec2 vQ; void main() { if (vC.a < 0.01) discard; vec3 c = vC.rgb; 
#ifdef LK_FULL
  gl_FragColor = vec4(c, vC.a);
#else
  gl_FragColor = vec4(lkGrade(c), vC.a);
#endif
}`;
const kinds = [], uniforms = { lkMe: { value: null }, lkDry: { value: 1 }, lkBiome: { value: null } };
function kind(n, seed, vert, { frag = FRAG, shape = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], add: glow = false, data, show } = {}) {
  const r = rng(seed), g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(shape.length * 3), 3)); g.setAttribute("q", new T.Float32BufferAttribute(shape.flat(), 2)); g.setAttribute("seed", new T.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, r), 4)); if (data) g.setAttribute("at", new T.InstancedBufferAttribute(data, 4)); g.instanceCount = n;
  const m = new T.ShaderMaterial({ uniforms: { ...U, ...uniforms }, vertexShader: PARS + COMMON + (data ? "attribute vec4 at;\n" : "") + "void main() {\n" + vert + "\n}", fragmentShader: PARS + frag, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: glow ? T.OneFactor : T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, defines: {} });
  m.userData.own = true; const o = new T.Mesh(g, m); o.frustumCulled = false; o.raycast = () => { /* the pointer goes through */ }; o.renderOrder = 14; o.visible = false; add(o); kinds.push({ o, m, show }); return o;
}
export function initLife() {
  uniforms.lkMe = U.lkMe;
  { const n = 128, d = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = biome((i + 0.5) * 4 - 256, (j + 0.5) * 4 - 256) * 50; const t = new T.DataTexture(d, n, n, T.RedFormat, T.UnsignedByteType); t.needsUpdate = true; uniforms.lkBiome.value = t; }
  // pollen, dust in the sun; at night one in three is a firefly over the grass
  kind(420, 501, `vec3 s = vec3(46.0, 0.0, 46.0), p = lkBox(vec3(seed.x * 46.0 + lkT * 0.35, 0.0, seed.y * 46.0 + lkT * 0.12), s); vec2 h = lkTopAt(p.xz); float fly = step(seed.w, 0.34) * step(0.35, lkNight), t = lkT * (0.4 + seed.z * 0.5) + seed.w * 60.0;
    if (fly > 0.5) { if (lkAboveAt(p.xz).a < 0.9 || lkDry < 0.4) { none(); return; } p += vec3(sin(t) * 0.9 + sin(t * 2.3) * 0.3, h.x + 0.45 + seed.z * 1.7 + 0.35 * sin(t * 1.7), cos(t * 0.8) * 0.9); float b = pow(max(sin(t * 1.9 + seed.x * 20.0), 0.0), 2.0); vC = vec4(vec3(1.5, 2.6, 0.35) * (0.15 + 2.2 * b) * lkNight, smoothstep(0.0, 0.2, b + 0.1) * lkEdge(p, 23.0)); lkQuad(p, q, max(0.075, distance(p, lkO) * 0.0034)); return; }
    p.y = mod(seed.z * 7.0 + lkT * 0.05 + 0.5 * sin(t * 0.5), 7.0) + max(h.x, 0.0) * step(h.x, 3.0) + 0.3; p.xz += vec2(sin(t * 0.7), cos(t * 0.6)) * 0.7; vec3 d = normalize(p - lkO); float s2 = pow(max(dot(d, lkSunDir), 0.0), 3.0); vC = vec4(lkSunGlow * 0.9 + 0.75, (0.24 + 0.6 * s2) * (0.6 + 0.4 * sin(t * 3.0)) * lkEdge(p, 23.0) * (1.0 - lkNight) * lkDry); lkQuad(p, q, max(0.035, distance(p, lkO) * 0.0021));`, { show: () => !S.room });
  // petals (pink woods), leaves (red woods), a green leaf now and then elsewhere; none against the lens
  kind(300, 502, `vec3 s = vec3(44.0, 0.0, 44.0), p = lkBox(vec3(seed.x * 44.0 + lkT * (0.55 + 0.4 * lkWind), 0.0, seed.y * 44.0 + lkT * 0.22), s); float b = floor(textureLod(lkBiome, p.xz / 512.0 + 0.5, 0.0).r * 5.1 + 0.5), pink = step(abs(b - 3.0), 0.1), red = step(abs(b - 1.0), 0.1); if (seed.w > pink * 0.95 + red * 0.8 + 0.05) { none(); return; }
    float g = lkTopAt(p.xz).x, k = fract(seed.z + lkT * (0.07 + 0.04 * seed.w)), t = lkT * 1.3 + seed.x * 40.0; if (g > 3.0) g = max(0.0, g - 6.0); p.y = g + 0.05 + (1.0 - k) * 7.5; p.xz += vec2(sin(t), cos(t * 0.8)) * 0.5; float a = t * 2.2, c = cos(a), n = sin(a * 0.7); vec2 o = mat2(c, n, -n, c) * (q * vec2(1.0, 0.62)); o.y *= 0.35 + 0.65 * abs(cos(t * 2.6));
    vec3 col = pink > 0.5 ? mix(vec3(1.0, 0.42, 0.60), vec3(1.0, 0.76, 0.84), seed.y) : red > 0.5 ? mix(vec3(0.85, 0.17, 0.04), vec3(1.0, 0.56, 0.06), seed.y) : vec3(0.36, 0.62, 0.10); vC = vec4(col * mix(1.0, 0.30, lkNight) * (0.85 + 0.45 * abs(c)), smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(0.94, 1.0, k)) * lkEdge(p, 22.0) * smoothstep(3.0, 7.0, distance(p, lkO))); lkQuad(p, o, 0.15 + 0.06 * seed.y);`, { show: () => !S.room });
  // butterflies: two wings that beat, a home in the grass, a path that never repeats
  kind(34, 503, `vec3 s = vec3(40.0, 0.0, 40.0), h = lkBox(vec3(seed.x * 40.0, 0.0, seed.y * 40.0), s); if (lkAboveAt(h.xz).a < 0.9 || lkNight > 0.3 || lkDry < 0.6) { none(); return; } float t = lkT * (0.5 + 0.3 * seed.z) + seed.w * 80.0; vec3 p = h + vec3(sin(t) * 1.6 + sin(t * 2.7) * 0.5, 0.0, cos(t * 0.9) * 1.6 + sin(t * 3.1) * 0.4); p.y = lkTopAt(h.xz).x + 0.7 + 0.45 * sin(t * 2.2) + 0.15 * sin(t * 9.0);
    float yaw = atan(cos(t), -sin(t)), beat = 0.25 + 1.0 * abs(sin(lkT * 11.0 + seed.x * 9.0)); vec3 side = vec3(cos(yaw), 0.0, sin(yaw)), fwd = vec3(-side.z, 0.0, side.x); float w = 0.16; p += side * q.x * w * cos(beat) + vec3(0.0, 1.0, 0.0) * abs(q.x) * w * sin(beat) + fwd * q.y * w; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); vQ = q;
    vec3 c = seed.w < 0.3 ? vec3(1.0, 0.92, 0.74) : seed.w < 0.55 ? vec3(1.0, 0.20, 0.18) : seed.w < 0.8 ? vec3(0.30, 0.46, 1.0) : vec3(1.0, 0.62, 0.10); vC = vec4(c * (abs(q.x) > 0.85 || abs(q.x) < 0.14 ? 0.18 : 1.05), lkEdge(h, 20.0) * (1.0 - lkNight));`, { shape: [-1, 1].flatMap((s) => [[0.0, -0.4], [s, -0.75], [s, 0.95], [0.0, -0.4], [s, 0.95], [0.0, 0.35]]), show: () => !S.room });
  // birds: three flights that wheel over the keep, the lake and the town
  kind(42, 504, `float f = floor(seed.w * 3.0), t = lkT * (0.055 + 0.012 * f) + f * 2.1, i = seed.x; vec2 c = f < 0.5 ? vec2(4.0, -40.0) : f < 1.5 ? vec2(-95.0, -10.0) : vec2(40.0, 70.0); float a = t - i * 0.16, r = 62.0 + 16.0 * f + (seed.y - 0.5) * 13.0 * (0.3 + i); vec3 p = vec3(c.x + cos(a) * r, 46.0 + 10.0 * f + sin(a * 3.0) * 3.0 + seed.z * 3.0, c.y + sin(a) * r);
    vec3 fwd = vec3(-sin(a), 0.0, cos(a)), side = vec3(cos(a), 0.0, sin(a)); float glide = step(0.3, fract(lkT * 0.09 + seed.z)), beat = sin(lkT * 8.0 + seed.y * 20.0) * glide * 0.75 + 0.12; p += (side * q.x * cos(beat) + vec3(0.0, abs(q.x) * sin(beat), 0.0) + fwd * q.y) * 0.85; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); vQ = q; vC = vec4(mix(vec3(0.06, 0.05, 0.12), lkFogC, 0.25), (1.0 - lkNight) * lkDry);`, { shape: [-1, 1].flatMap((s) => [[0.0, 0.3], [s, -0.12], [0.0, -0.22]]).concat([[-0.12, -0.2], [0.12, -0.2], [0.0, -0.62]]), show: () => !S.room });
  // sparks over the flames: seven each, from the flame's own size
  const at = []; scene.traverse((o) => { if (o.userData.flame) { const p = o.getWorldPosition(new T.Vector3()); for (let k = 0; k < 7; k++) at.push(p.x, p.y, p.z, o.userData.flame.s); } });
  if (at.length) kind(at.length / 4, 505, `if (distance(at.xyz, lkO) > 75.0) { none(); return; } float k = fract(seed.x + lkT * (0.32 + 0.3 * seed.y)), n = floor(seed.x + lkT * (0.32 + 0.3 * seed.y)), a = lkH(vec2(n, seed.z * 91.0)) * 6.283; vec3 p = at.xyz + vec3(cos(a) * (0.12 + 0.5 * k * seed.w) + sin(lkT * 4.0 + seed.y * 30.0) * 0.12 * k + k * k * 0.4 * lkWind, 0.45 + 2.3 * k * (0.6 + 0.6 * seed.w), sin(a) * (0.12 + 0.5 * k * seed.z)) * max(at.w, 0.45);
    vC = vec4(mix(vec3(6.0, 2.6, 0.5), vec3(2.4, 0.35, 0.08), k), (1.0 - k) * step(0.12, k) * (0.45 + 0.55 * step(0.4, fract(lkT * 9.0 + seed.w * 7.0)))); lkQuad(p, q, max(0.05 * (1.0 - 0.5 * k), distance(p, lkO) * 0.0022));`, { add: true, data: Float32Array.from(at), show: () => true });
  ST.listen.push(() => { for (const { m } of kinds) { if (full()) m.defines.LK_FULL = 1; else delete m.defines.LK_FULL; m.needsUpdate = true; } });
}
export function lifeFrame() { const ok = on("vie") && !!U.lkAbove.value; uniforms.lkDry.value = Math.max(0, 1 - WXS.cur.rain * 2.5); for (const { o, show } of kinds) o.visible = ok && show(); void player; }
