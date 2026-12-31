import * as T from "three";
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
const COC = "float coc(float d) { return smoothstep(0.55, 3.2, (d - foc) / foc) * k; }"; // how far out of focus: nothing until half as far again as what you look at, all of it at four times
const LEVELS = 4; // of a quarter, an eighth, a sixteenth, a thirty-second of the size
let mDown, mFirst, mUp, mAir, mEven, mLast, mAo, mHalf, mSoft, mTent, mLarge; let ao = null, soft = [], even = null, one = null;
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
    void main() { vec2 q = vUv * 2.0 - 1.0; vec3 dir = lkZ + q.x * lkX + q.y * lkY; float len = length(dir); dir /= len; float far = lkMetres(texelFetch(m, min(ivec2(gl_FragCoord.xy) * 2, textureSize(m, 0) - 1), 0).a), dist = min(far, reach);
      vec2 f = floor(gl_FragCoord.xy); float j = fract(52.9829189 * fract(dot(f, vec2(0.06711056, 0.00583715)))), c = dot(dir, lkSunDir), ph = 0.06 + 1.6 * pow(max(c, 0.0), 8.0) + 0.35 * pow(max(c, 0.0), 3.0); vec3 s = vec3(0.0); float st = dist / 16.0;
      for (int i = 0; i < 16; i++) { vec3 p = lkO + dir * st * (float(i) + j); vec4 h = shX * vec4(p, 1.0); float lit = h.x > 0.0 && h.x < 1.0 && h.y > 0.0 && h.y < 1.0 ? step(h.z - 0.002, unpackRGBAToDepth(texture2D(shM, h.xy))) : 1.0;
        float d = dens * (0.06 + 0.94 * exp(-max(p.y, 0.0) / 10.0)) * (0.6 + 0.8 * lkN(p.xz * 0.11 + vec2(lkT * 0.12, p.y * 0.2)));
        s += (sunC * lit * ph + (lampA > 0.0 ? lkVolAt(p).rgb * lampA : vec3(0.0))) * d; if (lowY.y > 0.0) s += low * exp(-max(p.y - lowY.x, 0.0) / lowY.y) * smoothstep(0.25, 0.8, lkN(p.xz * 0.5 + vec2(lkT * 0.18, p.y - lkT * 0.1))) * 0.16; }
      gl_FragColor = vec4(s * st, far); }`);
  // each ray starts at its own depth, which leaves a weave: evened out along one way then the other, among places as far as each other only
  mEven = pass({ m: tx(), way: v2() }, `uniform sampler2D m; uniform vec2 way; void main() { ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(m, 0) - 1; vec4 c = texelFetch(m, p, 0); vec3 s = c.rgb; float w = 1.0; for (int i = -4; i <= 4; i++) { if (i == 0) continue; vec4 t = texelFetch(m, clamp(p + ivec2(way) * i, ivec2(0), hi), 0); float k = exp(-float(i * i) * 0.09 - abs(t.a - c.a) / (0.05 * c.a + 0.15)); s += t.rgb * k; w += k; } gl_FragColor = vec4(s / w, c.a); }`);
  // the finest corners: what stands within 60 cm of a point hides it from the sky. Places are found again from the distances kept in the picture
  mAo = pass({ ...U, m: tx(), px: v2() }, PARS + `uniform sampler2D m; uniform vec2 px; vec3 at(vec2 uv) { vec2 q = uv * 2.0 - 1.0; return normalize(lkZ + q.x * lkX + q.y * lkY) * lkMetres(texture2D(m, uv).a); }
    void main() { vec3 p = at(vUv); float d = length(p); if (d > 90.0) { gl_FragColor = vec4(1.0); return; } vec3 r = at(vUv + vec2(px.x, 0.0)) - p, l = p - at(vUv - vec2(px.x, 0.0)), u = at(vUv + vec2(0.0, px.y)) - p, b = p - at(vUv - vec2(0.0, px.y)); vec3 n = normalize(cross(abs(dot(r, r)) < abs(dot(l, l)) ? r : l, abs(dot(u, u)) < abs(dot(b, b)) ? u : b));
      float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283, s = 0.0, rad = 0.6 / d / length(lkY) * 0.5; rad = min(rad, 0.09); vec2 asp = vec2(length(lkY) / length(lkX), 1.0);
      for (int i = 0; i < 14; i++) { float k = (float(i) + 0.5) / 14.0, a = j + float(i) * 2.39996; vec3 v = at(vUv + vec2(cos(a), sin(a)) * asp * rad * sqrt(k)) - p; float e = dot(v, v); s += max(dot(v, n) - 0.02 - 0.0012 * d, 0.0) / (e + 0.02) * smoothstep(1.0, 0.0, e / 0.9); }
      float o = max(0.0, 1.0 - s * 0.12); gl_FragColor = vec4(mix(o, 1.0, smoothstep(55.0, 90.0, d)), d / 100.0, 0.0, 1.0); }`);
  // the far ground out of focus. Half the size first, each place counting only for what it has out of focus, so that nobody in front bleeds on what is behind;
  // then a disc of twenty-two, then a small tent over the grain it leaves. In a: how far, then how much of the disc is not sky (the sky itself stays sharp: only what stands before it melts into it)
  mHalf = pass({ m: tx(), foc: { value: 27 }, k: { value: 0 } }, PARS + `uniform sampler2D m; uniform float foc, k; ${COC}
    void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2, hi = textureSize(m, 0) - 1; vec3 s = vec3(0.0); float w = 0.0, a = 0.0; for (int i = 0; i < 4; i++) { vec4 t = texelFetch(m, min(p + ivec2(i & 1, i >> 1), hi), 0); float d = lkMetres(t.a), g = coc(d) + 0.001; s += min(t.rgb, vec3(8.0)) * g; a += d * g; w += g; } gl_FragColor = vec4(s / w, a / w); }`);
  mSoft = pass({ m: tx(), px: v2(), foc: { value: 27 }, k: { value: 0 } }, PARS + `uniform sampler2D m; uniform vec2 px; uniform float foc, k; ${COC}
    void main() { vec4 c = texture2D(m, vUv); float g = coc(c.a) + 0.0005, w = g, land = c.a < 700.0 ? g : 0.0; vec3 s = c.rgb * g; for (int i = 0; i < 22; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 0.8) / 22.0); vec4 t = texture2D(m, vUv + vec2(cos(a), sin(a)) * r * px); g = coc(t.a) + 0.0005; s += t.rgb * g; w += g; if (t.a < 700.0) land += g; } gl_FragColor = vec4(s / w, land / w); }`);
  mTent = pass({ m: tx(), px: v2() }, "uniform sampler2D m; uniform vec2 px; void main() { vec4 s = vec4(0.0); for (int i = 0; i < 4; i++) s += texture2D(m, vUv + vec2(i < 2 ? -0.75 : 0.75, i == 0 || i == 2 ? -0.75 : 0.75) * px); gl_FragColor = s * 0.25; }");
  mLast = pass({ keep: { value: 0 }, ...U, m: tx(), g: tx(), a: tx(), o: tx(), f: tx(), oa: { value: 0 }, fa: { value: 0 }, foc: { value: 27 }, ga: { value: 0 }, aa: { value: 0 }, wide: { value: 0 }, px: v2(), grade: { value: 1 } }, PARS + `uniform float keep; uniform sampler2D m, g, a, o, f; uniform float ga, aa, oa, fa, foc, grade, wide; uniform vec2 px; float coc(float d) { return smoothstep(0.55, 3.2, (d - foc) / foc) * fa; }
    void main() { ivec2 at = ivec2(gl_FragCoord.xy), hi = textureSize(m, 0) - 1; vec4 c0 = texelFetch(m, at, 0); vec3 c = c0.rgb; float melt = 0.0; c0.a = lkMetres(c0.a);
      if (oa > 0.0) { float s = 0.0, w = 0.0; for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { vec4 t = texture2D(o, vUv + (vec2(float(x), float(y)) - 1.5) * px); float k = 1.0 / (0.02 + abs(t.g * 100.0 - c0.a)); s += t.r * k; w += k; } s = c0.a < 90.0 ? s / w : 1.0; s = mix(1.0, s, mix(0.6, 1.0, lkOut) / (1.0 + 0.25 * max(0.0, dot(c, vec3(0.33)) - 1.0))); c *= mix(vec3(s), vec3(1.0), (1.0 - s) * mix(vec3(0.22, 0.10, 0.04), vec3(0.16, 0.06, 0.18), lkOut)); } // (indoors every shelf is close to a pale wall: lighter there, and brown, or the walls look stained)
      // out of focus: fa is how wide the disc gets, in pixels. Under four of them it is worked out here, at full size; over, the half-size picture takes over little by little
      float r = fa > 0.0 ? coc(c0.a) : 0.0; if (r > 0.3) { float w = 1.0, land = c0.a < 700.0 ? 1.0 : 0.0; vec3 s = min(c, vec3(8.0)); for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996; vec4 t = texture2D(m, vUv + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.8) / 12.0) * min(r, 3.0) / vec2(hi + 1)); float d = lkMetres(t.a), g = min(1.0, coc(d) / r); s += min(t.rgb, vec3(8.0)) * g; w += g; if (d < 700.0) land += g; }
        vec4 b = vec4(s / w, land / w); if (wide > 0.5) b = mix(b, texture2D(f, vUv), smoothstep(2.0, 4.5, r)); melt = smoothstep(0.3, 1.0, r) * (c0.a < 700.0 ? 1.0 : smoothstep(0.0, 0.35, b.a)); c = mix(c, b.rgb, melt); }
      // the light in the air, from the four half-size places around that are as far as this one
      if (aa > 0.0) { vec2 q = gl_FragCoord.xy * 0.5 - 0.5, f = fract(q); ivec2 o = ivec2(floor(q)), top = textureSize(a, 0) - 1; vec3 s = vec3(0.0); float w = 0.0; for (int i = 0; i < 4; i++) { ivec2 e = ivec2(i & 1, i >> 1); vec4 t = texelFetch(a, clamp(o + e, ivec2(0), top), 0); float g = (e.x == 1 ? f.x : 1.0 - f.x) * (e.y == 1 ? f.y : 1.0 - f.y) / (0.03 + abs(t.a - c0.a) / c0.a) + 1e-4; s += t.rgb * g; w += g; } c += s / w; }
      if (ga > 0.0) c += texture2D(g, vUv).rgb * ga;
      if (grade > 0.5) c = lkGrade(c); else c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(0.41666)) - 0.055, step(0.0031308, c));
      gl_FragColor = vec4(c + (lkH(gl_FragCoord.xy + fract(lkT)) - 0.5) / 255.0, keep > 0.5 ? melt : 1.0); }`); // (keep: the enlargement comes next and asks where it is soft. On the canvas a picture is opaque)
  // on a dense screen the page enlarges the game's picture in hard squares, and that is wanted: but a blur made of squares is no blur. So it is enlarged here: hard where it is sharp, melting (a cubic, in four reads) where it is out of focus
  mLarge = pass({ m: tx() }, `uniform sampler2D m; void main() { vec2 z = vec2(textureSize(m, 0)), q = vUv * z; vec4 h = texelFetch(m, min(ivec2(q), ivec2(z) - 1), 0); vec3 c = h.rgb; if (h.a > 0.01) { vec2 i = floor(q - 0.5), f = q - 0.5 - i, f2 = f * f, f3 = f2 * f, w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3, a = w0 + w1, b = w2 + w3, p = (i - 0.5 + w1 / a) / z, r = (i + 1.5 + w3 / b) / z;
      c = mix(c, (texture2D(m, p).rgb * a.x + texture2D(m, vec2(r.x, p.y)).rgb * b.x) * a.y + (texture2D(m, vec2(p.x, r.y)).rgb * a.x + texture2D(m, r).rgb * b.x) * b.y, h.a); } gl_FragColor = vec4(c, 1.0); }`);
  ST.listen.push(() => { if (!full()) drop(); shadows(); });
}
function drop() { for (const t of [main, one, air, even, ao, ...soft, ...glow]) t?.dispose(); main = one = air = even = ao = null; glow = []; soft = []; dropMirror(); size = [0, 0]; }
function fit(w, h) {
  if (size[0] === w && size[1] === h && main) return; drop(); size = [w, h]; const o = { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false };
  main = new T.WebGLRenderTarget(w, h, { ...o, minFilter: T.LinearFilter, depthBuffer: true, resolveDepthBuffer: false, samples: SMOOTH ? 4 : 0 });
  for (let i = 1; i <= LEVELS; i++) glow.push(new T.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), { ...o, format: T.RGBFormat, type: T.UnsignedInt101111Type }));
  ao = new T.WebGLRenderTarget(w >> 1, h >> 1, { ...o, type: T.UnsignedByteType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); soft = [0, 1].map(() => new T.WebGLRenderTarget(w >> 1, h >> 1, o));
  [air, even] = [0, 1].map(() => new T.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), o));
}
// the sun's shadows: 170 m on 2048 texels are 8 cm each, steps you can count when the sun is low; the full tier doubles them
function shadows() { const n = full() ? 4096 : 2048, h = sun.shadow; if (h.mapSize.x === n) return; h.mapSize.set(n, n); h.map?.dispose(); h.map = null; R.shadowMap.needsUpdate = true; }
const draw = (mat, to) => { Q.material = mat; R.setRenderTarget(to); R.render(QS, QC); };
const V2 = new T.Vector2();
// the canvas is as fine as the screen, the renderer is not told: the world, its points of light, the outlines go on being drawn at the game's own size
let larger = false;
export function dense() {
  const k = full() ? Math.min(4, Math.max(1, S.px * devicePixelRatio)) : 1, c = R.domElement; R.getSize(V2); const w = Math.floor(V2.x * k), h = Math.floor(V2.y * k); larger = k > 1;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; R.setViewport(0, 0, w, h); }
}
// odd: this picture is the mirror's turn, the next one the shadows'
export function drawFull(odd) {
  R.getDrawingBufferSize(V2); fit(V2.x, V2.y); const reset = R.info.autoReset, clear = R.autoClear; R.shadowMap.needsUpdate = !mirrorFrame(V2.x, V2.y, odd) || !odd; // (no water in sight: the shadows have every picture)
  R.setRenderTarget(main); R.render(scene, cam); R.info.autoReset = false; R.autoClear = false; // (what the counters say is the kingdom's cost, plus these few triangles)
  if (on("contact")) { mAo.uniforms.m.value = main.texture; mAo.uniforms.px.value.set(2 / V2.x, 2 / V2.y); draw(mAo, ao); }
  // the far ground goes soft: barely when you play, plainly when the camera stands back and the kingdom should look like a model on a table. Not in a show nor in a film (what they show IS far), never the sky
  const focus = Math.max(4, camTarget.distanceTo(cam.position)), blur = on("flou") && !S.room && !S.st && !S.intro && !CINE.cur && !ZM.shows.size ? (0.12 + 0.8 * Math.min(1, Math.max(0, (focus - 45) / 60))) * 12 * (V2.y / 900) : 0, wide = blur > 2.4; // (in pixels, for a window of 900)
  if (wide) {
    for (const p of [mHalf, mSoft]) { p.uniforms.foc.value = focus; p.uniforms.k.value = 1; } mHalf.uniforms.m.value = main.texture; draw(mHalf, soft[0]);
    mSoft.uniforms.m.value = soft[0].texture; mSoft.uniforms.px.value.set(blur / V2.x, blur / V2.y); draw(mSoft, soft[1]); mTent.uniforms.m.value = soft[1].texture; mTent.uniforms.px.value.set(1 / soft[1].width, 1 / soft[1].height); draw(mTent, soft[0]);
  }
  if (on("eclat")) {
    mFirst.uniforms.m.value = main.texture; mFirst.uniforms.px.value.set(1 / V2.x, 1 / V2.y); draw(mFirst, glow[0]);
    for (let i = 1; i < LEVELS; i++) { mDown.uniforms.m.value = glow[i - 1].texture; mDown.uniforms.px.value.set(1 / glow[i - 1].width, 1 / glow[i - 1].height); draw(mDown, glow[i]); }
    for (let i = LEVELS - 1; i > 0; i--) { mUp.uniforms.m.value = glow[i].texture; mUp.uniforms.px.value.set(1 / glow[i].width, 1 / glow[i].height); mUp.uniforms.k.value = 0.85; draw(mUp, glow[i - 1]); }
  }
  if (on("rayons") && sun.shadow.map) {
    const u = mAir.uniforms; u.m.value = main.texture; u.shM.value = sun.shadow.map.texture; u.shX.value.copy(sun.shadow.matrix); u.sunC.value.copy(sun.color).multiplyScalar(sun.intensity);
    u.dens.value = S.room ? 0.006 : 0.0007 + 0.0035 * U.lkMist.value; const deep = deepHere(); u.lampA.value = deep ? 0.55 : U.lkNight.value * (S.room ? 0.6 : 3.2); if (deep) { u.low.value.set(...deep[0]); u.lowY.value.set(deep[2], deep[1]); u.dens.value = 0.012; } else u.lowY.value.y = 0; u.reach.value = S.room ? 40 : 95; draw(mAir, air);
    for (const [from, to, x, y] of [[air, even, 1, 0], [even, air, 0, 1]]) { mEven.uniforms.m.value = from.texture; mEven.uniforms.way.value.set(x, y); draw(mEven, to); }
  }
  const u = mLast.uniforms; u.m.value = main.texture; u.g.value = glow[0].texture; u.ga.value = on("eclat") ? 0.42 : 0; u.a.value = air.texture; u.aa.value = on("rayons") ? 1 : 0; u.px.value.set(1 / air.width, 1 / air.height); u.o.value = ao.texture; u.oa.value = on("contact") ? 1 : 0; u.f.value = soft[0].texture; u.wide.value = wide ? 1 : 0; u.fa.value = blur; u.foc.value = focus; u.grade.value = on("etalonnage") ? 1 : 0;
  u.keep.value = larger ? 1 : 0;
  if (larger) { one ??= new T.WebGLRenderTarget(V2.x, V2.y, { depthBuffer: false, generateMipmaps: false }); draw(mLast, one); mLarge.uniforms.m.value = one.texture; draw(mLarge, null); } else { one?.dispose(); one = null; draw(mLast, null); }
  R.info.autoReset = reset; R.autoClear = clear;
}
