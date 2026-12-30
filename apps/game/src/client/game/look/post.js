import { T } from "../engine/boot.js";
import { R, SMOOTH, S, cam, scene, sun } from "../engine/three-setup.js";
import { PARS, VOL } from "./glsl.js";
import { ST, U, full, on } from "./state.js";

/* ---------- the full tier's picture ----------
   The kingdom is drawn off screen in light without a ceiling (half floats), its distance kept in the picture's fourth channel: no second pass over
   the world, no depth to copy. Then: the glow (a pyramid of halves, from half the size down), the light in the air (a quarter of the size: ten
   steps from the eye to the first thing, asking the sun's shadow map and the lamps' 3D picture), and ONE last pass that adds them and grades. */
let main = null, glow = [], air = null, size = [0, 0];
const quad = () => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; };
let Q, QS, QC;
const VERT = "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (uniforms, fragmentShader, o = {}) => new T.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: "varying vec2 vUv;\n" + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const LEVELS = 4; // of a quarter, an eighth, a sixteenth, a thirty-second of the size
let mDown, mFirst, mUp, mAir, mLast;
const v2 = () => ({ value: new T.Vector2() }), tx = () => ({ value: null });

export function initPost() {
  Q = new T.Mesh(quad(), null); Q.frustumCulled = false; QS = new T.Scene(); QS.add(Q); QC = new T.Camera();
  // what is over white glows; a lone hot pixel is held back by its neighbours, or it would flicker
  mFirst = pass({ m: tx(), px: v2() }, `uniform sampler2D m; uniform vec2 px; vec3 b(vec2 o) { vec3 c = min(texture2D(m, vUv + o * px).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); return c * (max(l - 1.05, 0.0) / max(l, 1e-4)); }
    void main() { vec3 a = b(vec2(-1, -1)), c = b(vec2(1, -1)), d = b(vec2(-1, 1)), e = b(vec2(1, 1)); vec4 w = 1.0 / (1.0 + vec4(dot(a, vec3(0.33)), dot(c, vec3(0.33)), dot(d, vec3(0.33)), dot(e, vec3(0.33)))); gl_FragColor = vec4((a * w.x + c * w.y + d * w.z + e * w.w) / dot(w, vec4(1.0)), 1.0); }`);
  mDown = pass({ m: tx(), px: v2() }, "uniform sampler2D m; uniform vec2 px; void main() { vec3 c = texture2D(m, vUv).rgb * 4.0; for (int i = 0; i < 4; i++) c += texture2D(m, vUv + vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0) * px).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }");
  mUp = pass({ m: tx(), px: v2(), k: { value: 1 } }, "uniform sampler2D m; uniform vec2 px; uniform float k; void main() { vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); c += texture2D(m, vUv + o * px * 0.5).rgb * 2.0 + texture2D(m, vUv + (i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1)) * px).rgb; } gl_FragColor = vec4(c / 12.0 * k, 1.0); }", { blending: T.AdditiveBlending, transparent: true });
  mAir = pass({ ...U, m: tx(), shM: tx(), shX: { value: new T.Matrix4() }, sunC: { value: new T.Color() }, dens: { value: 0.01 }, lampA: { value: 0 }, reach: { value: 90 } }, PARS + VOL + `#include <packing>
    uniform sampler2D m, shM; uniform mat4 shX; uniform vec3 sunC; uniform float dens, lampA, reach;
    void main() { vec2 q = vUv * 2.0 - 1.0; vec3 dir = lkZ + q.x * lkX + q.y * lkY; float len = length(dir); dir /= len; float dist = min(texture2D(m, vUv).a, reach);
      vec2 f = floor(gl_FragCoord.xy); float j = fract(52.9829189 * fract(dot(f, vec2(0.06711056, 0.00583715)))), c = dot(dir, lkSunDir), ph = 0.06 + 1.6 * pow(max(c, 0.0), 8.0) + 0.35 * pow(max(c, 0.0), 3.0); vec3 s = vec3(0.0); float st = dist / 10.0;
      for (int i = 0; i < 10; i++) { vec3 p = lkO + dir * st * (float(i) + j); vec4 h = shX * vec4(p, 1.0); float lit = h.x > 0.0 && h.x < 1.0 && h.y > 0.0 && h.y < 1.0 ? step(h.z - 0.002, unpackRGBAToDepth(texture2D(shM, h.xy))) : 1.0;
        float d = dens * (0.06 + 0.94 * exp(-max(p.y, 0.0) / 10.0)) * (0.6 + 0.8 * lkN(p.xz * 0.11 + vec2(lkT * 0.12, p.y * 0.2)));
        s += (sunC * lit * ph + (lampA > 0.0 ? lkVolAt(p).rgb * lampA : vec3(0.0))) * d; }
      gl_FragColor = vec4(s * st, 1.0); }`);
  mLast = pass({ ...U, m: tx(), g: tx(), a: tx(), ga: { value: 0 }, aa: { value: 0 }, px: v2(), grade: { value: 1 } }, PARS + `uniform sampler2D m, g, a; uniform float ga, aa, grade; uniform vec2 px;
    void main() { vec3 c = texture2D(m, vUv).rgb; if (aa > 0.0) { vec3 s = vec3(0.0); for (int i = 0; i < 4; i++) s += texture2D(a, vUv + vec2(i < 2 ? -0.75 : 0.75, i == 0 || i == 2 ? -0.75 : 0.75) * px).rgb; c += s * 0.25; }
      if (ga > 0.0) c += texture2D(g, vUv).rgb * ga;
      if (grade > 0.5) c = lkGrade(c); else c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(0.41666)) - 0.055, step(0.0031308, c));
      gl_FragColor = vec4(c + (lkH(gl_FragCoord.xy + fract(lkT)) - 0.5) / 255.0, 1.0); }`);
  ST.listen.push(() => { if (!full()) drop(); });
}
function drop() { for (const t of [main, air, ...glow]) t?.dispose(); main = air = null; glow = []; size = [0, 0]; }
function fit(w, h) {
  if (size[0] === w && size[1] === h && main) return; drop(); size = [w, h]; const o = { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false };
  main = new T.WebGLRenderTarget(w, h, { ...o, minFilter: T.LinearFilter, depthBuffer: true, ...(globalThis.__fmt ? { format: T.RGBFormat, type: T.UnsignedInt101111Type } : {}), resolveDepthBuffer: false, samples: globalThis.__smp ?? (SMOOTH ? 4 : 0) });
  for (let i = 1; i <= LEVELS; i++) glow.push(new T.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), { ...o, format: T.RGBFormat, type: T.UnsignedInt101111Type }));
  air = new T.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), o);
}
const draw = (mat, to) => { Q.material = mat; R.setRenderTarget(to); R.render(QS, QC); };
const V2 = new T.Vector2();
export function drawFull() {
  R.getDrawingBufferSize(V2); fit(V2.x, V2.y); const reset = R.info.autoReset, clear = R.autoClear;
  R.setRenderTarget(main); R.render(scene, cam); R.info.autoReset = false; R.autoClear = false; // (what the counters say is the kingdom's cost, plus these few triangles)
  if (on("eclat")) {
    mFirst.uniforms.m.value = main.texture; mFirst.uniforms.px.value.set(1 / V2.x, 1 / V2.y); draw(mFirst, glow[0]);
    for (let i = 1; i < LEVELS; i++) { mDown.uniforms.m.value = glow[i - 1].texture; mDown.uniforms.px.value.set(1 / glow[i - 1].width, 1 / glow[i - 1].height); draw(mDown, glow[i]); }
    for (let i = LEVELS - 1; i > 0; i--) { mUp.uniforms.m.value = glow[i].texture; mUp.uniforms.px.value.set(1 / glow[i].width, 1 / glow[i].height); mUp.uniforms.k.value = 0.85; draw(mUp, glow[i - 1]); }
  }
  if (on("rayons") && sun.shadow.map) {
    const u = mAir.uniforms; u.m.value = main.texture; u.shM.value = sun.shadow.map.texture; u.shX.value.copy(sun.shadow.matrix); u.sunC.value.copy(sun.color).multiplyScalar(sun.intensity);
    u.dens.value = S.room ? 0.006 : 0.0007 + 0.0035 * U.lkMist.value; u.lampA.value = U.lkNight.value * (S.room ? 0.6 : 3.2); u.reach.value = S.room ? 40 : 95; draw(mAir, air);
  }
  const u = mLast.uniforms; u.m.value = main.texture; u.g.value = glow[0].texture; u.ga.value = on("eclat") ? 0.42 : 0; u.a.value = air.texture; u.aa.value = on("rayons") ? 1 : 0; u.px.value.set(1 / air.width, 1 / air.height); u.grade.value = on("etalonnage") ? 1 : 0; draw(mLast, null);
  R.info.autoReset = reset; R.autoClear = clear;
}
