import * as T from "three";
import { rng } from "../engine/boot.js";
import { UNIT, add } from "../engine/three-setup.js";
import { cloudMat, clouds, dome, sunDisc } from "../world/sky.js";
import { ST, on } from "./state.js";
import { wearAs } from "./wear.js";

/* ---------- the sky: a deep one, in the grain of the game ----------
   The dome is drawn by the shader (nothing to repaint while the hours glide): the same three colours, thirty steps instead of nine, cut on small
   squares and broken by a chequer so that no band shows; the glow round the sun, a veil of high cloud, and at night a thick field of stars with
   the pale river across it. The clouds are the game's boxes and a second, larger ring of them near the horizon, lit: gold where the sun strikes,
   blue underneath. */
let far = null;
export function initSky() {
  wearAs(dome.material, (s, o) => { if (!on("ciel")) return; o.nofog = true;
    s.vertexShader = "varying vec3 vLk;\n" + s.vertexShader.replace("#include <project_vertex>", "vLk = position;\n#include <project_vertex>");
    s.fragmentShader = "varying vec3 vLk;\n" + s.fragmentShader; o.late = `{
      vec3 d = normalize(vLk), n = abs(d); float mx = max(n.x, max(n.y, n.z)); vec3 q = floor(d / mx * 150.0 + 0.5) / 150.0; // squares on the faces of a box round you
      vec3 g = normalize(q); float ch = mod(floor(q.x * 150.0 + 0.5) + floor(q.y * 150.0 + 0.5) + floor(q.z * 150.0 + 0.5), 2.0) - 0.5, e = (floor(g.y * 34.0 + ch * 0.55) + 0.5) / 34.0;
      float s = max(dot(g, lkSunDir), 0.0); lkC = lkSky(normalize(vec3(g.x, max(e, 0.0), g.z)));
      // high veil, thin and torn, sliding: it catches the sun's colour
      vec2 v = g.xz / max(g.y + 0.12, 0.08); v = floor(v * 26.0) / 26.0; float c = lkN(v * vec2(1.1, 2.6) + vec2(lkT * 0.006, 0.0)) * 0.6 + lkN(v * vec2(3.1, 7.0) - vec2(lkT * 0.011, 3.0)) * 0.4;
      c = smoothstep(0.52, 0.86, c) * smoothstep(0.02, 0.22, g.y); lkC = mix(lkC, lkSkyH * 0.85 + lkSunGlow * (0.18 + 0.7 * pow(s, 6.0)), floor(c * 4.0 + 0.5) / 4.0 * mix(0.42, 0.16, lkNight));
      if (lkStars > 0.01) { vec3 t = floor(d / mx * 210.0), h3 = d / mx * 210.0 - t; vec3 z = fract(t * vec3(0.1031, 0.1030, 0.0973)); z += dot(z, z.yzx + 33.33); float h = fract((z.x + z.y) * z.z), h2 = fract((z.y + z.z) * z.x * 7.31);
        float band = exp(-pow(dot(d, normalize(vec3(0.55, 0.42, -0.72))) * 3.2, 2.0)), up = smoothstep(0.02, 0.25, d.y), puff = lkN(q.xz * 9.0 + 4.0) * 0.6 + lkN(q.zy * 21.0) * 0.4;
        lkC += lkStars * up * band * (0.05 + 0.2 * puff * puff) * vec3(0.62, 0.7, 1.25);
        float st = step(0.9945 - 0.012 * band * puff, h) * up, tw = 0.65 + 0.35 * sin(lkT * (1.0 + h2 * 3.0) + h2 * 40.0);
        lkC += lkStars * st * tw * (0.35 + 2.6 * h2 * h2 * h2 * h2) * mix(vec3(0.75, 0.86, 1.3), vec3(1.3, 0.98, 0.72), step(0.72, fract(h2 * 9.7))); } }`; });
  // the disc: a square sun, as before, brighter than white; the moon keeps its colour and gets its seas
  wearAs(sunDisc.material, (s, o) => { if (!on("ciel")) return; o.nofog = true;
    s.vertexShader = "varying vec3 vLk;\n" + s.vertexShader.replace("#include <project_vertex>", "vLk = position;\n#include <project_vertex>"); s.fragmentShader = "varying vec3 vLk;\n" + s.fragmentShader;
    o.late = "{ vec2 q = floor(vLk.xy * 12.0); float sea = step(0.62, lkN(q * 0.33 + 5.0)) * step(0.55, lkNight), rim = step(5.0, max(abs(q.x + 0.5), abs(q.y + 0.5))); lkC *= mix(2.6, 1.35, lkNight) * (1.0 - 0.2 * sea) * (1.0 - 0.1 * rim); }"; });
  wearAs(cloudMat, (s, o) => { if (!on("ciel")) return; o.nofog = true;
    s.vertexShader = "varying vec3 vLk, vLkN;\n" + s.vertexShader.replace("#include <project_vertex>", `{ vec4 q = vec4(transformed, 1.0); vec3 n = normal;
      #ifdef USE_INSTANCING
        q = instanceMatrix * q; n = mat3(instanceMatrix) * n;
      #endif
      vLk = (modelMatrix * q).xyz; vLkN = normalize(mat3(modelMatrix) * n); }\n#include <project_vertex>`);
    s.fragmentShader = "varying vec3 vLk, vLkN;\n" + s.fragmentShader;
    o.late = `{ vec3 d = normalize(vLk - lkO), n = normalize(vLkN); float s = max(dot(d, lkSunDir), 0.0), sun = max(dot(n, lkSunDir), 0.0), up = n.y * 0.5 + 0.5;
      vec3 shade = mix(lkSkyM, lkSkyH, 0.45) * mix(0.72, 1.0, up), lit = lkC * 0.55 + lkSunGlow * 0.75;
      vec2 q = floor(vLk.xz * 0.5 + vLk.y * 0.5); float tex = (lkH(q) - 0.5) * 0.035;
      lkC = mix(shade, lit, clamp(sun * 0.9 + 0.18 * up, 0.0, 1.0)) + tex + lkSunGlow * 0.55 * pow(s, 10.0);
      float far = distance(vLk.xz, lkO.xz); lkC = mix(lkC, lkSky(d), smoothstep(260.0, 620.0, far) * 0.8); }`; });
  // the far ring: banks of cumulus over the mountains, one draw
  const r = rng(6101), M = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), z = new T.Vector3(), put = [];
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283 + r() * 0.2, d = 430 + r() * 130, x = Math.cos(a) * d, y = 62 + r() * 90, w = Math.sin(a) * d, big = 0.8 + r() * 0.9;
    for (let k = 0; k < 9; k++) { const t = r() - 0.5, h = (1 - Math.abs(t) * 1.6) * (10 + r() * 20) * big; put.push([x - Math.sin(a) * t * 110 * big, y + h / 2 - 4 + r() * 3, w + Math.cos(a) * t * 110 * big, (26 + r() * 26) * big, Math.max(5, h), (18 + r() * 20) * big]); } }
  far = new T.InstancedMesh(UNIT, cloudMat, put.length); put.forEach(([x, y, w, a, b, c], i) => far.setMatrixAt(i, M.compose(p.set(x, y, w), q, z.set(a, b, c)))); far.frustumCulled = false; far.raycast = () => { /* the pointer goes through */ };
  clouds.push(far); far.userData.v = 0; add(far); far.visible = false; // (with the clouds: the map's photo hides them all)
  ST.listen.push(() => { far.visible = on("ciel"); dome.material.map = on("ciel") ? null : dome.material.map ?? dome.userData.map; });
  dome.userData.map = dome.material.map;
}
