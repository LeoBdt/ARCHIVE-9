import { REDUCED, T, rng } from "../engine/boot.js";
import { MAT, R, S, WIN_DARK, WIN_LIT, add, cam, scene, simT } from "../engine/three-setup.js";
import { surfShade } from "../engine/surfaces.js";
import { onStreet } from "./town.js";
import { CROP_U, inCastle, inMoat, inWater } from "./land.js";
import { units } from "../actors/units.js";
import { buildings, flags, riders, stations } from "./buildings.js";
import { nightOnly } from "./surroundings.js";
import { bodies, movers, player, visitors } from "../actors/people.js";
import { sparks } from "../data/flows.js";
import { MOTES, clouds, dome, motes, skyCur, sunDisc } from "./sky.js";
import { WHITE, WXS, bolt, boltHalo } from "./weather.js";
import { LPOOL } from "./lights.js";
import { camTarget, puffs } from "../engine/loop.js";
import { atOnce } from "../engine/slices.js";
import { readBack, shaders, written } from "../engine/card.js";

/* ---------- what the weather does to the world: rain, splashes, drips, wet ground and puddles, cloud shadows, mist ----------
   Everything runs on the graphics card and asks one picture: the world seen from straight above, once (the height of the first thing the sky meets,
   every half metre). A drop is drawn above that height only, so it never rains in a room, a cave or under an awning, and through a window
   you see it fall outside. The camera's rules (86-camera.js) have nothing to do here: nothing below is solid. */
const TOP = { N: 1024, W: 512, H: null, tex: { value: null }, low: { value: null }, done: false };
export let FALL_U;
// the prevailing wind: from the west, a little to the south (the flags' cloth already points east)
let WIND;
const topAt = (x, z) => { const { N, W, H } = TOP, i = Math.floor(((x + W / 2) / W) * N), j = Math.floor(((z + W / 2) / W) * N); return !H || i < 0 || j < 0 || i >= N || j >= N ? 0 : H[(j * N + i) * 2]; };

// the picture from above: every opaque thing that does not move (no people, no cloud, no glass, no invisible click box)
function* topShot(ahead) {
  TOP.done = true; const { N, W } = TOP, off = [], masks = [], hide = (o) => { if (o.visible) { o.visible = false; off.push(o); } };
  [player, ...visitors, ...units, ...clouds, ...puffs, ...sparks, ...nightOnly, ...riders, ...stations.map((s) => s.marker), dome, sunDisc, bolt, boltHalo].forEach((o) => o && hide(o)); for (const [o] of bodies) hide(o); for (const m of movers) hide(m.o);
  scene.traverse((o) => { const m = o.material; if (o.isPoints || o.isSprite || o.isLine) return hide(o); if (m && !Array.isArray(m) && (m.transparent || !m.colorWrite || o.userData.ghost)) { masks.push([o, o.layers.mask]); o.layers.mask = 0; } });
  const view = new T.OrthographicCamera(-W / 2, W / 2, W / 2, -W / 2, 1, 400), rt = new T.WebGLRenderTarget(N, N, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  view.position.set(0, 300, 0); view.up.set(0, 0, -1); view.lookAt(0, 0, 0);
  // the height in two bytes, from -10 to 190
  const mat = new T.ShaderMaterial({ blending: T.NoBlending, side: T.DoubleSide, vertexShader: "varying float vY; void main() {\n#include <begin_vertex>\n#include <project_vertex>\nvec4 q = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nq = instanceMatrix * q;\n#endif\nvY = (modelMatrix * q).y; }", fragmentShader: "varying float vY; void main() { float h = floor(clamp((vY + 10.0) / 200.0, 0.0, 1.0) * 65535.0 + 0.5), a = floor(h / 256.0); gl_FragColor = vec4(a / 255.0, (h - a * 256.0) / 255.0, 0.0, 1.0); }" });
  if (ahead) { yield* shaders(rt, view, mat); yield* written(); }
  const bg = scene.background, fog = scene.fog, auto = R.shadowMap.autoUpdate, cc = R.getClearColor(new T.Color()), ca = R.getClearAlpha(), buf = new Uint8Array(N * N * 4);
  scene.background = null; scene.fog = null; scene.overrideMaterial = mat; R.shadowMap.autoUpdate = false; R.setClearColor(0, 0);
  R.setRenderTarget(rt); R.clear(); R.render(scene, view); R.setRenderTarget(null);
  scene.background = bg; scene.fog = fog; scene.overrideMaterial = null; R.shadowMap.autoUpdate = auto; R.shadowMap.needsUpdate = true; R.setClearColor(cc, ca);
  for (const o of off) o.visible = true; for (const [o, m] of masks) o.layers.mask = m;
  if (ahead) yield* readBack(rt, N, N, buf); else R.readRenderTargetPixels(rt, 0, 0, N, N, buf); rt.dispose(); mat.dispose();
  // two numbers a cell: the height, and what is there (0 land, 0.1 paving, where puddles gather more, 0.4 a bridge, where none does, 1 water, 2 a house: whatever is lower than its roof is indoors)
  const H = (TOP.H = new Float32Array(N * N * 2)), s = W / N, low = new Float32Array(128 * 128);
  for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) {
    const a = ((N - 1 - j) * N + i) * 4, k = (j * N + i) * 2, y = ((buf[a] * 256 + buf[a + 1]) / 65535) * 200 - 10, x = (i + 0.5) * s - W / 2, z = (j + 0.5) * s - W / 2; H[k] = y;
    if (y < -0.3 && y > -0.7 && (inMoat(x, z) || inWater(x, z))) H[k + 1] = 1; else if (y > -0.3 && y < 0.4) H[k + 1] = inMoat(x, z) || inWater(x, z) ? 0.4 : inCastle(x, z) || onStreet(x, z) ? 0.1 : 0;
    if (y < -0.3) low[(j >> 3) * 128 + (i >> 3)] += 1 / 64;
  }
  yield; for (const b of buildings) if (!b.airy && b.kind !== "crypt" && !b.deep) for (let z = b.z0; z < b.z0 + b.d; z += s, yield) for (let x = b.x0; x < b.x0 + b.w; x += s) { const i = Math.floor((x + W / 2) / s), j = Math.floor((z + W / 2) / s); if (i >= 0 && j >= 0 && i < N && j < N) H[(j * N + i) * 2 + 1] = 2; }
  const tex = new T.DataTexture(H, N, N, T.RGFormat, T.FloatType); tex.needsUpdate = true; TOP.tex.value = tex;
  // where the mist lies: over the water and the pits, spreading some 12 m around (three passes over cells of 4 m)
  let L = low; for (let n = 0; n < 3; n++) { const o = new Float32Array(L.length); for (let j = 1; j < 127; j++) for (let i = 1; i < 127; i++) { let v = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) v += L[(j + b) * 128 + i + a]; o[j * 128 + i] = v / 9; } L = o; }
  const lt = new T.DataTexture(Uint8Array.from(L, (v) => Math.min(255, v * 255)), 128, 128, T.RedFormat, T.UnsignedByteType); lt.minFilter = lt.magFilter = T.LinearFilter; lt.needsUpdate = true; TOP.low.value = lt;
}

// shared by every shader below. Shapes are cut on the world's own pixels (a quarter of a metre)
let WX_GLSL;

/* --- what falls. An empty line object holds it: the map's photo hides every line (mapClean), so it hides the rain --- */
let FALL_ROOT;
const QUAD = [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0];
function fallMesh(n, attrs, vertexShader, fragmentShader, extra = {}) {
  const g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(QUAD, 3)); for (const [k, size, data] of attrs) g.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(data), size)); g.instanceCount = n;
  const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: FALL_U, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: WX_GLSL + vertexShader, fragmentShader, ...extra })); m.frustumCulled = false; m.raycast = () => { /* the pointer goes through */ }; m.renderOrder = 13; FALL_ROOT.add(m); return m;
}
const seeds = (n, k, s0) => { const r = rng(s0); return Array.from({ length: n * k }, () => r()); };
// a streak between two points of the world, `px` pixels of the game's own low resolution wide: never less than one, so it never flickers out.
// Near a lamp it takes the lamp's light: that is what shows rain at night
const STREAK = `uniform vec2 uRes; uniform float uDay; uniform vec4 uL[12]; uniform vec3 uLc[12];
  vec4 streak(vec3 a, vec3 b, float px) { vec4 p = projectionMatrix * viewMatrix * vec4(a, 1.0), q = projectionMatrix * viewMatrix * vec4(b, 1.0); if (p.w < 0.6 || q.w < 0.6) return vec4(2.0, 2.0, 2.0, 1.0);
    vec2 d = (q.xy / q.w - p.xy / p.w) * uRes; float l = length(d); d = l > 0.01 ? d / l : vec2(0.0, 1.0); vec4 o = mix(p, q, position.y); o.xy += vec2(-d.y, d.x) * position.x * px / uRes * o.w; return o; }
  vec3 lamps(vec3 p) { vec3 c = vec3(0.0); for (int i = 0; i < 12; i++) { float d = distance(p, uL[i].xyz); c += uLc[i] * uL[i].w / (1.0 + d * d * 0.18); } return min(c, vec3(0.75)); }
`;
// 3400 drops (half of them in light rain) in a box of 64 × 64 × 34 m in front of the camera
const RAIN_N = 3400, RAIN_W = 64, RAIN_H = 34;
let rain;
// splashes: each lives half a second somewhere in 40 × 40 m around you, on whatever the rain meets there: a crown of drops on the ground, a ring on water and puddles
const SPLASH_N = 700;
let splash;
// drips: laid once, along every eave, one every 0.8 m; each falls with gravity from the edge to what is below, then waits for the next one
let drips = null;
function dripLay() {
  const out = [], r = rng(41);
  for (const b of buildings) {
    if (b.kind === "crypt") continue; const edges = [];
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const len = nx ? b.d : b.w; for (let u = 0.4; u < len; u += 0.8) {
        // from the wall outwards until the roof stops: a fall of 1.5 m or more within 3 m
        const x = nx ? b.x0 + (nx > 0 ? b.w : 0) : b.x0 + u, z = nx ? b.z0 + u : b.z0 + (nz > 0 ? b.d : 0);
        for (let t = -0.3; t < 3; t += 0.25) { const y = topAt(x + nx * t, z + nz * t), X = x + nx * (t + 0.4), Z = z + nz * (t + 0.4), y1 = topAt(X, Z); if (y > 1.8 && y - y1 > 1.5) { edges.push([X, y, Z, y1]); break; } }
      }
    }
    // the eaves are the low edges: water does not run off a gable
    const lo = Math.min(...edges.map((e) => e[1])); for (const e of edges) if (e[1] < lo + 1.2) out.push([...e, r(), r()]);
  }
  drips = fallMesh(out.length, [["aP", 4, out.flatMap((e) => e.slice(0, 4))], ["aR", 2, out.flatMap((e) => e.slice(4))]], STREAK + `attribute vec4 aP; attribute vec2 aR; uniform vec3 uCam; varying vec3 vC;
  void main() {
    float h = aP.y - 0.3 - aP.w, fall = sqrt(2.0 * h / 9.8), per = fall + (0.25 + aR.y * 1.6) / (0.25 + uWet), t = mod(uT + aR.x * 9.0, per), y = aP.y - 0.3 - 4.9 * t * t, dist = distance(aP.xyz, uCam);
    if (t > fall || dist > 70.0 || aR.y > uWet * 1.4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 p = vec3(aP.x, max(y, aP.w), aP.z); gl_Position = streak(p, p + vec3(0.0, max(0.22, 0.05 * 9.8 * t), 0.0), clamp(16.0 / dist, 1.0, 1.8));
    vC = vec3(0.86, 0.94, 1.0) * mix(0.7, 1.0, uDay) + lamps(p) * vec3(1.0, 0.8, 0.5);
  }`, `varying vec3 vC; void main() { gl_FragColor = vec4(vC, 0.85); }`);
}
// mist: three sheets over the low places, cut on half metres in five steps, sliding with the wind
let mists;

/* --- every frame (called by the sky, 61-weather.js) --- */
let FALL_D;
/** The picture from above and what is laid by it, once. Under the loading screen the graphics card is not waited for (ahead). */
export function* fallAhead(ahead = true) { if (TOP.done) return; yield* topShot(ahead); yield; dripLay(); }
export function fallTick(dt) {
  atOnce(fallAhead(false));
  const w = WXS.cur, U = FALL_U, blow = w.wind + WXS.gust * 0.8, sky = skyCur.sky[1];
  U.uT.value = simT; U.uWet.value = WXS.wet; U.uRain.value = w.rain; U.uShade.value = w.shade; U.uGrey.value = w.g * (0.4 - 0.25 * skyCur.lamp); U.uMist.value = w.mist; U.uDay.value = 1 - skyCur.lamp;
  U.uFog.value.copy(scene.fog?.color ?? sky).lerp(WHITE, 0.25 * (1 - skyCur.lamp)); U.uSky.value.copy(scene.fog?.color ?? sky).multiplyScalar(1 / (1 + 2.5 * WXS.flash)); // a puddle does not turn white under a flash
  U.uSpeed.value = 13 + 9 * w.rain; U.uWind.value.copy(WIND).multiplyScalar(1 + 9 * blow); U.uFell.value += U.uSpeed.value * dt; U.uBlown.value.addScaledVector(U.uWind.value, dt);
  // the box stands in front of the camera, so that you look through it at any zoom
  U.uCam.value.copy(cam.position); cam.getWorldDirection(FALL_D); U.uC.value.copy(cam.position).addScaledVector(FALL_D, Math.min(26, cam.position.distanceTo(camTarget) + 4)); U.uC.value.y = Math.max(camTarget.y, U.uC.value.y);
  U.uRes.value.set(Math.ceil(innerWidth / S.px), Math.ceil(innerHeight / S.px));
  LPOOL.forEach((l, i) => { U.uL.value[i].set(l.position.x, l.position.y, l.position.z, Math.min(1, l.intensity / 24)); U.uLc.value[i].copy(l.color); });
  rain.visible = w.rain > 0.01; rain.geometry.instanceCount = Math.round(RAIN_N * Math.min(1, w.rain) ** 0.75); splash.visible = w.rain > 0.05; splash.geometry.instanceCount = Math.round(SPLASH_N * Math.min(1, w.rain));
  drips.visible = WXS.wet > 0.05; for (const m of mists) { m.visible = w.mist > 0.01; m.position.x = Math.round(camTarget.x); m.position.z = Math.round(camTarget.z); }
  motes.geometry.setDrawRange(0, w.rain > 0.2 ? 0 : MOTES); // no pollen, no firefly in the rain
  // what already moves in the wind moves more: crops (their sway), flags, smoke
  CROP_U.uW.value = 1 + 2.2 * blow;
  if (!REDUCED) flags.forEach((f, i) => { if (f.parent && f.parent !== scene) f.parent.rotation.y = blow * (Math.sin(simT * 8.5 + i * 1.7) * 0.22 + Math.sin(simT * 13 + i) * 0.1); });
  if (blow > 0.05) for (const p of puffs) if (p.position.y > 4) { p.position.x += WIND.x * blow * 3.5 * dt; p.position.z += WIND.y * blow * 3.5 * dt; }
}

export function init() {
FALL_U = { uTop: TOP.tex, uLow: TOP.low, uT: { value: 0 }, uWet: { value: 0 }, uShade: { value: 0 }, uGrey: { value: 0 }, uSky: { value: new T.Color() }, uMist: { value: 0 }, uFog: { value: new T.Color() },
  uC: { value: new T.Vector3() }, uCam: { value: new T.Vector3() }, uRes: { value: new T.Vector2(1, 1) }, uFell: { value: 0 }, uBlown: { value: new T.Vector2() }, uSpeed: { value: 14 }, uWind: { value: new T.Vector2() }, uDay: { value: 1 }, uRain: { value: 0 },
  uL: { value: Array.from({ length: 12 }, () => new T.Vector4()) }, uLc: { value: Array.from({ length: 12 }, () => new T.Color()) } };
// the prevailing wind: from the west, a little to the south (the flags' cloth already points east)
WIND = new T.Vector2(0.94, 0.34);

// shared by every shader below. Shapes are cut on the world's own pixels (a quarter of a metre)
WX_GLSL = `uniform sampler2D uTop; uniform float uT, uWet;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.0), f.x), f.y); }
  vec2 topAt(vec2 p) { return texture2D(uTop, p / ${TOP.W}.0 + 0.5).rg; }
  float puddle(vec2 p, float kind) { p = floor(p * 4.0) / 4.0; return step(kind, 0.2) * step(mix(1.0, kind > 0.05 ? 0.67 : 0.75, uWet), vn(p * 0.23) * 0.75 + vn(p * 0.9 + 7.0) * 0.25); }
`;
/* --- the ground: darker where it is wet, puddles that hold the sky, the clouds' shadows. One material wears all of it (MAT, the voxels') --- */
MAT.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, FALL_U);
  s.vertexShader = "varying vec3 vWx; varying float vUp;\n" + s.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
    { vec4 q = vec4(transformed, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
      q = instanceMatrix * q; n = mat3(instanceMatrix) * n;
    #endif
    vWx = (modelMatrix * q).xyz; vUp = normalize(mat3(modelMatrix) * n).y; }`);
  s.fragmentShader = "varying vec3 vWx; varying float vUp; uniform float uShade, uGrey; uniform vec3 uSky;\n" + WX_GLSL + s.fragmentShader.replace("#include <opaque_fragment>", `
    if (uWet + uShade + uGrey > 0.001) {
      vec2 top = topAt(vWx.xz); float under = step(vWx.y, top.x - 0.35), indoors = under * step(1.5, top.y), up = step(0.5, vUp);
      // what the sky meets turns darker, as wet stone does; walls take a little of it, what is sheltered nothing
      outgoingLight *= 1.0 - uWet * (up * (1.0 - under) * 0.34 + (1.0 - up) * (1.0 - indoors) * 0.14);
      // under a covered sky colours lose part of their strength
      outgoingLight = mix(outgoingLight, dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.95, 1.0, 1.08), uGrey * (1.0 - indoors));
      // four steps of shadow, sliding with the wind over patches of 40 m
      float c = floor(smoothstep(0.42, 0.72, vn((floor(vWx.xz * 2.0) / 2.0 - vec2(uT * 1.1, uT * 0.4)) / 40.0)) * 4.0 + 0.5) / 4.0; outgoingLight *= 1.0 - uShade * (1.0 - indoors) * c * 0.3;
      if (up > 0.5 && under < 0.5 && top.y < 0.5 && abs(vWx.y - 0.08) < 0.2) outgoingLight = mix(outgoingLight, uSky, puddle(vWx.xz, top.y) * 0.42);
    }
    #include <opaque_fragment>`);
  surfShade(s); // the grain of what is built: 12-surfaces.js
};
MAT.needsUpdate = true;
// the panes: rain runs down them, seen from both sides (it is what says « it rains » from inside), and by day they hold a duller sky
for (const m of [WIN_LIT, WIN_DARK]) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, FALL_U);
    s.vertexShader = "varying vec3 vWx;\n" + s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vWx = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = "varying vec3 vWx; uniform float uRain, uDay, uGrey;\n" + WX_GLSL + s.fragmentShader.replace("#include <opaque_fragment>", `
      outgoingLight *= 1.0 - uGrey * uDay * 1.4;
      if (uRain > 0.01) {
        // tracks 10 cm wide, each with its own pace; the drop is paler, the water behind it darker
        float u = floor((vWx.x + vWx.z) * 10.0), k = h21(vec2(u, 3.7)), v = fract(floor(vWx.y * 16.0) / 16.0 * 0.55 + uT * (0.25 + k * 0.5) + k * 9.0), on = step(h21(vec2(u, 8.1)), 0.35 + 0.45 * uRain);
        float drop = on * step(v, 0.07), trail = on * step(0.07, v) * step(v, 0.45);
        outgoingLight = mix(outgoingLight, vec3(0.10, 0.15, 0.24) * mix(0.5, 1.0, uDay), trail * 0.7); outgoingLight = mix(outgoingLight, vec3(0.85, 0.93, 1.0), drop); diffuseColor.a = max(diffuseColor.a, max(drop * 0.85, trail * 0.55));
      }
      #include <opaque_fragment>`);
  };
  m.needsUpdate = true;
}

/* --- what falls. An empty line object holds it: the map's photo hides every line (mapClean), so it hides the rain --- */
FALL_ROOT = add(new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial())); FALL_ROOT.frustumCulled = false; FALL_ROOT.raycast = () => { /* the pointer goes through */ };
rain = fallMesh(RAIN_N, [["aS", 4, seeds(RAIN_N, 4, 300)]], STREAK + `attribute vec4 aS; uniform vec3 uC, uCam; uniform float uFell, uSpeed, uRain; uniform vec2 uBlown, uWind; varying vec4 vC; varying float vK;
  void main() {
    float k = 0.85 + aS.w * 0.3, W = ${RAIN_W}.0, H = ${RAIN_H}.0; vec3 lo = uC - vec3(W, 20.0, W) * 0.5;
    vec3 p = vec3(aS.x * W + uBlown.x, aS.y * H - uFell * k, aS.z * W + uBlown.y); p = lo + mod(p - lo, vec3(W, H, W));
    vec2 top = topAt(p.xz); float dist = distance(p, uCam); vK = position.y;
    if (p.y < top.x || dist < 2.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    // the tail: where the drop was a twelfth of a second ago (the smear of an eye), longer when it falls faster
    vec3 tail = p + vec3(-uWind.x, uSpeed * k, -uWind.y) * 0.085;
    gl_Position = streak(p, tail, clamp(20.0 / dist, 1.0, 2.2));
    // three in four are pale (they read on the ground), one is dark (it reads on the sky)
    vec3 c = aS.w < 0.75 ? vec3(0.80, 0.89, 1.0) : vec3(0.30, 0.38, 0.52); vC = vec4(c * mix(0.7, 1.0, uDay) + lamps(p) * vec3(1.0, 0.8, 0.5), clamp(0.85 - dist * 0.009, 0.3, 0.75) * (0.75 + 0.25 * uRain));
    // the box of rain has no edge: a drop fades over the last 30 % of the way to its sides and over its top quarter (it was a block cut
    // sharp at 32 m, seen as soon as the camera stands back). Nothing more is drawn: the same drops, their alpha only
    vec3 e = abs(p - (lo + vec3(W, H, W) * 0.5)) / (vec3(W, H, W) * 0.5); vC.a *= (1.0 - smoothstep(0.7, 1.0, max(e.x, e.z))) * (1.0 - smoothstep(0.5, 1.0, (p.y - lo.y) / H * 2.0 - 1.0));
  }`, `varying vec4 vC; varying float vK; void main() { gl_FragColor = vec4(vC.rgb, vC.a * (vK < 0.5 ? 1.0 : vK < 0.8 ? 0.6 : 0.3)); }`);
splash = fallMesh(SPLASH_N, [["aS", 4, seeds(SPLASH_N, 4, 77)]], STREAK + `attribute vec4 aS; uniform vec3 uC, uCam; varying vec2 vQ; varying float vF, vRing; varying vec3 vC;
  void main() {
    float per = 0.42 + aS.w * 0.2, t = uT / per + aS.z, n = floor(t), W = 40.0; vF = fract(t); vQ = vec2(position.x * 0.5 + 0.5, position.y);
    vec2 r = vec2(h21(vec2(n * 0.137 + aS.x * 91.0, aS.y * 57.0)), h21(vec2(aS.y * 83.0, n * 0.173 + aS.x * 39.0))) * W, lo = uC.xz - W * 0.5, p = lo + mod(r - lo, vec2(W));
    vec2 top = topAt(p); float dist = distance(vec3(p.x, top.x, p.y), uCam); vRing = top.y > 0.5 && top.y < 1.5 ? 1.0 : top.y < 0.5 && abs(top.x - 0.08) < 0.2 ? puddle(p, top.y) : 0.0;
    float s = max(vRing > 0.5 ? 0.42 : 0.26, dist * (vRing > 0.5 ? 0.013 : 0.011)); vec3 w = vec3(p.x, top.x + 0.06, p.y);
    s *= 1.0 - smoothstep(0.7, 1.0, max(abs(p.x - uC.x), abs(p.y - uC.z)) / (W * 0.5)); // like the rain: they shrink to nothing towards the edge of their square
    if (vRing > 0.5) { w.xz += vec2(position.x, position.y * 2.0 - 1.0) * s; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }
    else { vec4 v = viewMatrix * vec4(w, 1.0); v.xy += vec2(position.x, position.y * 1.5) * s; gl_Position = projectionMatrix * v; }
    if (top.x < -5.0 || dist < 6.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vC = vec3(0.84, 0.92, 1.0) * mix(0.7, 1.0, uDay) + lamps(w) * vec3(1.0, 0.8, 0.5);
  }`, `varying vec2 vQ; varying float vF, vRing; varying vec3 vC;
  void main() {
    float a = 0.0;
    if (vRing > 0.5) { vec2 g = (floor(vQ * 11.0) + 0.5) / 11.0 * 2.0 - 1.0; a = step(abs(length(g) - (0.2 + 0.7 * vF)), 0.13) * (1.0 - vF) * 0.9; }
    else { vec2 g = floor(vQ * vec2(7.0, 5.0)); float x = abs(g.x - 3.0), y = g.y; a = vF < 0.3 ? step(x, 0.5) * step(y, 2.5) : vF < 0.62 ? step(abs(x - 1.0 - step(1.5, y)), 0.1) * step(y, 3.0) : step(abs(x - 3.0), 0.1) * step(abs(y - 1.0), 0.1) + step(abs(x - 2.0), 0.1) * step(y, 0.5); a *= 0.9 - 0.4 * vF; }
    if (a < 0.02) discard; gl_FragColor = vec4(vC, a);
  }`);
// mist: three sheets over the low places, cut on half metres in five steps, sliding with the wind
mists = [-0.2, 0.4, 1].map((y, i) => {
  const g = new T.PlaneGeometry(240, 240); g.rotateX(-Math.PI / 2);
  const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { ...FALL_U, uI: { value: i } }, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: "varying vec3 vP; void main() { vec4 q = modelMatrix * vec4(position, 1.0); vP = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }",
    fragmentShader: WX_GLSL + `uniform sampler2D uLow; uniform float uMist, uI; uniform vec3 uFog, uC; varying vec3 vP;
    void main() { vec2 p = floor(vP.xz * 2.0) / 2.0, top = topAt(vP.xz); if (top.y > 1.5 || top.x > vP.y + 14.0) discard;
      float w = texture2D(uLow, p / ${TOP.W}.0 + 0.5).r, n = vn(p * 0.07 - vec2(uT * 0.09, uT * 0.03) + uI * 17.0) * 0.7 + vn(p * 0.21 + uT * 0.05 + uI * 5.0) * 0.3;
      float a = floor(smoothstep(0.06, 0.45, w) * smoothstep(0.32, 0.75, n) * 5.0 + 0.5) / 5.0 * uMist * 0.42 * (1.0 - smoothstep(90.0, 118.0, distance(p, uC.xz))); if (a < 0.02) discard;
      gl_FragColor = vec4(uFog, a);
      #include <colorspace_fragment>
    }` }));
  m.position.y = y; m.renderOrder = 3 + i; m.frustumCulled = false; m.raycast = () => { /* the pointer goes through */ }; FALL_ROOT.add(m); return m;
});

/* --- every frame (called by the sky, 61-weather.js) --- */
FALL_D = new T.Vector3();
}
