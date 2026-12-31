import * as T from "three";
import { MAT, R, scene } from "../engine/three-setup.js";
import { PARS, VOL } from "./glsl.js";
import { ABOVE } from "./above.js";
import { MIRROR } from "./mirror.js";
import { POOLS } from "./pools.js";
import { ST, U, any, full, on, shaderKey } from "./state.js";

/* ---------- how a material of the game takes the look ----------
   The world is drawn by three.js's own materials (Lambert for what is lit, Basic for what glows), most of it by ONE of them (MAT). Nothing is
   replaced: each keeps its hooks, and ours runs last and rewrites a few lines of the text three.js is about to compile. With every family off
   nothing is rewritten and the text is the game's own, so the picture is too.
   Only what stands in the kingdom is touched: its scene has a fog, the shop's and the wardrobe's little scenes and the map's photo have none
   (USE_FOG), and other renderers are left alone. */
const worn = new WeakSet(), special = new Map(), extras = [], glows = new WeakMap(), list = new Set();
export const wearAs = (mat, fn) => special.set(mat, fn); // a material the look draws its own way (water, sky, clouds)
export const wearVoxel = (fn) => extras.push(fn); // what a family adds to the voxels' material
export const glowOf = (mat, k) => glows.set(mat, { value: k }); // how much brighter than white a glowing thing burns, in the full tier (only what has a colour: a speech bubble or a clock's face is paper, not a lamp)
const ONE = { value: 1 };

const LIGHTS = `
#ifdef LK_WET
vec3 lkGleam = vec3(0.0);
#endif
vec3 geometryPosition = -vViewPosition, geometryNormal = normal, geometryViewDir = normalize(vViewPosition), geometryClearcoatNormal = vec3(0.0);
mat3 lkI = transpose(mat3(viewMatrix)); vec3 lkP = lkI * geometryPosition + cameraPosition, lkW = lkI * normal; IncidentLight directLight; float lkSunK = 0.0;
#ifdef LK_LEAFY
  float lkLeaf = step(3.5, vNsF) * (1.0 - step(5.5, vNsF)) + step(10.5, vNsF) * (1.0 - step(12.5, vNsF));
#else
  float lkLeaf = 0.0;
#endif
vec4 lkV = vec4(0.0, 0.0, 0.0, 1.0);
#if defined(LK_AO) || defined(LK_LAMP)
  #ifdef LK_VQ
    lkV = lkVq;
  #else
    lkV = lkVolAt(lkP + lkW * 0.8);
  #endif
#endif
#ifdef LK_AO
  float lkOpen = mix(1.0, lkV.a, lkAo);
#else
  float lkOpen = 1.0;
#endif
#if (NUM_POINT_LIGHTS > 0)
  PointLight pointLight; if (lkLit > 0.5) {
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    pointLight = pointLights[i];
    if (pointLight.color.r + pointLight.color.b > 0.0 && dot(pointLight.position - geometryPosition, pointLight.position - geometryPosition) < pointLight.distance * pointLight.distance) { // a dark or a far lamp costs a test, no more
      getPointLightInfo(pointLight, geometryPosition, directLight);
      #ifdef LK_WET
        if (lkWet > 0.01) lkGleam += directLight.color * lkGloss(directLight.direction, geometryViewDir, normal);
      #endif
      #ifdef LK_LAMP
        directLight.color *= LKW; // a lamp is amber: its orange, laid on blond stone, came out salmon
      #endif
      #ifdef LK_DIM
        directLight.color *= LK_DIM;
      #endif
      RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
  #pragma unroll_loop_end
  #ifdef LK_LAMP
    // several lamps on one place add up to white, and people lose their colours in it: over a half, the sum bends, and never gets past 1.2
    { float m = max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b)) - 0.5; if (m > 0.0) reflectedLight.directDiffuse *= (0.5 + m / (1.0 + 1.5 * m)) / (0.5 + m); }
  #endif
  }
#endif
#if (NUM_DIR_LIGHTS > 0)
  DirectionalLight directionalLight = directionalLights[0]; getDirectionalLightInfo(directionalLight, directLight); lkSunK = 1.0;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow lkSh = directionalLightShadows[0];
    if (receiveShadow) {
      #ifdef LK_SOFT
        lkSunK = dot(geometryNormal, directLight.direction) > 0.0 || lkLeaf > 0.5 ? lkShadow(directionalShadowMap[0], lkSh.shadowMapSize, lkSh.shadowIntensity, lkSh.shadowBias, vDirectionalShadowCoord[0]) : 1.0;
      #else
        lkSunK = getShadow(directionalShadowMap[0], lkSh.shadowMapSize, lkSh.shadowIntensity, lkSh.shadowBias, lkSh.shadowRadius, vDirectionalShadowCoord[0]);
      #endif
    }
  #endif
  directLight.color *= lkSunK * mix(1.0, lkOpen, 0.3);
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  // leaves let the light through: seen against the sun they burn instead of going black
  if (lkLeaf > 0.5) reflectedLight.directDiffuse += directLight.color * material.diffuseColor * vec3(1.15, 1.1, 0.55) * (0.05 + 0.16 * pow(max(dot(-geometryViewDir, directLight.direction), 0.0), 3.0));
#endif
vec3 iblIrradiance = vec3(0.0), irradiance = getAmbientLightIrradiance(ambientLightColor);
#if (NUM_HEMI_LIGHTS > 0)
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) { irradiance += getHemisphereLightIrradiance(hemisphereLights[i], geometryNormal); }
  #pragma unroll_loop_end
#endif
// what the sunlit ground sends back on walls and under eaves; then the corners, darker but not grey: a corner keeps some of the colour it is made of
irradiance += lkBounce * (0.75 - 0.75 * lkW.y);
irradiance *= mix(vec3(lkOpen), vec3(1.0), (1.0 - lkOpen) * 0.55 * material.diffuseColor);
#ifdef LK_LAMP
  #ifdef LK_DIM
    lkV.rgb *= LK_DIM;
  #endif
  irradiance += lkV.rgb * LKW * lkLampK * (0.9 + 0.2 * lkN(vec2(lkT * 2.6, floor(lkP.x * 0.14) * 7.3 + floor(lkP.z * 0.14) * 3.1))); // flames: each quarter of a street breathes by itself
#endif
`;
// rain on the ground: a film on every stone, that gives the lamps back in long streaks; in the hollows, water that holds what stands behind it, and rings
const GLOSS = `float lkGloss(vec3 l, vec3 v, vec3 n) { vec3 h = normalize(l + v); return pow(max(dot(n, h), 0.0), 70.0) * 1.6; }\n`;
const WET = `if (uWet > 0.02 && vUp > 0.5) { vec2 tp = lkTopAt(vWx.xz); if (vWx.y >= tp.x - 0.35 && tp.y < 0.5) {
      float pd = puddle(vWx.xz, tp.y) * step(abs(vWx.y - 0.08), 0.2), film = uWet * 0.42; vec3 v = normalize(lkAt - lkO), n = vec3(0.0, 1.0, 0.0); vec2 c = floor(vWx.xz * 1.6), f = fract(vWx.xz * 1.6) - 0.5; float ph = fract(lkT * 1.1 + lkH(c)), d = length(f), rg = sin(26.0 * (d - ph * 0.55)) * exp(-22.0 * abs(d - ph * 0.55)) * (1.0 - ph);
      n.xz += normalize(f + 1e-3) * rg * 0.35 * pd + (lkN(vWx.xz * 7.0) - 0.5) * 0.10 * (1.0 - pd); n = normalize(n); vec3 r = reflect(v, n); float fr = 0.06 + 0.94 * pow(1.0 - max(-dot(v, n), 0.0), 4.0), k = pd > 0.5 ? 0.22 + 0.78 * fr : film * fr;
      vec3 sk = lkSky(r); vec3 li = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse; if (pd > 0.5) { vec4 mi = lkMirOn > 0.5 ? vec4(0.0) : lkMirror(vWx, r, li / max(material.diffuseColor, vec3(0.05))); sk = mix(sk * 0.8, mi.rgb, mi.a); vec4 pm = lkMirAt(vWx, n, 0.25); sk = mix(sk, pm.rgb, pm.a); lkC *= 0.35; }
      lkC = mix(lkC, sk, clamp(k, 0.0, 0.92)) + lkGleam * (pd > 0.5 ? 1.0 : film * 0.8); } }`;
const SHADOW = `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
// the edge of a shadow over three texels (a quarter of a metre) instead of a row of steps
float lkShadow(sampler2D m, vec2 sz, float k, float bias, vec4 c) { vec3 q = c.xyz / c.w; q.z += bias; if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  vec2 t = q.xy * sz - 0.5, f = fract(t), b = (floor(t) + 0.5) / sz, d = 1.0 / sz; float s = 0.0;
  LK_TAPS
  return mix(1.0, s, k); }
#endif
`;
const tap = (x, y) => `texture2DCompare(m, b + d * vec2(${x}.0, ${y}.0), q.z)`;
// nine weights of a tent over 4 × 4 texels in the full tier, the four nearest in the light one
// (the four corners first: when they agree, as they do over nearly all of the picture, the other twelve are not read)
const TAPS9 = `float c0 = ${tap(-1, -1)}, c1 = ${tap(2, -1)}, c2 = ${tap(-1, 2)}, c3 = ${tap(2, 2)}, cm = c0 + c1 + c2 + c3 + ${tap(0, 0)}; if (cm < 0.5 || cm > 4.5) s = cm > 4.5 ? 1.0 : 0.0; else {\n` + [-1, 0, 1, 2].flatMap((y) => [-1, 0, 1, 2].map((x) => { const w = (a, f) => (a === -1 ? `(1.0 - ${f})` : a === 2 ? f : "1.0"); return `s += ${w(x, "f.x")} * ${w(y, "f.y")} * ${tap(x, y)};`; })).join("\n  ") + "\n  s /= 9.0; }";
const TAPS4 = `s = mix(mix(${tap(0, 0)}, ${tap(1, 0)}, f.x), mix(${tap(0, 1)}, ${tap(1, 1)}, f.x), f.y);`;

const HERE = "vec2 lkQ = gl_FragCoord.xy / lkRes * 2.0 - 1.0; vec3 lkAt = lkO + vFogDepth * (lkZ + lkQ.x * lkX + lkQ.y * lkY); float lkDist = distance(lkAt, lkO);";
// the end of every shader: the air, then (without the off-screen picture) the grade at once
function finish(s, m, o) {
  const direct = !full(), grade = direct && on("etalonnage") && !o.raw, air = on("air") && !o.nofog, f = s.fragmentShader;
  const body = `${o.nofog ? "" : HERE} vec3 lkC = gl_FragColor.rgb; ${o.glow ? "lkC *= mix(1.0, lkGl, smoothstep(0.12, 0.4, 1.0 - min(lkC.r, min(lkC.g, lkC.b)) / max(max(lkC.r, max(lkC.g, lkC.b)), 1e-4)));" : ""} ${o.late ?? ""}
    ${air && !o.raw ? "{ vec4 a = lkAir(lkAt, lkDist); lkC = mix(lkC, a.rgb, a.a); }" : ""} gl_FragColor.rgb = lkC;
    #ifdef OPAQUE
      ${full() ? `gl_FragColor.a = lkKeep(${o.nofog ? "900.0" : "lkDist"});` : ""}
    #endif`;
  const has = o.nofog ? "1" : "defined(USE_FOG)";
  s.fragmentShader = f.replace("#include <opaque_fragment>", `#include <opaque_fragment>\n#if ${has}\n{ ${body}\n}\n#endif`)
    .replace("#include <colorspace_fragment>", grade ? `#if ${has}\n gl_FragColor.rgb = lkGrade(gl_FragColor.rgb);\n#else\n#include <colorspace_fragment>\n#endif` : "#include <colorspace_fragment>")
    .replace("#include <fog_fragment>", air ? "" : "#include <fog_fragment>");
}
// three.js keeps a material's programs but only its LAST uniforms: coming back to a look already seen would run its shader with the other one's. So every
// text gets all of them, used or not
const lend = (m, s) => Object.assign(s.uniforms, U, { lkGl: glows.get(m) ?? ONE });
function wear(m, s) {
  if (s.lkWorn) return; s.lkWorn = true; // (a figure's material calls the voxels' hook and its own)
  const sp = special.get(m), o = { nofog: m.fog === false, raw: m.blending === T.CustomBlending };
  if (m.userData.own) return;
  if (m.isShaderMaterial) {
    // these write what the screen shows (rain, splashes, mist, the emotes' sparks): in the off-screen picture light is linear, so they are turned to it
    // the mist over the low places was cut on half metres, in five steps: here it is one sheet that thins out
    if (on("air") && s.fragmentShader.includes("uLow")) s.fragmentShader = s.fragmentShader.replace("vec2 p = floor(vP.xz * 2.0) / 2.0,", "vec2 p = vP.xz,").replace(/float a = floor\((.*?) \* 5\.0 \+ 0\.5\) \/ 5\.0/, "float a = $1").replace("a < 0.02", "a < 0.003");
    if (full()) s.fragmentShader = s.fragmentShader.replace(/\}\s*$/, " gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.0), vec3(2.2)); }");
    return;
  }
  let head = PARS + "#define LKW vec3(0.98, 1.24, 1.02)\n" + (full() ? "" : "#define LK_STEPS 5\n#define LK_STRIDE 2.3\n");
  if (m.isMeshLambertMaterial) {
    const voxel = s.vertexShader.includes("vNsF = nsFam;"), def = (o.def = []);
    if (voxel) { def.push("LK_LEAFY"); for (const f of extras) f(s, m, o); }
    if (on("ombres")) def.push("LK_AO", "LK_SOFT"); if (on("lampes")) def.push("LK_LAMP"); if (on("eau") && voxel && s.fragmentShader.includes("puddle(")) { def.push("LK_WET"); o.wet = true; }
    s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_begin>", `#ifdef USE_FOG\n${LIGHTS}\n#else\n#include <lights_fragment_begin>\n#endif`)
      .replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\n" + SHADOW.replace("LK_TAPS", full() ? TAPS9 : TAPS4));
    // a person stands out from what is behind: the sky's light on the edges that turn away from you
    if (on("perso") && m.map && voxel) o.late = "{ float e = 1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0); lkC += lkRim * (e * e * 0.7 + 0.03) * (0.22 + diffuseColor.rgb); }";
    // what is written on a panel is read, not dazzled by
    if (m.emissiveMap && m.emissiveMap === m.map && full()) o.late = (o.late ?? "") + "lkC = min(lkC, vec3(1.0));";
  } else if (full()) { head += "uniform float lkGl;\n"; o.glow = true;
    // the shop's pools of light multiply what is under them, by so much on SCREEN values: this picture is linear, where the same number gives half the light
    if (POOLS.has(m)) o.late = "lkC = max(lkC, 0.0); lkC = mix(pow(1.0 + pow(lkC, vec3(0.4545)), vec3(2.2)) - 1.0, lkC, lkOut);"; }
  sp?.(s, o);
  if (m.isMeshLambertMaterial) { // (after the family's own part: it may have read the 3D picture already)
    if (o.vq) o.def.push("LK_VQ"); head += VOL + o.def.map((d) => `#define ${d}\n`).join("") + (o.vq ? "vec4 lkVq = vec4(0.0, 0.0, 0.0, 1.0);\n" : "") + (o.head ?? "");
    if (o.paint) s.fragmentShader = s.fragmentShader.replace("#include <alphamap_fragment>", o.paint + "\n#include <alphamap_fragment>");
  }
  if (o.wet) { head += ABOVE + MIRROR + GLOSS; o.late = WET + (o.late ?? ""); }
  s.fragmentShader = head + s.fragmentShader; finish(s, m, o);
}

// a material with a hook of its own: ours goes round it, whoever sets it later
function wrap(m) {
  if (worn.has(m)) return; worn.add(m); list.add(m);
  const d = Object.getOwnPropertyDescriptor(m, "onBeforeCompile"); let inner = d && !d.get ? d.value : null;
  const get = d?.get ? () => d.get.call(m) : () => inner, hook = function (s, r) { get()?.call(this, s, r); if (r === R) { lend(this, s); if (any()) wear(this, s); } };
  Object.defineProperty(m, "onBeforeCompile", { configurable: true, enumerable: true, get: () => hook, set: d?.set ? (f) => d.set.call(m, f) : (f) => { inner = f; } });
  const own = Object.prototype.hasOwnProperty.call(m, "customProgramCacheKey") ? m.customProgramCacheKey : null;
  m.customProgramCacheKey = function () { return (own ? own.call(this) : String(get())) + shaderKey() + (any() && special.has(m) ? m.uuid : ""); };
}
// the rest: materials that have no hook share three.js's empty one
const plain = new WeakSet();
export function wearAll(root = scene) {
  root.traverse((o) => { for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
    // the full tier keeps the distance in the picture's alpha: light laid on a wall must leave it alone, or the wall counts as nearer there and the contact shadows stop at the edge of the pool
    if (m.blending === T.CustomBlending && m.blendSrcAlpha === null) { m.blendSrcAlpha = T.ZeroFactor; m.blendDstAlpha = T.OneFactor; }
    if (Object.prototype.hasOwnProperty.call(m, "onBeforeCompile") || special.has(m) || (m.isShaderMaterial && !m.userData.own) || glows.has(m)) wrap(m); else if (!plain.has(m)) { plain.add(m); list.add(m); }
    // a figure takes the voxels' hook when it is drawn (figures-grain.js), and its key asks the voxels' key
  } });
}
export function installWear() {
  const P = T.Material.prototype, key0 = P.customProgramCacheKey;
  P.onBeforeCompile = function (s, r) { if (r === R && !this.isShaderMaterial) { lend(this, s); if (any()) wear(this, s); } }; // (a shader material is worn only when it is found in the kingdom: the outlines and our own passes are not)
  P.customProgramCacheKey = function () { return key0.call(this) + shaderKey() + (any() && special.has(this) ? this.uuid : ""); };
  wrap(MAT); wearAll();
  ST.listen.push(() => { wearAll(); for (const m of list) m.needsUpdate = true; });
}
