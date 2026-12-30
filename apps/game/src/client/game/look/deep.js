import * as T from "three";
import { cam } from "../engine/three-setup.js";
import { grassMat } from "../world/land.js";
import { SEW } from "../world/sewers-hook.js";
import { HEAP, ISLE } from "../world/sewers-plan.js";
import { U, full, on } from "./state.js";
import { L } from "./tiles.js";
import { repaintAll } from "./palette.js";
import { wearAll, wearAs, wearVoxel } from "./wear.js";

/* ---------- under the ground: damp stone, thick water, darkness with pools of light ----------
   For a place that asks for it (the new sewers: SEW.below). Rain never comes there, and "indoors" the textures leave the walls as they are. Here they
   sweat instead: a tide mark over the water, runs and lime under the vaults, moss where it is wet or closed in, a film on the paving and puddles in
   its hollows. What is wet gives back the room: the ray is followed to the walls of the place you are in, and the lamps' own light is read there, in the
   3D picture. The water is thick: it throws only a faint moving light on what stands near it, and leaves its brown line on the stone. */
const v3 = () => ({ value: new T.Vector3() });
export const CAVE_GLSL = `
#ifndef LK_CAVE
#define LK_CAVE
uniform float lkDeep, lkDeepY; uniform vec3 lkDeepLo, lkDeepHi; uniform vec4 lkDeepSky;
// what one sees in a direction, from a place in the room: its walls as the lamps light them, and the daylight where its vault is open
vec3 lkCave(vec3 p, vec3 r) { vec3 q = mix(p - lkDeepLo, lkDeepHi - p, step(vec3(0.0), r)) / (abs(r) + 1e-4); q = max(q, vec3(0.0)); float t = min(q.x, min(q.y, q.z)); vec3 h = p + r * max(t - 0.4, 0.0);
  float row = 0.72 + 0.28 * step(0.18, fract(h.y * 1.33)) * lkN(vec2(h.x + h.z, h.y) * 1.5); vec3 c = lkVolAt(h).rgb * vec3(0.30, 0.25, 0.24) * row + lkVolAt(p + r * t * 0.5).rgb * 0.05;
  if (q.y <= t + 0.01 && r.y > 0.0) { vec2 g = abs(h.xz - lkDeepSky.xy); if (max(g.x, g.y) < lkDeepSky.z + 2.0) c += smoothstep(lkDeepSky.z + 1.5, lkDeepSky.z - 1.5, max(g.x, g.y)) * mix(vec3(0.75, 0.86, 0.95), vec3(0.10, 0.15, 0.30), lkNight) * step(0.14, fract(h.x * 2.0)) * lkDeepSky.w; }
  return c; }
// the net of light the water throws around it
float lkNet(vec2 p) { float a = abs(lkN(p * 0.9 + vec2(lkT * 0.22, lkT * 0.13)) - lkN(p * 1.15 - vec2(lkT * 0.17, -lkT * 0.19))); return smoothstep(0.13, 0.0, a); }
#endif
`;
const damp = (rich) => `if (lkDeep > 0.5 && lkTp.y < -0.3) { int l = vSurf.z > -0.5 ? int(mod(vSurf.z + 0.5, 100.0)) : -1; vec3 p = lkTp, n = lkTn, q = (floor((p - n * 0.02) * 16.0) + 0.5) / 16.0; bool up = n.y > 0.5, dn = n.y < -0.5; vec2 f = up || dn ? q.xz : vec2(abs(n.x) > 0.5 ? q.z : q.x, q.y);
  float cl = 1.0 - lkVq.a, h1 = lkH(floor(f * 16.0)), big = lkN(f * 0.11 + 3.0), mid = lkN(f * 0.42 + 9.0), over = p.y - lkDeepY; vec3 c = diffuseColor.rgb; ${rich ? "c *= lkOut < 0.5 ? lkCh : vec3(1.0);" : ""}
  bool stone = vNsF < 0.5 && (l == ${L.rock3} || l == ${L.brick3} || l == ${L.rtop3} || l == ${L.wall3} || l == ${L.keep3} || l == ${L.flag2});
  if (stone) { c *= mix(vec3(0.74, 0.82, 1.08), vec3(1.20, 1.02, 0.84), smoothstep(0.28, 0.72, big)) * (0.74 + 0.5 * mid);
    if (!up) { float tide = 0.9 + 0.9 * lkN(vec2(f.x * 0.35, 4.0)) + 0.25 * lkN(vec2(f.x * 2.0, 8.0)), w = 1.0 - smoothstep(tide - 0.3, tide + 0.3, over + (lkAl - 0.6) * 0.3);
      float run = lkN(vec2(f.x * 2.1, f.y * 0.10 + 2.0)) * lkN(vec2(f.x * 0.55 + 9.0, f.y * 0.06)), r = dn ? 0.0 : smoothstep(0.30, 0.52, run); c *= mix(vec3(1.0), mix(vec3(0.44, 0.40, 0.29), vec3(0.36, 0.31, 0.19), smoothstep(0.5, 0.0, over)), w) * (1.0 - 0.45 * r);
      ${rich ? "float li = lkN(vec2(f.x * 2.7 + 40.0, f.y * 0.13)) * (0.7 + 0.3 * lkN(vec2(f.x * 7.0, f.y * 0.5))); if (!dn && li > 0.66 + h1 * 0.16) c = mix(c, c * 1.5 + vec3(0.03, 0.045, 0.045), 0.55 * smoothstep(0.3, 0.7, mid)); // lime\n      c = mix(c, vec3(0.30, 0.255, 0.15), step(abs(over - tide - 0.12), 0.07) * step(0.35, h1) * 0.6); c = mix(c, vec3(0.20, 0.165, 0.085), step(abs(over - 0.42 - 0.12 * mid), 0.05) * step(0.3, h1) * 0.7); // two lines of silt: the high water's, the everyday one's" : ""}
      float m = w * 0.42 + r * 0.34 + min(cl, 0.6) * 0.45 + mid * 0.55 + (0.6 - lkAl) * 0.45; if (m > 0.86 + h1 * 0.26) c = mix(c, vec3(0.050, 0.135, 0.040) * (0.55 + 0.9 * h1) * mix(1.0, 1.9, step(0.88, h1)), 0.9);
      lkFilm = max(w * 0.85, r * 0.75); lkFilm *= 0.5 + 0.5 * lkAl; }
    else { float hollow = lkN(q.xz * 0.30 + 17.0) * 0.72 + lkN(q.xz * 1.1) * 0.28 + (0.55 - lkAl) * 0.10, pd = step(0.565, hollow); float m = mid * 0.65 + (0.62 - lkAl) * 0.9 + min(cl, 0.5) * 0.5; if (pd < 0.5 && m > 0.60 + h1 * 0.30) c = mix(c, vec3(0.055, 0.150, 0.040) * (0.6 + 0.8 * h1), 0.88); c *= mix(0.80, 0.30, pd); lkFilm = pd > 0.5 ? 2.0 : 0.30 + 0.35 * smoothstep(0.42, 0.56, hollow); } }
  else if (vNsF < 0.5 && l == ${L.wood3}) { c *= mix(vec3(0.62, 0.60, 0.66), vec3(1.05, 0.98, 0.90), mid); if (up && mid * 0.6 + h1 * 0.3 + (0.6 - lkAl) * 0.6 > 0.62) c = mix(c, vec3(0.055, 0.13, 0.04), 0.7); lkFilm = up ? 0.45 : 0.15; }
  else if (vNsF > 3.5 && vNsF < 5.5) c *= vec3(0.42, 0.50, 0.52) * mix(vec3(0.55, 0.75, 1.0), vec3(1.25, 1.05, 0.7), lkN(q.xz * 1.3 + q.y * 0.9)) * (0.6 + 0.8 * h1); // (leaves that never see the sun: darker, each its own green)
  else if (vNsF < 0.5 && l == ${L.iron3}) { c *= 0.8 + 0.4 * mid; if (mid + h1 * 0.35 > 0.86) c = mix(c, vec3(0.115, 0.058, 0.030), 0.7); lkFilm = 0.35; }
  diffuseColor.rgb = c; }\n`;
const SHINE = `if (lkDeep > 0.5) { vec3 v = normalize(lkAt - lkO), n0 = normalize(lkTn); vec2 w = n0.y > 0.5 ? lkAt.xz : vec2(lkAt.x + lkAt.z, lkAt.y); vec3 li = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(0.02));
  if (lkFilm > 0.02) { vec3 n = n0; float rough = lkFilm > 1.5 ? 0.02 : 0.16; vec2 g = floor(w * 16.0) / 16.0; n += (vec3(lkN(g * 3.0), lkN(g * 3.0 + 7.0), lkN(g * 3.0 + 13.0)) - 0.5) * rough; if (lkFilm > 1.5) n.xz += (vec2(lkN(g * 1.4 + lkT * 0.35), lkN(g * 1.4 - lkT * 0.3 + 9.0)) - 0.5) * 0.06; n = normalize(n);
    vec3 r = reflect(v, n); float fr = pow(1.0 - max(dot(-v, n), 0.0), 3.0), k = min(lkFilm, 1.0); lkC = mix(lkC, lkCave(lkAt + n0 * 0.1, r), clamp(k * (lkFilm > 1.5 ? 0.30 + 0.62 * fr : 0.05 + 0.5 * fr), 0.0, 0.9));
    #if (NUM_POINT_LIGHTS > 0)
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 l = transpose(mat3(viewMatrix)) * pointLights[i].position + cameraPosition - lkAt; float d = length(l); if (d > 18.0) continue; float a = max(dot(r, l / d), 0.0); lkC += pointLights[i].color * k * (pow(a, lkFilm > 1.5 ? 420.0 : 46.0) * (lkFilm > 1.5 ? 0.11 : 0.017)) * (1.0 - smoothstep(6.0, 18.0, d)); }
    #endif
  }
  float hgt = lkAt.y - lkDeepY; if (hgt > 0.0 && hgt < 7.0 && vNsF < 14.0) { vec2 g = floor((abs(n0.y) > 0.5 ? lkAt.xz : vec2(lkAt.x + lkAt.z, lkAt.y * 1.6)) * 8.0) / 8.0; float near = n0.y > 0.5 ? 0.0 : 1.0 - hgt / 7.0; lkC += lkNet(g) * near * near * vec3(0.075, 0.062, 0.028) * (0.06 + diffuseColor.rgb * 2.2) * lkVq.a; } }`;
export function initDeep() {
  Object.assign(U, { lkDeep: { value: 0 }, lkDeepY: { value: -14.4 }, lkDeepLo: v3(), lkDeepHi: v3(), lkDeepSky: { value: new T.Vector4(0, 0, 0, 0) } });
  wearVoxel((s, m, o) => { if (!on("textures") || !on("eau") || !o.paint || !o.head?.includes("LK_VOXEL")) return; Object.assign(s.uniforms, U); o.head += CAVE_GLSL + "float lkFilm = 0.0;\n"; o.paint += damp(full()); o.late = (o.late ?? "") + SHINE; });
  // THE WATER of such a place: thick, tea and silt. It hides its bed, shines little, and shows where it goes: streaks drawn along the current, ink that
  // the papers have let go, scum in rafts where it is held up. dpAdv: a noise the current carries; dpLic: the same, pulled out into streaks
  wearAs(SEW.water, (s, o) => { if (!on("eau")) return; o.def.push("LK_DIM 0.8"); o.head = CAVE_GLSL;
    s.fragmentShader = `vec3 dpN; vec2 dpQ; float dpA, dpF;
      float dpAdv(vec2 p, vec2 v, float f) { float a = fract(lkT * 0.13), b = fract(lkT * 0.13 + 0.5); return mix(lkN((p - v * a * 7.0) * f + 31.0), lkN((p - v * b * 7.0) * f + 77.0), abs(1.0 - 2.0 * a)); }
      float dpLic(vec2 p, vec2 v, float f) { vec2 d = v / max(length(v), 0.05) * 0.42; float n = 0.0; for (int i = -2; i <= 2; i++) n += dpAdv(p + d * float(i), v, f); return smoothstep(0.30, 0.70, n / 5.0); }\n` + s.fragmentShader
      .replace(/\/\*sewer\*\/[^]*\/\*sewer\*\//, () => `{ vec3 p = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition; dpQ = (floor(p.xz * 8.0) + 0.5) / 8.0; vec2 v = vCur.xy; float sp = length(v), s0 = vShore * 2.0, a = dpLic(dpQ, v, 2.1), big = dpAdv(dpQ, v, 0.42); dpA = a;
        float e = dpAdv(dpQ, v, 1.3); dpN = normalize(vec3((dpAdv(dpQ + vec2(0.25, 0.0), v, 1.3) - e) * -0.5, 1.0, (dpAdv(dpQ + vec2(0.0, 0.25), v, 1.3) - e) * -0.5));
        vec3 deep = vec3(0.046, 0.060, 0.026), body = vec3(0.080, 0.100, 0.042), silt = vec3(0.150, 0.158, 0.072); vec3 c = mix(silt, mix(body, deep, smoothstep(0.8, 2.0, s0)), smoothstep(0.0, 1.0, s0 + (big - 0.5) * 0.9)); c = mix(c, silt, 0.55 * smoothstep(0.52, 0.74, big));
        c *= 0.58 + 0.56 * floor(a * 3.99) / 3.0; c = mix(c, vec3(0.30, 0.29, 0.17), 0.75 * step(0.80, dpLic(dpQ + 53.0, v, 2.9)) * smoothstep(0.10, 0.45, sp)); // (flecks the current pulls out)
        float inkAt = max(exp(-distance(dpQ, vec2(64.5, 22.0)) / 7.0), exp(-max(distance(dpQ, vec2(${HEAP[0].toFixed(1)}, ${HEAP[1].toFixed(1)})) - ${ISLE}, 0.0) / 3.0)); c = mix(c, vec3(0.012, 0.014, 0.034), 0.9 * smoothstep(0.40, 0.62, dpLic(dpQ + 19.0, v, 1.1)) * min(inkAt * 1.5, 1.0)); // ink
        float r = 0.62 * dpAdv(dpQ, v, 0.95) + 0.38 * dpAdv(dpQ, v, 3.1), need = 0.745 - vCur.z * 0.46; dpF = step(need, r) * (0.72 + 0.28 * step(need + 0.07, r)) * step(0.16, lkH(floor(dpQ * 8.0)) + step(need + 0.10, r)); float br = 0.10 + 0.05 * sin(lkT * 0.7 + lkN(dpQ * 0.35) * 9.0) + 0.20 * (lkN(dpQ * 1.7) - 0.35); dpF = max(dpF, 0.75 * step(s0, max(br, 0.05)));
        diffuseColor.rgb = mix(c, vec3(0.44, 0.43, 0.29) * (0.86 + 0.2 * lkH(floor(dpQ * 8.0) + 3.0)), dpF); }`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = vec3(0.0);");
    o.late = `{ vec3 v = normalize(lkAt - lkO), r = reflect(v, dpN); r.y = max(abs(r.y), 0.02); float fr = (0.035 + 0.40 * pow(1.0 - max(dot(-v, dpN), 0.0), 3.4)) * (1.0 - dpF); lkC = mix(lkC, lkCave(vec3(dpQ.x, lkAt.y, dpQ.y), r) * vec3(0.95, 0.86, 0.66), fr);
      #if (NUM_POINT_LIGHTS > 0)
      // a lamp on thick water: a dull patch, broken by the streaks
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 lp = transpose(mat3(viewMatrix)) * pointLights[i].position + cameraPosition, l = lp - lkAt; float d = length(l); if (d > 24.0) continue; float side = dot(normalize(l.xz), vec2(-v.z, v.x) / max(length(v.xz), 1e-3)) + (dpN.x + dpN.z) * 0.6, up = l.y / d - max(r.y, 0.0);
        lkC += min(pointLights[i].color, vec3(22.0)) * vec3(1.0, 0.86, 0.6) * step(0.0, dot(l.xz, v.xz)) * exp(-side * side * 130.0) * exp(-up * up * 11.0) * (0.25 + 0.75 * step(0.55, dpA)) * (1.0 - dpF) * 0.0095 * (1.0 - smoothstep(8.0, 24.0, d)); }
      #endif
    }`; });
  // what falls: the same water, brown where it is whole, cream where it breaks, and a boil of scum at the foot
  wearAs(SEW.fall, (s, o) => { if (!on("eau")) return; o.head = CAVE_GLSL; s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance *= 0.0;");
    o.late = `{ vec3 q = floor(lkAt * 8.0) / 8.0; float up = q.y - lkDeepY, y = q.y + lkT * 7.0, a = lkN(vec2(q.z * 1.5 + q.x, y * 0.11)) * 0.55 + lkN(vec2(q.z * 5.0, y * 0.24)) * 0.45, foot = 1.0 - smoothstep(0.0, 2.0 + 1.2 * lkN(vec2(q.z * 2.0, lkT * 1.5)), up), wh = clamp(step(0.42, a) * 0.22 + step(0.52, a) * 0.28 + step(0.63, a) * 0.34 + foot * step(0.34, a) * 0.6, 0.0, 0.92); vec3 li = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(0.03));
      lkC = mix(li * vec3(0.130, 0.150, 0.066) * (0.7 + 0.6 * a) + vec3(0.006, 0.007, 0.003), li * vec3(0.95, 0.90, 0.64) + vec3(0.040, 0.038, 0.025), wh); }`; });
  // what is built once the look is on goes through it too: its colours, its materials
  SEW.made = (o) => { o.updateMatrixWorld(true); repaintAll(grassMat, o); wearAll(o); };
}
export function deepFrame() {
  U.lkDeep.value = SEW.below ? 1 : 0; if (!SEW.below) return; const [a, b] = SEW.air(cam.position); U.lkDeepLo.value.set(...a); U.lkDeepHi.value.set(...b); U.lkDeepSky.value.set(...SEW.sky);
}
