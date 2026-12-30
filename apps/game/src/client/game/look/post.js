import { T } from "../engine/boot.js";
import { R, SMOOTH, S, cam, scene, sun } from "../engine/three-setup.js";
import { PARS, VOL } from "./glsl.js";
import { ST, U, full, on } from "./state.js";
import { camTarget } from "../engine/loop.js";
import { CINE } from "../ui/announce-queue.js";
import { ZM } from "../emotes/zone.js";
import { deepHere } from "./rooms.js";
import { drop as dropMirror, mirrorFrame } from "./mirror.js";

/* ---------- the full tier's picture ----------
   The kingdom is drawn off screen in light without a ceiling (half floats), its distance kept in the picture's fourth channel: no second pass over
   the world, no depth to copy. Then: the glow (a pyramid of halves, from half the size down), the light in the air (half the size: sixteen
   steps from the eye to the first thing, asking the sun's shadow map and the lamps' 3D picture), and ONE last pass that adds them and grades. */
let main = null, glow = [], air = null, size = [0, 0];
const quad = () => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; };
let Q, QS, QC;
const VERT = "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (uniforms, fragmentShader, o = {}) => new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: "varying vec2 vUv;\n" + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const LEVELS = 4; // of a quarter, an eighth, a sixteenth, a thirty-second of the size
let mDown, mFirst, mUp, mAir, mLast, mAo, mSoft; let ao = null, soft = [];
const v2 = () => ({ value: new T.Vector2() }), tx = () => ({ value: null });

export function initPost() {
  Q = new T.Mesh(quad(), null); Q.frustumCulled = false; QS = new T.Scene(); QS.add(Q); QC = new T.Camera();
  // what is over white glows; a lone hot pixel is held back by its neighbours, or it would flicker
  mFirst = pass({ m: tx(), px: v2() }, `uniform sampler2D m; uniform vec2 px; vec3 b(vec2 o) { vec3 c = min(texture2D(m, vUv + o * px).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); return c * (max(l - 1.05, 0.0) / max(l, 1e-4)); }
    void main() { vec3 a = b(vec2(-1, -1)), c = b(vec2(1, -1)), d = b(vec2(-1, 1)), e = b(vec2(1, 1)); vec4 w = 1.0 / (1.0 + vec4(dot(a, vec3(0.33)), dot(c, vec3(0.33)), dot(d, vec3(0.33)), dot(e, vec3(0.33)))); gl_FragColor = vec4((a * w.x + c * w.y + d * w.z + e * w.w) / dot(w, vec4(1.0)), 1.0); }`);
  mDown = pass({ m: tx(), px: v2() }, "uniform sampler2D m; uniform vec2 px; void main() { vec3 c = texture2D(m, vUv).rgb * 4.0; for (int i = 0; i < 4; i++) c += texture2D(m, vUv + vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0) * px).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }");
  mUp = pass({ m: tx(), px: v2(), k: { value: 1 } }, "uniform sampler2D m; uniform vec2 px; uniform float k; void main() { vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); c += texture2D(m, vUv + o * px * 0.5).rgb * 2.0 + texture2D(m, vUv + (i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1)) * px).rgb; } gl_FragColor = vec4(c / 12.0 * k, 1.0); }", { blending: T.AdditiveBlending, transparent: true });
  mAir = pass({ ...U, m: tx(), shM: tx(), shX: { value: new T.Matrix4() }, sunC: { value: new T.Color() }, dens: { value: 0.01 }, lampA: { value: 0 }, low: { value: new T.Vector3() }, lowY: v2(), reach: { value: 90 } }, PARS + VOL + `#include <packing>
    uniform sampler2D m, shM; uniform mat4 shX; uniform vec3 sunC; uniform float dens, lampA, reach; uniform vec3 low; uniform vec2 lowY;
    void main() { vec2 q = vUv * 2.0 - 1.0; vec3 dir = lkZ + q.x * lkX + q.y * lkY; float len = length(dir); dir /= len; float dist = min(texture2D(m, vUv).a, reach);
      vec2 f = floor(gl_FragCoord.xy); float j = fract(52.9829189 * fract(dot(f, vec2(0.06711056, 0.00583715)))), c = dot(dir, lkSunDir), ph = 0.06 + 1.6 * pow(max(c, 0.0), 8.0) + 0.35 * pow(max(c, 0.0), 3.0); vec3 s = vec3(0.0); float st = dist / 16.0;
      for (int i = 0; i < 16; i++) { vec3 p = lkO + dir * st * (float(i) + j); vec4 h = shX * vec4(p, 1.0); float lit = h.x > 0.0 && h.x < 1.0 && h.y > 0.0 && h.y < 1.0 ? step(h.z - 0.002, unpackRGBAToDepth(texture2D(shM, h.xy))) : 1.0;
        float d = dens * (0.06 + 0.94 * exp(-max(p.y, 0.0) / 10.0)) * (0.6 + 0.8 * lkN(p.xz * 0.11 + vec2(lkT * 0.12, p.y * 0.2)));
        s += (sunC * lit * ph + (lampA > 0.0 ? lkVolAt(p).rgb * lampA : vec3(0.0))) * d; if (lowY.y > 0.0) s += low * exp(-max(p.y - lowY.x, 0.0) / lowY.y) * smoothstep(0.25, 0.8, lkN(p.xz * 0.5 + vec2(lkT * 0.18, p.y - lkT * 0.1))) * 0.16; }
      gl_FragColor = vec4(s * st, 1.0); }`);
  // the finest corners: what stands within 60 cm of a point hides it from the sky. Places are found again from the distances kept in the picture
  mAo = pass({ ...U, m: tx(), px: v2() }, PARS + `uniform sampler2D m; uniform vec2 px; vec3 at(vec2 uv) { vec2 q = uv * 2.0 - 1.0; return normalize(lkZ + q.x * lkX + q.y * lkY) * texture2D(m, uv).a; }
    void main() { vec3 p = at(vUv); float d = length(p); if (d > 90.0) { gl_FragColor = vec4(1.0); return; } vec3 r = at(vUv + vec2(px.x, 0.0)) - p, l = p - at(vUv - vec2(px.x, 0.0)), u = at(vUv + vec2(0.0, px.y)) - p, b = p - at(vUv - vec2(0.0, px.y)); vec3 n = normalize(cross(abs(dot(r, r)) < abs(dot(l, l)) ? r : l, abs(dot(u, u)) < abs(dot(b, b)) ? u : b));
      float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283, s = 0.0, rad = 0.6 / d / length(lkY) * 0.5; rad = min(rad, 0.09); vec2 asp = vec2(length(lkY) / length(lkX), 1.0);
      for (int i = 0; i < 14; i++) { float k = (float(i) + 0.5) / 14.0, a = j + float(i) * 2.39996; vec3 v = at(vUv + vec2(cos(a), sin(a)) * asp * rad * sqrt(k)) - p; float e = dot(v, v); s += max(dot(v, n) - 0.02 - 0.0012 * d, 0.0) / (e + 0.02) * smoothstep(1.0, 0.0, e / 0.9); }
      float o = max(0.0, 1.0 - s * 0.12); gl_FragColor = vec4(mix(o, 1.0, smoothstep(55.0, 90.0, d)), d / 100.0, 0.0, 1.0); }`);
  // the picture out of focus: a disc of twelve, weighted by how blurred each neighbour is itself, so that you never bleed on what is behind you
  mSoft = pass({ ...U, m: tx(), px: v2(), foc: { value: 27 }, k: { value: 0 }, first: { value: 1 } }, PARS + `uniform sampler2D m; uniform vec2 px; uniform float foc, k, first; float coc(float d) { return d > 700.0 ? 0.0 : smoothstep(0.55, 3.2, abs(d - foc) / foc * (d < foc ? 1.6 : 1.0)) * k; }
    void main() { vec4 c0 = texture2D(m, vUv); float c = first > 0.5 ? coc(c0.a) : c0.a; vec3 s = min(c0.rgb, vec3(8.0)) * 0.3; float w = 0.3, cc = c * 0.3; for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996 + first * 1.1, r = sqrt((float(i) + 0.7) / 12.0) * 5.0; vec4 t = texture2D(m, vUv + vec2(cos(a), sin(a)) * r * px * max(c, 0.15)); float q = first > 0.5 ? coc(t.a) : t.a, g = 0.04 + q; s += min(t.rgb, vec3(8.0)) * g; w += g; cc += q * g; } gl_FragColor = vec4(s / w, cc / w); }`);
  mLast = pass({ ...U, m: tx(), g: tx(), a: tx(), o: tx(), f: tx(), oa: { value: 0 }, fa: { value: 0 }, foc: { value: 27 }, ga: { value: 0 }, aa: { value: 0 }, px: v2(), grade: { value: 1 } }, PARS + `uniform sampler2D m, g, a, o, f; uniform float ga, aa, oa, fa, foc, grade; uniform vec2 px;
    void main() { vec4 c0 = texture2D(m, vUv); vec3 c = c0.rgb;
      if (oa > 0.0) { float s = 0.0, w = 0.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec4 t = texture2D(o, vUv + (vec2(float(x), float(y)) - 1.5) * px); float k = 1.0 / (0.02 + abs(t.g * 100.0 - c0.a)); s += t.r * k; w += k; } s = c0.a < 90.0 ? s / w : 1.0; s = mix(1.0, s, 1.0 / (1.0 + 0.25 * max(0.0, dot(c, vec3(0.33)) - 1.0))); c *= mix(vec3(s), vec3(1.0), (1.0 - s) * vec3(0.16, 0.06, 0.18)); }
      if (fa > 0.0) { vec4 b = texture2D(f, vUv); float k = c0.a > 700.0 ? 0.0 : max(b.a * step(foc * 0.9, c0.a), smoothstep(0.55, 3.2, abs(c0.a - foc) / foc * (c0.a < foc ? 1.6 : 1.0)) * fa); c = mix(c, b.rgb, smoothstep(0.03, 0.30, k)); } if (aa > 0.0) { vec3 s = vec3(0.0); for (int i = 0; i < 4; i++) s += texture2D(a, vUv + vec2(i < 2 ? -0.75 : 0.75, i == 0 || i == 2 ? -0.75 : 0.75) * px).rgb; c += s * 0.25; }
      if (ga > 0.0) c += texture2D(g, vUv).rgb * ga;
      if (grade > 0.5) c = lkGrade(c); else c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(0.41666)) - 0.055, step(0.0031308, c));
      gl_FragColor = vec4(c + (lkH(gl_FragCoord.xy + fract(lkT)) - 0.5) / 255.0, 1.0); }`);
  ST.listen.push(() => { if (!full()) drop(); shadows(); });
}
function drop() { for (const t of [main, air, ao, ...soft, ...glow]) t?.dispose(); main = air = ao = null; glow = []; soft = []; dropMirror(); size = [0, 0]; }
function fit(w, h) {
  if (size[0] === w && size[1] === h && main) return; drop(); size = [w, h]; const o = { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false };
  main = new T.WebGLRenderTarget(w, h, { ...o, minFilter: T.LinearFilter, depthBuffer: true, resolveDepthBuffer: false, samples: SMOOTH ? 4 : 0 });
  for (let i = 1; i <= LEVELS; i++) glow.push(new T.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), { ...o, format: T.RGBFormat, type: T.UnsignedInt101111Type }));
  ao = new T.WebGLRenderTarget(w >> 1, h >> 1, { ...o, type: T.UnsignedByteType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); soft = [0, 1].map(() => new T.WebGLRenderTarget(w >> 1, h >> 1, o));
  air = new T.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), o);
}
// the sun's shadows: 170 m on 2048 texels are 8 cm each, steps you can count when the sun is low; the full tier doubles them
function shadows() { const n = full() ? 4096 : 2048, h = sun.shadow; if (h.mapSize.x === n) return; h.mapSize.set(n, n); h.map?.dispose(); h.map = null; R.shadowMap.needsUpdate = true; }
const draw = (mat, to) => { Q.material = mat; R.setRenderTarget(to); R.render(QS, QC); };
const V2 = new T.Vector2();
export function drawFull() {
  R.getDrawingBufferSize(V2); fit(V2.x, V2.y); const reset = R.info.autoReset, clear = R.autoClear; mirrorFrame(V2.x, V2.y);
  R.setRenderTarget(main); R.render(scene, cam); R.info.autoReset = false; R.autoClear = false; // (what the counters say is the kingdom's cost, plus these few triangles)
  if (on("contact")) { mAo.uniforms.m.value = main.texture; mAo.uniforms.px.value.set(2 / V2.x, 2 / V2.y); draw(mAo, ao); }
  // the far ground goes soft: barely when you play, plainly when the camera stands back and the kingdom should look like a model on a table. Never before a thing you look at closely, nor in a show or a film (what they show IS far), never the sky
  const focus = Math.max(4, camTarget.distanceTo(cam.position)), blur = on("flou") && !S.room && !S.st && !S.intro && !CINE.cur && !ZM.shows.size ? 0.22 + 0.7 * Math.min(1, Math.max(0, (focus - 45) / 60)) : 0;
  if (blur) for (const i of [0, 1]) { const u = mSoft.uniforms; u.m.value = i ? soft[0].texture : main.texture; u.px.value.set(2 / V2.x, 2 / V2.y).multiplyScalar(V2.y / 900); u.foc.value = focus; u.k.value = blur; u.first.value = i ? 0 : 1; draw(mSoft, soft[i]); }
  if (on("eclat")) {
    mFirst.uniforms.m.value = main.texture; mFirst.uniforms.px.value.set(1 / V2.x, 1 / V2.y); draw(mFirst, glow[0]);
    for (let i = 1; i < LEVELS; i++) { mDown.uniforms.m.value = glow[i - 1].texture; mDown.uniforms.px.value.set(1 / glow[i - 1].width, 1 / glow[i - 1].height); draw(mDown, glow[i]); }
    for (let i = LEVELS - 1; i > 0; i--) { mUp.uniforms.m.value = glow[i].texture; mUp.uniforms.px.value.set(1 / glow[i].width, 1 / glow[i].height); mUp.uniforms.k.value = 0.85; draw(mUp, glow[i - 1]); }
  }
  if (on("rayons") && sun.shadow.map) {
    const u = mAir.uniforms; u.m.value = main.texture; u.shM.value = sun.shadow.map.texture; u.shX.value.copy(sun.shadow.matrix); u.sunC.value.copy(sun.color).multiplyScalar(sun.intensity);
    u.dens.value = S.room ? 0.006 : 0.0007 + 0.0035 * U.lkMist.value; const deep = deepHere(); u.lampA.value = deep ? 0.55 : U.lkNight.value * (S.room ? 0.6 : 3.2); if (deep) { u.low.value.set(...deep[0]); u.lowY.value.set(deep[2], deep[1]); u.dens.value = 0.012; } else u.lowY.value.y = 0; u.reach.value = S.room ? 40 : 95; draw(mAir, air);
  }
  const u = mLast.uniforms; u.m.value = main.texture; u.g.value = glow[0].texture; u.ga.value = on("eclat") ? 0.42 : 0; u.a.value = air.texture; u.aa.value = on("rayons") ? 1 : 0; u.px.value.set(1 / air.width, 1 / air.height); u.o.value = ao.texture; u.oa.value = on("contact") ? 1 : 0; u.f.value = soft[1].texture; u.fa.value = blur; u.foc.value = focus; u.grade.value = on("etalonnage") ? 1 : 0; draw(mLast, null);
  R.info.autoReset = reset; R.autoClear = clear;
}
